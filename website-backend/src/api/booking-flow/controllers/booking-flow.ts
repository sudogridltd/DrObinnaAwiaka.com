import { verifyCaptcha } from '../../../utils/captcha';
import { getAvailability, isSlotOpen, loadBookingSettings, zonedDate, formatTime, ACTIVE_BOOKING_STATUSES } from '../../../services/availability';
import { CheckoutError, cleanCustomer, createOrder, sendBookingConfirmed } from '../../../services/commerce';
import { fail } from '../../payment/controllers/payment';

async function findService(slug: string) {
  const service = (await strapi.documents('api::service.service').findFirst({
    status: 'published',
    filters: { slug },
  })) as any;
  if (!service || service.bookable === false) throw new CheckoutError('This session type cannot be booked online.', 404);
  return service;
}

async function findCredit(token: string) {
  if (!token || !/^[a-f0-9]{16,64}$/.test(token)) return null;
  return (await strapi.documents('api::session-credit.session-credit').findFirst({
    filters: { token },
    populate: ['service'],
  })) as any;
}

const minutes = (service: any) => Math.max(5, Number(service.durationMinutes) || 60);

export default {
  /** GET /api/booking/availability?service=<slug>&from=YYYY-MM-DD&to=YYYY-MM-DD[&credit=<token>] */
  async availability(ctx) {
    try {
      const { service: slug, from, to, credit: creditToken } = ctx.query as Record<string, string>;
      // A prepaid credit may be for a service that is not publicly bookable
      const credit = creditToken ? await findCredit(String(creditToken)) : null;
      const service = credit?.status === 'unused' && credit.service ? credit.service : await findService(String(slug ?? ''));
      const result = await getAvailability(strapi, { durationMinutes: minutes(service), fromDate: from, toDate: to });
      ctx.set('Cache-Control', 'no-store');
      ctx.body = {
        timezone: result.timezone,
        durationMinutes: minutes(service),
        maxDaysAhead: result.settings.maxDaysAhead,
        holdMinutes: result.settings.holdMinutes,
        days: result.days,
      };
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** GET /api/booking/credit?token=… → which session the credit is for. */
  async credit(ctx) {
    try {
      const credit = await findCredit(String((ctx.query as any).token ?? ''));
      if (!credit) throw new CheckoutError('This booking link is not valid.', 404);
      ctx.body = {
        status: credit.status,
        expired: credit.expiresAt ? new Date(credit.expiresAt).getTime() < Date.now() : false,
        service: credit.service?.slug ?? null,
        serviceTitle: credit.service?.title ?? null,
        name: credit.customerName,
        email: credit.customerEmail,
        phone: credit.customerPhone,
      };
    } catch (err) {
      fail(ctx, err);
    }
  },

  /**
   * POST /api/booking/reserve
   *   { service: '<slug>', start: '<ISO>', customer: { name, email, phone }, goals, notes, captchaToken, credit? }
   * → { status: 'confirmed', details }                        free session or prepaid credit
   * → { status: 'payment_required', order, token, amount, authorizationUrl, holdMinutes }
   */
  async reserve(ctx) {
    try {
      const body = (ctx.request.body ?? {}) as Record<string, any>;
      if (!(await verifyCaptcha(body.captchaToken))) {
        throw new CheckoutError('Captcha verification failed. Please refresh the page and try again.');
      }
      const customer = cleanCustomer(body.customer);

      let credit: any = null;
      let service: any;
      if (body.credit) {
        credit = await findCredit(String(body.credit));
        if (!credit || credit.status !== 'unused') throw new CheckoutError('This booking link has already been used.', 409);
        if (credit.expiresAt && new Date(credit.expiresAt).getTime() < Date.now()) throw new CheckoutError('This booking link has expired.', 410);
        service = credit.service;
        if (!service) throw new CheckoutError('This booking link is not valid.', 404);
      } else {
        service = await findService(String(body.service ?? ''));
      }

      const start = new Date(String(body.start ?? ''));
      if (Number.isNaN(start.getTime())) throw new CheckoutError('Please choose a time.');
      const duration = minutes(service);
      if (!(await isSlotOpen(strapi, start.toISOString(), duration))) {
        throw new CheckoutError('Sorry, that time is no longer available. Please pick another slot.', 409);
      }

      const settings = await loadBookingSettings(strapi);
      const price = credit ? 0 : Math.max(0, Number(service.price) || 0);
      const startMs = start.getTime();
      const endMs = startMs + duration * 60_000;
      const holdExpiresAt = price > 0 ? new Date(Date.now() + settings.holdMinutes * 60_000).toISOString() : null;

      const booking = (await strapi.documents('api::booking-submission.booking-submission').create({
        data: {
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          sessionType: service.title,
          service: { documentId: service.documentId },
          startAt: new Date(startMs).toISOString(),
          endAt: new Date(endMs).toISOString(),
          preferredDate: zonedDate(startMs, settings.timezone),
          preferredTime: formatTime(startMs, settings.timezone),
          goals: body.goals ? String(body.goals).slice(0, 4000) : null,
          notes: body.notes ? String(body.notes).slice(0, 4000) : null,
          amount: price,
          status: price > 0 ? 'payment_pending' : 'confirmed',
          holdExpiresAt,
        },
      })) as any;

      // Two people may have grabbed the same slot at once: the earlier booking wins.
      const buffer = settings.bufferMinutes * 60_000;
      const rivals = (await strapi.documents('api::booking-submission.booking-submission').findMany({
        filters: {
          documentId: { $ne: booking.documentId },
          startAt: { $lt: new Date(endMs + buffer).toISOString() },
          endAt: { $gt: new Date(startMs - buffer).toISOString() },
          id: { $lt: booking.id },
          $or: [
            { status: { $in: ACTIVE_BOOKING_STATUSES } },
            { status: 'payment_pending', holdExpiresAt: { $gt: new Date().toISOString() } },
          ],
        },
        fields: ['id'],
      })) as any[];
      if (rivals.length) {
        await strapi.documents('api::booking-submission.booking-submission').delete({ documentId: booking.documentId });
        throw new CheckoutError('Sorry, someone just booked that time. Please pick another slot.', 409);
      }

      if (credit) {
        await strapi.documents('api::session-credit.session-credit').update({
          documentId: credit.documentId,
          data: { status: 'used', booking: { documentId: booking.documentId } },
        });
      }

      if (price <= 0) {
        try {
          const [first, ...rest] = customer.name.split(/\s+/);
          const c = await strapi.service('api::customer.customer').findOrCreate(customer.email, {
            firstName: first,
            lastName: rest.join(' ') || undefined,
            phone: customer.phone || undefined,
          });
          if (c?.documentId) {
            await strapi.documents('api::booking-submission.booking-submission').update({
              documentId: booking.documentId,
              data: { customer: { documentId: c.documentId } },
            });
          }
        } catch (err) {
          strapi.log.warn(`[booking] customer link failed: ${(err as Error).message}`);
        }
        const full = { ...booking, service };
        await sendBookingConfirmed(strapi, full);
        ctx.body = {
          status: 'confirmed',
          reference: `BK-${booking.id}`,
          start: booking.startAt,
          end: booking.endAt,
          timezone: settings.timezone,
          service: service.title,
        };
        return;
      }

      let checkout;
      try {
        checkout = await createOrder(strapi, {
          type: 'booking',
          customer,
          bookingSubmission: booking.documentId,
          items: [{ productTitle: `${service.title} — ${zonedDate(startMs, settings.timezone)} ${formatTime(startMs, settings.timezone)}`, productSlug: service.slug, unitPrice: price, quantity: 1 }],
        });
      } catch (err) {
        // Payment could not start: free the slot straight away instead of holding it
        await strapi.documents('api::booking-submission.booking-submission').delete({ documentId: booking.documentId });
        throw err;
      }
      ctx.body = { status: 'payment_required', holdMinutes: settings.holdMinutes, ...checkout };
    } catch (err) {
      fail(ctx, err);
    }
  },
};
