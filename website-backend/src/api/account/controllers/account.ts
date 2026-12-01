import fs from 'fs';
import { endSession, requestCode, sessionEmail, setSessionCookie, verifyCode } from '../../../services/account-auth';
import { fileFor, itemFor, libraryFor, outlineFor, setLessonDone } from '../../../services/library';
import { CheckoutError } from '../../../services/commerce';
import { fail } from '../../payment/controllers/payment';

/** Per-IP limit on code requests (on top of the per-email limit). */
const codeRequests = new Map<string, number[]>();
function tooManyFromIp(ip: string) {
  const now = Date.now();
  const recent = (codeRequests.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  codeRequests.set(ip, recent);
  if (codeRequests.size > 5000) codeRequests.clear();
  return recent.length > 15;
}

async function requireEmail(ctx: any) {
  const email = await sessionEmail(strapi, ctx);
  if (!email) throw new CheckoutError('Please sign in.', 401);
  ctx.set('Cache-Control', 'no-store');
  return email;
}

export default {
  async requestCode(ctx) {
    try {
      if (tooManyFromIp(ctx.request.ip)) throw new CheckoutError('Too many requests. Please try again later.', 429);
      await requestCode(strapi, (ctx.request.body as any)?.email);
      ctx.body = { ok: true }; // same answer whether or not the email has purchases
    } catch (err) {
      fail(ctx, err);
    }
  },

  async verify(ctx) {
    try {
      const { email, code } = (ctx.request.body ?? {}) as Record<string, string>;
      const token = await verifyCode(strapi, email, code);
      if (!token) throw new CheckoutError('That code is not right or has expired. Request a new one.', 400);
      setSessionCookie(ctx, token);
      ctx.body = { ok: true, email: String(email).trim().toLowerCase() };
    } catch (err) {
      fail(ctx, err);
    }
  },

  async logout(ctx) {
    await endSession(strapi, ctx);
    ctx.body = { ok: true };
  },

  async me(ctx) {
    const email = await sessionEmail(strapi, ctx);
    ctx.set('Cache-Control', 'no-store');
    ctx.body = { email };
  },

  async library(ctx) {
    try {
      ctx.body = await libraryFor(strapi, await requireEmail(ctx));
    } catch (err) {
      fail(ctx, err);
    }
  },

  async owned(ctx) {
    const email = await sessionEmail(strapi, ctx);
    ctx.set('Cache-Control', 'no-store');
    if (!email) {
      ctx.body = { email: null, slugs: [] };
      return;
    }
    const ents = (await strapi.documents('api::entitlement.entitlement').findMany({
      filters: { email },
      populate: { product: { fields: ['slug'] } },
      limit: 1000,
    })) as any[];
    ctx.body = { email, slugs: [...new Set(ents.map((e) => e.product?.slug).filter(Boolean))] };
  },

  async item(ctx) {
    try {
      const item = await itemFor(strapi, await requireEmail(ctx), String(ctx.params.slug));
      if (!item) throw new CheckoutError("This isn't in your library.", 404);
      ctx.body = item;
    } catch (err) {
      fail(ctx, err);
    }
  },

  async file(ctx) {
    try {
      const email = await requireEmail(ctx);
      const { product, ref, inline } = ctx.query as Record<string, string>;
      const media = await fileFor(strapi, email, String(product ?? ''), String(ref ?? ''));
      if (!media) throw new CheckoutError('File not found.', 404);
      if (media.url) return ctx.redirect(media.url);
      const stat = fs.statSync(media.localPath!);
      ctx.set('Accept-Ranges', 'bytes');
      ctx.set('Cache-Control', 'private, max-age=3600');
      if (media.mime) ctx.type = media.mime;
      if (inline) {
        ctx.set('Content-Disposition', `inline; filename="${encodeURIComponent(media.name)}"`);
        // the website (another subdomain) shows PDFs in its reader frame
        const site = (process.env.FRONTEND_URL || 'https://drobinnaawiaka.com').replace(/\/$/, '');
        const www = site.replace('://', '://www.');
        ctx.remove('X-Frame-Options');
        ctx.set('Content-Security-Policy', `frame-ancestors 'self' ${site} ${www}`);
      }
      else ctx.attachment(media.name);

      // Range requests: needed for seeking in audio/video players
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(ctx.request.headers.range ?? ''));
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
        if (start >= stat.size || start > end) {
          ctx.status = 416;
          ctx.set('Content-Range', `bytes */${stat.size}`);
          return;
        }
        ctx.status = 206;
        ctx.set('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        ctx.length = end - start + 1;
        ctx.body = fs.createReadStream(media.localPath!, { start, end });
        return;
      }
      ctx.length = stat.size;
      ctx.body = fs.createReadStream(media.localPath!);
    } catch (err) {
      fail(ctx, err);
    }
  },

  async progress(ctx) {
    try {
      const email = await requireEmail(ctx);
      const { product, lesson, done } = (ctx.request.body ?? {}) as Record<string, any>;
      const progress = await setLessonDone(strapi, email, String(product ?? ''), String(lesson ?? ''), done !== false);
      if (!progress) throw new CheckoutError("This isn't in your library.", 404);
      ctx.body = progress;
    } catch (err) {
      fail(ctx, err);
    }
  },

  async outline(ctx) {
    try {
      const outline = await outlineFor(strapi, String(ctx.params.slug));
      if (!outline) throw new CheckoutError('Not found.', 404);
      ctx.set('Cache-Control', 'public, max-age=300');
      ctx.body = outline;
    } catch (err) {
      fail(ctx, err);
    }
  },
};
