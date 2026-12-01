import fs from 'fs';
import crypto from 'crypto';
import {
  CheckoutError,
  cleanCustomer,
  confirmIfPaid,
  createOrder,
  fulfilOrder,
  loadOrder,
  orderView,
  resolveMedia,
  seatsLeft,
  allowsQuantity,
} from '../../../services/commerce';

/** Per-IP limit on "already bought" answers (they reveal past purchases for an email). */
const ownershipChecks = new Map<string, number[]>();
function ownershipCheckAllowed(ip: string) {
  const now = Date.now();
  const recent = (ownershipChecks.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  ownershipChecks.set(ip, recent);
  if (ownershipChecks.size > 5000) ownershipChecks.clear();
  return recent.length <= 30;
}

export function fail(ctx: any, err: unknown) {
  if (err instanceof CheckoutError) {
    ctx.status = err.status;
    ctx.body = { error: { status: err.status, message: err.message, ...(err.details ? { details: err.details } : {}) } };
    return;
  }
  strapi.log.error('[checkout] ' + ((err as Error)?.stack || err));
  ctx.status = 500;
  ctx.body = { error: { status: 500, message: 'Something went wrong. Please try again.' } };
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Order by number + access token, or null. */
async function orderWithToken(number: string, token: string) {
  if (!number || !token) return null;
  const order = await loadOrder(strapi, number);
  if (!order || !order.accessToken || !safeEqual(order.accessToken, token)) return null;
  return order;
}

export default {
  /**
   * POST /api/checkout
   *   { type: 'product', items: [{ productId, quantity }], customer: { name, email, phone } }
   *   { type: 'event',   event: '<slug>', customer }
   *   { type: 'offer',   offer: '<slug>', parentOrder, parentToken }   (customer taken from the parent order)
   * → { order, token, amount, authorizationUrl }   (authorizationUrl null when nothing to pay)
   */
  async checkout(ctx) {
    try {
      const body = (ctx.request.body ?? {}) as Record<string, any>;

      if (body.type === 'product') {
        const customer = cleanCustomer(body.customer);
        const wanted = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
        if (!wanted.length) throw new CheckoutError('Your cart is empty.');
        const ids = [...new Set(wanted.map((i: any) => String(i.productId)))] as string[];
        const products = (await strapi.documents('api::product.product').findMany({
          status: 'published',
          filters: { documentId: { $in: ids } },
          populate: ['grantsSession'],
        })) as any[];
        if (products.length !== ids.length) throw new CheckoutError('Some items in your cart are no longer available. Please refresh the shop.');
        const items = ids.map((id) => {
          const p = products.find((x) => x.documentId === id);
          const asked = wanted
            .filter((w: any) => String(w.productId) === id)
            .reduce((s: number, w: any) => s + Math.max(1, Math.floor(Number(w.quantity) || 1)), 0);
          // digital items: one per order (a second copy gives nothing extra)
          const qty = allowsQuantity(p) ? Math.min(20, asked) : 1;
          if (p.purchaseUrl) throw new CheckoutError(`"${p.title}" is sold on an external page.`);
          return { productTitle: p.title, productSlug: p.slug, unitPrice: Number(p.price) || 0, quantity: qty, product: p.documentId };
        });
        // Bought before with this email? Ask first (unless they already confirmed)
        if (!body.confirmRepurchase && ownershipCheckAllowed(ctx.request.ip)) {
          const single = products.filter((p) => !allowsQuantity(p));
          if (single.length) {
            const owned = (await strapi.documents('api::entitlement.entitlement').findMany({
              filters: { email: customer.email, product: { documentId: { $in: single.map((p) => p.documentId) } } },
              populate: { product: { fields: ['documentId', 'title', 'slug'] } },
            })) as any[];
            if (owned.length) {
              const titles = [...new Set(owned.map((e) => e.product?.title).filter(Boolean))];
              throw new CheckoutError(`You've already bought ${titles.join(', ')} with this email.`, 409, {
                code: 'ALREADY_OWNED',
                products: owned.map((e) => ({ productId: e.product.documentId, slug: e.product.slug, title: e.product.title })),
              });
            }
          }
        }
        ctx.body = await createOrder(strapi, { type: 'product', customer, items });
        return;
      }

      if (body.type === 'event') {
        const customer = cleanCustomer(body.customer);
        const ev = (await strapi.documents('api::event.event').findFirst({
          status: 'published',
          filters: { slug: String(body.event ?? '') },
          populate: ['programme'],
        })) as any;
        if (!ev) throw new CheckoutError('This event is not available.', 404);
        // Programme batches register through the programme (questions, quota, waitlist)
        if (ev.programme) throw new CheckoutError('Please register on the programme page.', 409);
        if (new Date(ev.endAt).getTime() < Date.now()) throw new CheckoutError('This event has already taken place.');
        if ((await seatsLeft(strapi, 'event', ev)) === 0) throw new CheckoutError('Sorry, this event is sold out.', 409);
        ctx.body = await createOrder(strapi, {
          type: 'event-ticket',
          customer,
          event: ev.documentId,
          items: [{ productTitle: `Ticket — ${ev.title}`, productSlug: ev.slug, unitPrice: Number(ev.price) || 0, quantity: 1 }],
        });
        return;
      }

      if (body.type === 'offer') {
        const of = (await strapi.documents('api::offer.offer').findFirst({
          status: 'published',
          filters: { slug: String(body.offer ?? '') },
        })) as any;
        if (!of) throw new CheckoutError('This offer is no longer available.', 404);
        let customer;
        let parentOrderNumber: string | undefined;
        if (body.parentOrder) {
          const parent = await orderWithToken(String(body.parentOrder), String(body.parentToken ?? ''));
          if (!parent || parent.status !== 'paid') throw new CheckoutError('This offer link has expired.', 403);
          customer = { name: parent.customerName, email: parent.customerEmail, phone: parent.customerPhone };
          parentOrderNumber = parent.orderNumber;
        } else {
          customer = cleanCustomer(body.customer);
        }
        if ((await seatsLeft(strapi, 'offer', of)) === 0) throw new CheckoutError('Sorry, all places for this offer are taken.', 409);
        ctx.body = await createOrder(strapi, {
          type: 'offer',
          customer,
          offer: of.documentId,
          parentOrderNumber,
          items: [{ productTitle: of.title, productSlug: of.slug, unitPrice: Number(of.price) || 0, quantity: 1 }],
        });
        return;
      }

      throw new CheckoutError('Unknown checkout type.');
    } catch (err) {
      fail(ctx, err);
    }
  },

  /**
   * GET /api/checkout/order?order=ORD-…&token=…
   * Used by /checkout/success: verifies with Paystack if still pending, then
   * returns what the buyer may see (downloads, event details, booking, offer).
   */
  async access(ctx) {
    try {
      const { order: number, token } = ctx.query as Record<string, string>;
      const order = await orderWithToken(number, token);
      if (!order) throw new CheckoutError('Order not found.', 404);
      const fresh = await confirmIfPaid(strapi, order.orderNumber);
      ctx.body = await orderView(strapi, fresh);
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** GET /api/checkout/download?order=…&token=…&item=<index|offer> — streams a purchased file. */
  async download(ctx) {
    try {
      const { order: number, token, item } = ctx.query as Record<string, string>;
      const order = await orderWithToken(number, token);
      if (!order || order.status !== 'paid') throw new CheckoutError('Download not available.', 404);
      const file =
        item === 'offer' ? order.offer?.product?.downloadFile : order.items?.[Number(item)]?.product?.downloadFile;
      const media = resolveMedia(file);
      if (!media) throw new CheckoutError('File not found. Please contact us.', 404);
      if (media.url) return ctx.redirect(media.url);
      ctx.attachment(media.name);
      if (media.mime) ctx.type = media.mime;
      ctx.body = fs.createReadStream(media.localPath!);
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** GET /api/payments/verify?reference=ORD-… (kept for older clients) */
  async verify(ctx) {
    const reference = (ctx.query as Record<string, string>).reference;
    if (!reference) return ctx.badRequest('reference query parameter is required.');
    const order = await confirmIfPaid(strapi, reference);
    return ctx.send({ success: order?.status === 'paid', reference });
  },

  /** POST /api/webhooks/paystack — signed by Paystack, fulfils charge.success. */
  async webhook(ctx) {
    const signature = String(ctx.request.headers['x-paystack-signature'] ?? '');
    const raw = (ctx.request.body as any)?.[Symbol.for('unparsedBody')] ?? JSON.stringify(ctx.request.body);
    const paystack = strapi.service('api::payment.payment');
    if (!signature || !paystack.verifyWebhookSignature(String(raw), signature)) {
      strapi.log.warn('[webhook] Invalid Paystack signature');
      return ctx.unauthorized('Invalid webhook signature.');
    }

    const event = ctx.request.body as any;
    if (event?.event === 'charge.success' && event.data?.reference) {
      const order = await loadOrder(strapi, String(event.data.reference));
      if (order && order.status === 'pending' && Math.round(Number(order.total) * 100) <= Number(event.data.amount)) {
        await fulfilOrder(strapi, order.orderNumber, event.data);
      }
    }
    ctx.status = 200;
    ctx.body = { received: true };
  },
};
