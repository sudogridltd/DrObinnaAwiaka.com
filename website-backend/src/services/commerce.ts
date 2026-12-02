/**
 * Orders, Paystack and fulfilment for every kind of purchase:
 *   product      — shop items (downloads / course links / session credits)
 *   event-ticket — paid workshops and live events
 *   offer        — one-time offers shown after a purchase
 *   booking      — a paid coaching session, booked into an open slot
 *
 * Paystack is used in redirect mode: the browser goes to Paystack's checkout
 * page and comes back to /checkout/success, which calls GET /api/checkout/order
 * (verifies with Paystack and fulfils). The webhook fulfils too; whichever comes
 * first wins — fulfilment only runs once per order.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { formatDateLong, formatTime, loadBookingSettings, findOverlaps } from './availability';
import { formatNaira, frontendUrl, firstName, notifyOwner, sendMail, type MailBlock } from './mailer';
import { closeIfFull, programmePageUrl } from './programmes';
import { grantForOrder } from './library';

export type OrderType = 'product' | 'event-ticket' | 'offer' | 'booking';

export interface CustomerInfo {
  name: string;
  email: string;
  phone?: string | null;
}

export class CheckoutError extends Error {
  constructor(message: string, public status = 400, public details?: Record<string, unknown>) {
    super(message);
  }
}

/** More than one per order only makes sense for session products, or when switched on. */
export const allowsQuantity = (p: any) => !!(p?.allowMultiple || p?.grantsSession);

/** How long an unpaid order keeps an event seat / offer unit reserved. */
const RESERVATION_MINUTES = 30;

export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('hex');

const orderNumber = () => `ORD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const toKobo = (amount: number) => Math.round(Number(amount) * 100);

export function cleanCustomer(raw: any): CustomerInfo {
  const name = String(raw?.name ?? '').trim().slice(0, 120);
  const email = String(raw?.email ?? '').trim().toLowerCase().slice(0, 160);
  const phone = raw?.phone ? String(raw.phone).trim().slice(0, 40) : null;
  if (!name) throw new CheckoutError('Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CheckoutError('Please enter a valid email address.');
  return { name, email, phone };
}

/** Orders that hold stock: paid, or pending and created in the last 30 minutes. */
async function countReserved(strapi: any, relation: 'event' | 'offer', documentId: string): Promise<number> {
  const since = new Date(Date.now() - RESERVATION_MINUTES * 60_000).toISOString();
  return strapi.documents('api::order.order').count({
    filters: {
      [relation]: { documentId },
      $or: [{ status: 'paid' }, { status: 'pending', createdAt: { $gt: since } }],
    },
  });
}

export async function seatsLeft(strapi: any, kind: 'event' | 'offer', doc: any): Promise<number | null> {
  const cap = kind === 'event' ? doc?.capacity : doc?.limit;
  if (!cap) return null;
  return Math.max(0, cap - (await countReserved(strapi, kind, doc.documentId)));
}

async function paystackInit(strapi: any, params: { email: string; amount: number; reference: string; callbackUrl: string; metadata: any }) {
  let res: any;
  try {
    res = await strapi.service('api::payment.payment').initializeTransaction({
      email: params.email,
      amount: toKobo(params.amount),
      reference: params.reference,
      callback_url: params.callbackUrl,
      metadata: params.metadata,
    });
  } catch (err) {
    strapi.log.error('[checkout] Paystack init error: ' + (err as Error).message);
    throw new CheckoutError('Payment could not be started. Please try again in a moment.', 502);
  }
  if (!res?.status || !res?.data?.authorization_url) {
    strapi.log.error('[checkout] Paystack init failed: ' + JSON.stringify(res));
    throw new CheckoutError('Payment could not be started. Please try again in a moment.', 502);
  }
  return res.data as { authorization_url: string; access_code: string; reference: string };
}

export interface CreatedCheckout {
  order: string; // order number
  token: string; // access token for /checkout/success
  amount: number;
  authorizationUrl: string | null; // null when nothing to pay
}

/** Create a pending order and start the Paystack checkout for it. */
export async function createOrder(
  strapi: any,
  input: {
    type: OrderType;
    customer: CustomerInfo;
    items: Array<{ productTitle: string; productSlug?: string; unitPrice: number; quantity: number; product?: string }>;
    event?: string;
    offer?: string;
    bookingSubmission?: string;
    parentOrderNumber?: string;
    registration?: Array<{ question: string; answer: string }>;
  }
): Promise<CreatedCheckout> {
  const items = input.items.map((i) => ({
    productTitle: i.productTitle,
    productSlug: i.productSlug,
    unitPrice: i.unitPrice,
    quantity: i.quantity,
    lineTotal: i.unitPrice * i.quantity,
    ...(i.product ? { product: { documentId: i.product } } : {}),
  }));
  const total = items.reduce((s, i) => s + i.lineTotal, 0);
  const number = orderNumber();
  const token = randomToken();

  await strapi.documents('api::order.order').create({
    data: {
      orderNumber: number,
      paystackReference: number,
      accessToken: token,
      customerName: input.customer.name,
      customerEmail: input.customer.email,
      customerPhone: input.customer.phone,
      items,
      subtotal: total,
      total,
      status: 'pending',
      paymentType: input.type,
      parentOrderNumber: input.parentOrderNumber,
      ...(input.registration ? { registration: input.registration } : {}),
      ...(input.event ? { event: { documentId: input.event } } : {}),
      ...(input.offer ? { offer: { documentId: input.offer } } : {}),
      ...(input.bookingSubmission ? { bookingSubmission: { documentId: input.bookingSubmission } } : {}),
    },
  });

  if (total <= 0) {
    // Free (e.g. a ₦0 event): fulfil straight away, no payment page.
    await fulfilOrder(strapi, number, { free: true });
    return { order: number, token, amount: 0, authorizationUrl: null };
  }

  let ps;
  try {
    ps = await paystackInit(strapi, {
      email: input.customer.email,
      amount: total,
      reference: number,
      callbackUrl: frontendUrl(`/checkout/success?order=${number}&token=${token}`),
      metadata: { type: input.type, order: number },
    });
  } catch (err) {
    // Never reached Paystack: don't let this order hold an event seat / offer place
    await strapi.db.query('api::order.order').updateMany({ where: { orderNumber: number }, data: { status: 'failed' } });
    throw err;
  }
  return { order: number, token, amount: total, authorizationUrl: ps.authorization_url };
}

/* ───────────────────────── Fulfilment ───────────────────────── */

const ORDER_POPULATE = {
  items: { populate: { product: { populate: ['downloadFile', 'grantsSession', 'oneTimeOffer'] } } },
  event: { populate: ['oneTimeOffer', 'programme'] },
  offer: { populate: { service: true, product: { populate: ['downloadFile'] } } },
  bookingSubmission: { populate: ['service'] },
};

export async function loadOrder(strapi: any, number: string) {
  return (await strapi.documents('api::order.order').findFirst({
    filters: { orderNumber: number },
    populate: ORDER_POPULATE,
  })) as any;
}

/** Verify with Paystack (if still pending) and fulfil. Returns the fresh order. */
export async function confirmIfPaid(strapi: any, number: string) {
  const order = await loadOrder(strapi, number);
  if (!order || order.status !== 'pending') return order;
  try {
    const res = (await strapi.service('api::payment.payment').verifyTransaction(number)) as any;
    if (res?.status && res.data?.status === 'success' && toKobo(order.total) <= Number(res.data.amount)) {
      await fulfilOrder(strapi, number, res.data);
      return loadOrder(strapi, number);
    }
  } catch (err) {
    strapi.log.warn(`[checkout] verify ${number} failed: ${(err as Error).message}`);
  }
  return order;
}

async function linkCustomer(strapi: any, info: CustomerInfo, spend: number) {
  try {
    const [first, ...rest] = info.name.split(/\s+/);
    const customer = await strapi.service('api::customer.customer').findOrCreate(info.email, {
      firstName: first,
      lastName: rest.join(' ') || undefined,
      phone: info.phone || undefined,
    });
    if (customer?.documentId && spend > 0) {
      await strapi.service('api::customer.customer').addToTotalSpent(customer.documentId, spend);
    }
    return customer?.documentId as string | undefined;
  } catch (err) {
    strapi.log.warn(`[checkout] customer link failed: ${(err as Error).message}`);
    return undefined;
  }
}

export async function createSessionCredit(strapi: any, args: { service: any; customer: CustomerInfo; order?: string }) {
  const token = randomToken(16);
  await strapi.documents('api::session-credit.session-credit').create({
    data: {
      token,
      service: { documentId: args.service.documentId },
      customerName: args.customer.name,
      customerEmail: args.customer.email,
      customerPhone: args.customer.phone,
      status: 'unused',
      expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
      ...(args.order ? { order: { documentId: args.order } } : {}),
    },
  });
  return { token, url: frontendUrl(`/booking?credit=${token}`), serviceTitle: args.service.title };
}

/** Public URL of this Strapi API (PUBLIC_URL, e.g. https://api.drobinnaawiaka.com). */
export const apiUrl = (p: string) =>
  `${(process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 1337}`).replace(/\/$/, '')}/api${p}`;

export const downloadUrl = (number: string, token: string, item: number | 'offer') =>
  apiUrl(`/checkout/download?order=${encodeURIComponent(number)}&token=${token}&item=${item}`);

/**
 * Mark the order paid exactly once, then deliver. Safe to call from the
 * webhook and from the success page at the same time.
 */
export async function fulfilOrder(strapi: any, number: string, paystackData: any) {
  const claimed = await strapi.db.query('api::order.order').updateMany({
    where: { orderNumber: number, status: 'pending' },
    data: { status: 'paid', paystackData, fulfilledAt: new Date() },
  });
  if (!claimed?.count) return; // already fulfilled (or not pending)

  const order = await loadOrder(strapi, number);
  if (!order) return;
  const customer: CustomerInfo = { name: order.customerName, email: order.customerEmail, phone: order.customerPhone };
  const customerId = await linkCustomer(strapi, customer, Number(order.total) || 0);
  if (customerId) {
    await strapi.documents('api::order.order').update({
      documentId: order.documentId,
      data: { customer: { documentId: customerId } },
    });
  }
  // library access for products (bundles unlock their contents) and offer products
  await grantForOrder(strapi, order, customerId);

  const blocks: MailBlock[] = [];
  const access = frontendUrl(`/checkout/success?order=${number}&token=${order.accessToken}`);
  let subject = `Your order ${number}`;

  if (order.paymentType === 'product') {
    const lines: Array<[string, string]> = [];
    const buttons: MailBlock['buttons'] = [];
    for (const [i, item] of (order.items ?? []).entries()) {
      lines.push([item.productTitle, `${item.quantity} × ${formatNaira(item.unitPrice)}`]);
      const p = item.product;
      if (p?.downloadFile) buttons.push({ label: `Download: ${item.productTitle}`, url: downloadUrl(number, order.accessToken, i) });
      if (p?.accessUrl) buttons.push({ label: `Open: ${item.productTitle}`, url: p.accessUrl });
      if (p?.grantsSession) {
        for (let q = 0; q < (item.quantity || 1); q++) {
          const credit = await createSessionCredit(strapi, { service: p.grantsSession, customer, order: order.documentId });
          buttons.push({ label: `Choose a time: ${credit.serviceTitle}`, url: credit.url });
        }
      }
    }
    lines.push(['Total paid', formatNaira(order.total)]);
    blocks.push({ paragraphs: ['Thank you for your purchase. Your items are ready:'], details: lines, buttons });
  }

  if (order.paymentType === 'event-ticket' && order.event) {
    const ev = order.event;
    const tz = (await loadBookingSettings(strapi)).timezone;
    subject = `Your seat is confirmed: ${ev.title}`;
    blocks.push({
      paragraphs: ['Your seat is confirmed. Here are the details:'],
      details: [
        ['Event', ev.title],
        ['Date', formatDateLong(new Date(ev.startAt).getTime(), tz)],
        ['Time', ev.timeNote || `${formatTime(new Date(ev.startAt).getTime(), tz)} (Lagos time)`],
        ['Where', ev.location || 'Online'],
        ['Order', number],
      ],
    });
    if (ev.joinInstructions) blocks.push({ paragraphs: [ev.joinInstructions] });
    if (ev.communityUrl) blocks.push({ buttons: [{ label: 'Join the community', url: ev.communityUrl }] });
    if (ev.programme?.slug) {
      blocks.push({
        paragraphs: ['Know someone who should come? Share the invite card — it has a QR code to register.'],
        buttons: [{ label: 'Get the invite card', url: programmePageUrl(ev.programme.slug) }],
      });
      await closeIfFull(strapi, ev);
    }
  }

  if (order.paymentType === 'offer' && order.offer) {
    const of = order.offer;
    subject = `You're in: ${of.title}`;
    const buttons: MailBlock['buttons'] = [];
    const givesSession = of.delivers !== 'product' && of.service;
    const givesProduct = of.delivers !== 'session' && of.product;
    if (givesSession) {
      const credit = await createSessionCredit(strapi, { service: of.service, customer, order: order.documentId });
      buttons.push({ label: 'Choose your time', url: credit.url });
    }
    if (givesProduct && of.product?.downloadFile) buttons.push({ label: `Download: ${of.product.title}`, url: downloadUrl(number, order.accessToken, 'offer') });
    if (givesProduct && of.product?.accessUrl) buttons.push({ label: `Open: ${of.product.title}`, url: of.product.accessUrl });
    blocks.push({
      paragraphs: [`Thank you — ${of.title} is confirmed.`],
      details: [['Order', number], ['Paid', formatNaira(order.total)]],
      buttons,
    });
  }

  if (order.paymentType === 'booking' && order.bookingSubmission) {
    await confirmPaidBooking(strapi, order.bookingSubmission, customerId);
    return; // booking emails are sent by confirmPaidBooking
  }

  const libraryButton =
    order.paymentType === 'product' || order.offer?.product
      ? [{ label: 'Open my library', url: frontendUrl(`/account?email=${encodeURIComponent(customer.email)}`) }]
      : [];
  blocks.push({
    paragraphs: libraryButton.length
      ? ['Everything you bought stays in your library — sign in any time with this email address and a one-time code.']
      : [],
    buttons: [...libraryButton, { label: 'View your order', url: access }],
  });
  await sendMail(customer.email, subject, `Hi ${firstName(customer.name)},`, blocks);
  await notifyOwner(`New ${order.paymentType} order ${number} — ${formatNaira(order.total)}`, [
    {
      details: [
        ['Customer', `${customer.name} <${customer.email}>`],
        ['Phone', customer.phone || '—'],
        ['Items', (order.items ?? []).map((i: any) => `${i.quantity}× ${i.productTitle}`).join(', ')],
        ['Total', formatNaira(order.total)],
      ],
    },
  ]);
}

/* ───────────────────────── Bookings ───────────────────────── */

export function bookingSummary(booking: any, tz: string): Array<[string, string]> {
  const start = new Date(booking.startAt).getTime();
  return [
    ['Session', booking.service?.title || booking.sessionType],
    ['Date', formatDateLong(start, tz)],
    ['Time', `${formatTime(start, tz)} – ${formatTime(new Date(booking.endAt).getTime(), tz)} (${tz.replace('_', ' ')} time)`],
    ['Reference', `BK-${booking.id}`],
  ];
}

export async function sendBookingConfirmed(strapi: any, booking: any) {
  const tz = (await loadBookingSettings(strapi)).timezone;
  const details = bookingSummary(booking, tz);
  if (Number(booking.amount) > 0) details.push(['Paid', formatNaira(booking.amount)]);
  await sendMail(booking.email, `Session confirmed: ${details[1][1]}`, `Hi ${firstName(booking.name)},`, [
    {
      paragraphs: ["Your session is booked. We'll send the meeting details before the session."],
      details,
    },
    {
      paragraphs: [
        'Need to reschedule? Reply to this email at least 24 hours before your session.',
      ],
    },
  ]);
  await notifyOwner(`New booking: ${details[0][1]} — ${details[1][1]} ${details[2][1]}`, [
    {
      details: [
        ...details,
        ['Client', `${booking.name} <${booking.email}>`],
        ['Phone', booking.phone || '—'],
        ['Goals', booking.goals || '—'],
        ['Notes', booking.notes || '—'],
      ],
    },
  ]);
}

/** After a booking payment: confirm the slot, or flag it if someone else took it meanwhile. */
async function confirmPaidBooking(strapi: any, bookingRef: any, customerId?: string) {
  const booking = (await strapi.documents('api::booking-submission.booking-submission').findOne({
    documentId: bookingRef.documentId,
    populate: ['service'],
  })) as any;
  if (!booking) return;

  const clash = booking.startAt
    ? await findOverlaps(strapi, new Date(booking.startAt).getTime(), new Date(booking.endAt).getTime(), booking.documentId)
    : [];
  const conflict = clash.length > 0;

  await strapi.documents('api::booking-submission.booking-submission').update({
    documentId: booking.documentId,
    data: {
      status: conflict ? 'pending' : 'confirmed',
      holdExpiresAt: null,
      ...(customerId ? { customer: { documentId: customerId } } : {}),
      ...(conflict
        ? {
            internalNotes: `${booking.internalNotes ? booking.internalNotes + '\n' : ''}PAID, but the slot was taken while payment was open (hold expired). Agree a new time with the client.`,
          }
        : {}),
    },
  });

  if (!conflict) {
    await sendBookingConfirmed(strapi, { ...booking, status: 'confirmed' });
    return;
  }
  const tz = (await loadBookingSettings(strapi)).timezone;
  await sendMail(booking.email, 'Payment received — we need to agree your session time', `Hi ${firstName(booking.name)},`, [
    {
      paragraphs: [
        'Your payment went through, but the time you picked was taken while the payment page was open. We will contact you shortly to agree a new time — no further payment is needed.',
      ],
      details: bookingSummary(booking, tz),
    },
  ]);
  await notifyOwner(`ACTION: paid booking needs a new time (BK-${booking.id})`, [
    { details: [...bookingSummary(booking, tz), ['Client', `${booking.name} <${booking.email}> ${booking.phone || ''}`]] },
  ]);
}

/* ───────────────────────── Order access view ───────────────────────── */

/** What the success page may show for an order (only with the right token). */
export async function orderView(strapi: any, order: any) {
  const tz = (await loadBookingSettings(strapi)).timezone;
  const paid = order.status === 'paid';
  const view: any = {
    order: order.orderNumber,
    status: order.status,
    type: order.paymentType,
    total: Number(order.total),
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    items: (order.items ?? []).map((i: any, idx: number) => ({
      title: i.productTitle,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      download: paid && i.product?.downloadFile ? downloadUrl(order.orderNumber, order.accessToken, idx) : null,
      accessUrl: paid ? i.product?.accessUrl || null : null,
    })),
    credits: [],
    event: null,
    booking: null,
    offer: null,
    nextOffer: null,
    libraryUrl: frontendUrl(`/account?email=${encodeURIComponent(order.customerEmail || '')}`),
  };

  if (paid) {
    const credits = (await strapi.documents('api::session-credit.session-credit').findMany({
      filters: { order: { documentId: order.documentId } },
      populate: ['service'],
    })) as any[];
    view.credits = credits.map((c) => ({
      service: c.service?.title,
      status: c.status,
      url: c.status === 'unused' ? frontendUrl(`/booking?credit=${c.token}`) : null,
    }));
  }

  if (order.event) {
    const ev = order.event;
    view.event = {
      title: ev.title,
      slug: ev.slug,
      date: formatDateLong(new Date(ev.startAt).getTime(), tz),
      time: ev.timeNote || formatTime(new Date(ev.startAt).getTime(), tz),
      location: ev.location,
      joinInstructions: paid ? ev.joinInstructions || null : null,
      communityUrl: paid ? ev.communityUrl || null : null,
      programme: ev.programme?.slug ? { slug: ev.programme.slug, title: ev.programme.title } : null,
    };
  }

  if (order.bookingSubmission) {
    const b = (await strapi.documents('api::booking-submission.booking-submission').findOne({
      documentId: order.bookingSubmission.documentId,
      populate: ['service'],
    })) as any;
    if (b) view.booking = { status: b.status, details: bookingSummary(b, tz) };
  }

  if (order.offer) {
    const of = order.offer;
    view.offer = {
      title: of.title,
      download: paid && of.delivers !== 'session' && of.product?.downloadFile ? downloadUrl(order.orderNumber, order.accessToken, 'offer') : null,
      accessUrl: paid && of.delivers !== 'session' ? of.product?.accessUrl || null : null,
    };
  }

  // One-time offer to show after this purchase (never after an offer itself)
  if (paid && order.paymentType !== 'offer') {
    const candidate =
      order.event?.oneTimeOffer || (order.items ?? []).map((i: any) => i.product?.oneTimeOffer).find(Boolean) || null;
    if (candidate?.slug) {
      const already = await strapi.documents('api::order.order').count({
        filters: { parentOrderNumber: order.orderNumber, paymentType: 'offer', status: 'paid' },
      });
      const offerDoc = (await strapi.documents('api::offer.offer').findFirst({
        status: 'published',
        filters: { slug: candidate.slug },
      })) as any;
      if (!already && offerDoc && (await seatsLeft(strapi, 'offer', offerDoc)) !== 0) {
        view.nextOffer = { slug: offerDoc.slug };
      }
    }
  }
  return view;
}

/* ───────────────────────── File delivery ───────────────────────── */

/** Resolve an uploaded media file to a local path (local upload provider) or a URL. */
export function resolveMedia(file: any): { localPath?: string; url?: string; name: string; mime?: string } | null {
  if (!file?.url) return null;
  const name = file.name || path.basename(file.url);
  if (/^https?:\/\//.test(file.url)) return { url: file.url, name, mime: file.mime };
  const localPath = path.join(process.cwd(), 'public', file.url.replace(/^\/+/, ''));
  if (!localPath.startsWith(path.join(process.cwd(), 'public'))) return null;
  return fs.existsSync(localPath) ? { localPath, name, mime: file.mime } : null;
}

export function signLeadMagnet(slug: string) {
  const key = (process.env.APP_KEYS || 'dev').split(',')[0];
  return crypto.createHmac('sha256', key).update(`lead-magnet:${slug}`).digest('hex').slice(0, 32);
}
