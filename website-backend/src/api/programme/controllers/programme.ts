import { factories } from '@strapi/strapi';
import { verifyCaptcha } from '../../../utils/captcha';
import { CheckoutError, cleanCustomer, createOrder } from '../../../services/commerce';
import { loadProgramme, programmeState, shareInfo } from '../../../services/programmes';
import { cardPng, cardSvg } from '../../../services/share-card';
import { firstName, notifyOwner, sendMail } from '../../../services/mailer';
import { fail } from '../../payment/controllers/payment';

async function mustFind(slug: string, allowDraft = false) {
  const prog = await loadProgramme(strapi, String(slug ?? ''), { allowDraft });
  if (!prog) throw new CheckoutError('Programme not found.', 404);
  return prog;
}

const choiceOptions = (q: any) =>
  String(q.options ?? '')
    .split('\n')
    .map((o) => o.trim())
    .filter(Boolean);

export default factories.createCoreController('api::programme.programme', () => ({
  /** GET /api/programmes/:slug/status */
  async status(ctx) {
    try {
      const prog = await mustFind(ctx.params.slug);
      const { state, batch, seatsLeft } = await programmeState(strapi, prog);
      ctx.set('Cache-Control', 'no-store');
      ctx.body = {
        state,
        seatsLeft,
        batch:
          batch && state !== 'concluded'
            ? {
                title: batch.title,
                label: batch.batchLabel ?? null,
                startAt: batch.startAt,
                endAt: batch.endAt,
                timeNote: batch.timeNote ?? null,
                location: batch.location ?? null,
                price: Number(batch.price) || 0,
                originalPrice: batch.originalPrice ? Number(batch.originalPrice) : null,
                capacity: batch.capacity ?? null,
              }
            : null,
        questions: (prog.questions ?? []).map((q: any, i: number) => ({
          id: i,
          label: q.label,
          type: q.type,
          required: q.required !== false,
          options: q.type === 'choice' ? choiceOptions(q) : [],
        })),
      };
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** POST /api/programmes/:slug/register { customer, answers: { [questionId]: string }, captchaToken } */
  async register(ctx) {
    try {
      const body = (ctx.request.body ?? {}) as Record<string, any>;
      if (!(await verifyCaptcha(body.captchaToken))) {
        throw new CheckoutError('Captcha verification failed. Please refresh the page and try again.');
      }
      const customer = cleanCustomer(body.customer);
      const prog = await mustFind(ctx.params.slug);
      const { state, batch } = await programmeState(strapi, prog);
      if (state === 'full') throw new CheckoutError('Sorry, this batch is full. Join the waitlist to hear when the next one opens.', 409);
      if (state !== 'open') throw new CheckoutError('Registration is closed right now. Join the waitlist to hear when the next batch opens.', 409);

      const answers = (body.answers ?? {}) as Record<string, unknown>;
      const registration = (prog.questions ?? []).map((q: any, i: number) => {
        const answer = String(answers[i] ?? '').trim().slice(0, 2000);
        if (q.required !== false && !answer) throw new CheckoutError(`Please answer: ${q.label}`);
        if (answer && q.type === 'choice' && !choiceOptions(q).includes(answer)) throw new CheckoutError(`Please choose an option for: ${q.label}`);
        return { question: q.label, answer };
      });

      // one registration per email per batch
      const already = await strapi.documents('api::order.order').count({
        filters: { event: { documentId: batch.documentId }, customerEmail: customer.email, status: 'paid' },
      });
      if (already) throw new CheckoutError("You're already registered for this batch — check your email for the details.", 409);

      ctx.body = await createOrder(strapi, {
        type: 'event-ticket',
        customer,
        event: batch.documentId,
        registration,
        items: [
          {
            productTitle: `${prog.title} — ${batch.batchLabel || batch.title}`,
            productSlug: prog.slug,
            unitPrice: Number(batch.price) || 0,
            quantity: 1,
          },
        ],
      });
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** POST /api/programmes/:slug/waitlist { customer, captchaToken } */
  async waitlist(ctx) {
    try {
      const body = (ctx.request.body ?? {}) as Record<string, any>;
      if (!(await verifyCaptcha(body.captchaToken))) {
        throw new CheckoutError('Captcha verification failed. Please refresh the page and try again.');
      }
      const person = cleanCustomer(body.customer);
      const prog = await mustFind(ctx.params.slug);
      const existing = await strapi.documents('api::waitlist-entry.waitlist-entry').findFirst({
        filters: { programme: { documentId: prog.documentId }, email: person.email, notifiedAt: { $null: true } },
      });
      if (!existing) {
        await strapi.documents('api::waitlist-entry.waitlist-entry').create({
          data: { programme: { documentId: prog.documentId }, name: person.name, email: person.email, phone: person.phone },
        });
        await sendMail(person.email, `You're on the waitlist: ${prog.title}`, `Hi ${firstName(person.name)},`, [
          { paragraphs: [`You're on the waitlist for ${prog.title}. We'll email you as soon as registration for the next batch opens.`] },
        ]);
        await notifyOwner(`Waitlist: ${person.name} for ${prog.title}`, [
          { details: [['Name', person.name], ['Email', person.email], ['Phone', person.phone || '—']] },
        ]);
      }
      ctx.body = { ok: true };
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** GET /api/programmes/:slug/share — links + text for sharing (drafts allowed, for the admin preview). */
  async share(ctx) {
    try {
      const prog = await mustFind(ctx.params.slug, true);
      const { state, pageUrl, cardUrl, cardSvgUrl, shareText } = await shareInfo(strapi, prog);
      ctx.body = { state, pageUrl, cardUrl, cardSvgUrl, shareText, title: prog.title };
    } catch (err) {
      fail(ctx, err);
    }
  },

  async cardPng(ctx) {
    try {
      const prog = await mustFind(ctx.params.slug, true);
      const { card } = await shareInfo(strapi, prog);
      ctx.type = 'image/png';
      ctx.set('Cache-Control', 'public, max-age=300');
      if ((ctx.query as any).download) ctx.attachment(`${prog.slug}-invite.png`);
      ctx.body = await cardPng(card);
    } catch (err) {
      fail(ctx, err);
    }
  },

  async cardSvg(ctx) {
    try {
      const prog = await mustFind(ctx.params.slug, true);
      const { card } = await shareInfo(strapi, prog);
      ctx.type = 'image/svg+xml';
      ctx.set('Cache-Control', 'public, max-age=300');
      ctx.body = cardSvg(card);
    } catch (err) {
      fail(ctx, err);
    }
  },
}));
