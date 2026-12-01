import fs from 'fs';
import crypto from 'crypto';
import { factories } from '@strapi/strapi';
import { verifyCaptcha } from '../../../utils/captcha';
import { CheckoutError, apiUrl, cleanCustomer, resolveMedia, signLeadMagnet } from '../../../services/commerce';
import { firstName, notifyOwner, sendMail } from '../../../services/mailer';
import { fail } from '../../payment/controllers/payment';

const findMagnet = async (slug: string) =>
  (await strapi.documents('api::lead-magnet.lead-magnet').findFirst({
    status: 'published',
    filters: { slug },
    populate: ['file'],
  })) as any;

export default factories.createCoreController('api::lead-magnet.lead-magnet', () => ({
  /**
   * POST /api/free-resources/claim  { slug, customer: { name, email }, captchaToken }
   * Adds/keeps the person on the newsletter list and returns the resource links.
   */
  async claim(ctx) {
    try {
      const body = (ctx.request.body ?? {}) as Record<string, any>;
      if (!(await verifyCaptcha(body.captchaToken))) {
        throw new CheckoutError('Captcha verification failed. Please refresh the page and try again.');
      }
      const person = cleanCustomer(body.customer);
      const slug = String(body.slug ?? '');
      const magnet = await findMagnet(slug);
      if (!magnet) throw new CheckoutError('This resource is no longer available.', 404);

      const existing = (await strapi.documents('api::newsletter-subscriber.newsletter-subscriber').findFirst({
        filters: { email: person.email },
      })) as any;
      if (!existing) {
        await strapi.documents('api::newsletter-subscriber.newsletter-subscriber').create({
          data: {
            email: person.email,
            firstName: firstName(person.name),
            status: 'subscribed',
            source: 'lead-magnet',
            sourceDetail: slug,
          },
        });
      } else if (existing.status !== 'subscribed') {
        await strapi.documents('api::newsletter-subscriber.newsletter-subscriber').update({
          documentId: existing.documentId,
          data: { status: 'subscribed', sourceDetail: slug },
        });
      }

      const download = magnet.file ? apiUrl(`/free-resources/download?slug=${encodeURIComponent(slug)}&sig=${signLeadMagnet(slug)}`) : null;
      const access = magnet.accessUrl || null;
      const buttons = [
        ...(download ? [{ label: `Download: ${magnet.title}`, url: download }] : []),
        ...(access ? [{ label: `Open: ${magnet.title}`, url: access }] : []),
      ];
      await sendMail(person.email, `Here's your free copy: ${magnet.title}`, `Hi ${firstName(person.name)},`, [
        { paragraphs: ['Thank you for your interest. Here is your free resource:'], buttons },
      ]);
      await notifyOwner(`New lead: ${person.name} (${magnet.title})`, [
        { details: [['Name', person.name], ['Email', person.email], ['Resource', magnet.title]] },
      ]);

      ctx.body = { download, access, message: magnet.successMessage || null };
    } catch (err) {
      fail(ctx, err);
    }
  },

  /** GET /api/free-resources/download?slug=…&sig=… */
  async download(ctx) {
    try {
      const { slug, sig } = ctx.query as Record<string, string>;
      const expected = signLeadMagnet(String(slug ?? ''));
      const ok = sig && sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
      if (!ok) throw new CheckoutError('This link is not valid.', 403);
      const magnet = await findMagnet(String(slug));
      const media = resolveMedia(magnet?.file);
      if (!media) throw new CheckoutError('File not found.', 404);
      if (media.url) return ctx.redirect(media.url);
      ctx.attachment(media.name);
      if (media.mime) ctx.type = media.mime;
      ctx.body = fs.createReadStream(media.localPath!);
    } catch (err) {
      fail(ctx, err);
    }
  },
}));
