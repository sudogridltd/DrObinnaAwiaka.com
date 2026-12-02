/**
 * The customer library: what someone bought (by email) and the content itself.
 *
 *   course   → modules → lessons (video link or upload, notes, attachment), progress
 *   ebook    → download + read online
 *   resource → library items (audio tracks, PDFs, worksheets, videos, links)
 *   bundle   → unlocks every product in `bundleItems`
 *
 * Access is an `entitlement` row per (email, product), created when an order is
 * paid. Files are served only through /api/account/file after checking it.
 */
import { formatDateLong, formatTime, loadBookingSettings } from './availability';
import { apiUrl, resolveMedia } from './commerce';
import { frontendUrl } from './mailer';

const ENT = 'api::entitlement.entitlement';
const PRODUCT_CONTENT_POPULATE = {
  image: true,
  downloadFile: true,
  bundleItems: { populate: ['image'] },
  modules: { populate: { lessons: { populate: ['video', 'attachment'] } } },
  assets: { populate: ['file'] },
};

/* ───────────────────────── Granting ───────────────────────── */

async function grant(strapi: any, email: string, productDocId: string, source: string, orderDocId?: string, customerDocId?: string) {
  const existing = await strapi.documents(ENT).findFirst({
    filters: { email, product: { documentId: productDocId } },
  });
  if (existing) return false;
  await strapi.documents(ENT).create({
    data: {
      email,
      source,
      product: { documentId: productDocId },
      ...(orderDocId ? { order: { documentId: orderDocId } } : {}),
      ...(customerDocId ? { customer: { documentId: customerDocId } } : {}),
    },
  });
  return true;
}

/** Give access to a product and, for bundles, to everything inside it. */
export async function grantProduct(
  strapi: any,
  email: string,
  productDocId: string,
  source: 'purchase' | 'offer' | 'gift',
  orderDocId?: string,
  customerDocId?: string
) {
  const product = (await strapi.documents('api::product.product').findOne({
    documentId: productDocId,
    status: 'published',
    populate: ['bundleItems', 'grantsSession'],
  })) as any;
  // session products give a booking credit, not something to open in the library
  if (product?.category === 'session' || product?.grantsSession) return;
  await grant(strapi, email, productDocId, source, orderDocId, customerDocId);
  for (const item of product?.bundleItems ?? []) {
    await grant(strapi, email, item.documentId, 'bundle', orderDocId, customerDocId);
  }
}

/** After a paid order: grant library access for its products / offer product. */
export async function grantForOrder(strapi: any, order: any, customerDocId?: string) {
  const email = String(order.customerEmail || '').toLowerCase();
  if (!email) return;
  if (order.paymentType === 'product') {
    for (const item of order.items ?? []) {
      if (item.product?.documentId) await grantProduct(strapi, email, item.product.documentId, 'purchase', order.documentId, customerDocId);
    }
  }
  if (order.paymentType === 'offer' && order.offer?.delivers !== 'session' && order.offer?.product?.documentId) {
    await grantProduct(strapi, email, order.offer.product.documentId, 'offer', order.documentId, customerDocId);
  }
}

/* ───────────────────────── Reading ───────────────────────── */

function videoSource(url?: string | null) {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([\w-]{6,})/);
  if (yt) return { type: 'embed', src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { type: 'embed', src: `https://player.vimeo.com/video/${vm[1]}` };
  if (/\.(mp4|webm|m3u8|mov)(\?|$)/i.test(url)) return { type: 'file', src: url };
  return { type: 'link', src: url };
}

const fileUrl = (slug: string, ref: string, inline = false) =>
  apiUrl(`/account/file?product=${encodeURIComponent(slug)}&ref=${encodeURIComponent(ref)}${inline ? '&inline=1' : ''}`);

export function kindOf(p: any): 'course' | 'ebook' | 'resource' | 'bundle' {
  if (p.bundleItems?.length || p.category === 'bundle') return 'bundle';
  if (p.modules?.length || p.category === 'course') return 'course';
  if (p.category === 'ebook') return 'ebook';
  return 'resource';
}

function lessonCount(p: any) {
  return (p.modules ?? []).reduce((n: number, m: any) => n + (m.lessons?.length ?? 0), 0);
}

/** Everything in someone's library, for the dashboard. */
export async function libraryFor(strapi: any, email: string) {
  const tz = (await loadBookingSettings(strapi)).timezone;
  const ents = (await strapi.documents(ENT).findMany({
    filters: { email },
    populate: { product: { populate: { image: true, bundleItems: true, modules: { populate: ['lessons'] } } } },
    sort: 'createdAt:desc',
    limit: 500,
  })) as any[];

  const items = ents
    .filter((e) => e.product)
    .map((e) => {
      const p = e.product;
      const total = lessonCount(p);
      const done = Array.isArray(e.progress?.completed) ? e.progress.completed.length : 0;
      return {
        slug: p.slug,
        title: p.title,
        kind: kindOf(p),
        image: p.image?.url ?? null,
        source: e.source,
        progress: total ? { done: Math.min(done, total), total } : null,
        lastOpenedAt: e.lastOpenedAt,
      };
    });

  const orders = (await strapi.documents('api::order.order').findMany({
    filters: { customerEmail: email, status: 'paid' },
    sort: 'createdAt:desc',
    limit: 100,
    populate: { event: true, items: true },
  })) as any[];

  const nowIso = new Date().toISOString();
  const bookings = (await strapi.documents('api::booking-submission.booking-submission').findMany({
    filters: { email, startAt: { $gt: nowIso }, status: { $in: ['pending', 'confirmed', 'rescheduled'] } },
    populate: ['service'],
    sort: 'startAt:asc',
  })) as any[];

  const credits = (await strapi.documents('api::session-credit.session-credit').findMany({
    filters: { customerEmail: email, status: 'unused' },
    populate: ['service'],
  })) as any[];

  return {
    email,
    items,
    orders: orders.map((o) => ({
      order: o.orderNumber,
      date: o.createdAt,
      total: Number(o.total),
      type: o.paymentType,
      summary: (o.items ?? []).map((i: any) => `${i.quantity > 1 ? `${i.quantity}× ` : ''}${i.productTitle}`).join(', '),
      url: frontendUrl(`/checkout/success?order=${o.orderNumber}&token=${o.accessToken}&offer=skip`),
    })),
    events: orders
      .filter((o) => o.paymentType === 'event-ticket' && o.event && new Date(o.event.endAt).getTime() > Date.now())
      .map((o) => ({
        title: o.event.title,
        date: formatDateLong(new Date(o.event.startAt).getTime(), tz),
        time: o.event.timeNote || formatTime(new Date(o.event.startAt).getTime(), tz),
        location: o.event.location,
        joinInstructions: o.event.joinInstructions || null,
        communityUrl: o.event.communityUrl || null,
      })),
    bookings: bookings.map((b) => ({
      service: b.service?.title || b.sessionType,
      date: formatDateLong(new Date(b.startAt).getTime(), tz),
      time: `${formatTime(new Date(b.startAt).getTime(), tz)} – ${formatTime(new Date(b.endAt).getTime(), tz)}`,
      status: b.status,
    })),
    credits: credits.map((c) => ({ service: c.service?.title, url: frontendUrl(`/booking?credit=${c.token}`) })),
  };
}

async function ownedProduct(strapi: any, email: string, slug: string) {
  const product = (await strapi.documents('api::product.product').findFirst({
    filters: { slug },
    status: 'published',
    populate: PRODUCT_CONTENT_POPULATE,
  })) as any;
  if (!product) return null;
  const ent = (await strapi.documents(ENT).findFirst({
    filters: { email, product: { documentId: product.documentId } },
  })) as any;
  return ent ? { product, ent } : null;
}

/** One library item with its content, or null if not owned. */
export async function itemFor(strapi: any, email: string, slug: string) {
  const owned = await ownedProduct(strapi, email, slug);
  if (!owned) return null;
  const { product: p, ent } = owned;
  await strapi.documents(ENT).update({ documentId: ent.documentId, data: { lastOpenedAt: new Date().toISOString() } });
  const kind = kindOf(p);
  const completed: string[] = Array.isArray(ent.progress?.completed) ? ent.progress.completed : [];

  return {
    slug: p.slug,
    title: p.title,
    kind,
    image: p.image?.url ?? null,
    description: p.shortDescription,
    note: p.libraryNote ?? null,
    download: p.downloadFile ? fileUrl(p.slug, 'download') : null,
    readOnline: p.downloadFile && p.readOnline !== false && /pdf/i.test(p.downloadFile.mime || p.downloadFile.ext || '') ? fileUrl(p.slug, 'download', true) : null,
    accessUrl: p.accessUrl ?? null,
    modules: (p.modules ?? []).map((m: any, mi: number) => ({
      title: m.title,
      lessons: (m.lessons ?? []).map((l: any, li: number) => {
        const key = `${mi}.${li}`;
        const video = l.video ? { type: 'file', src: fileUrl(p.slug, `m${mi}l${li}v`, true) } : videoSource(l.videoUrl);
        return {
          key,
          title: l.title,
          durationMinutes: l.durationMinutes ?? null,
          notes: l.notes ?? null,
          video,
          attachment: l.attachment ? { name: l.attachment.name, url: fileUrl(p.slug, `m${mi}l${li}a`) } : null,
          done: completed.includes(key),
        };
      }),
    })),
    assets: (p.assets ?? []).map((a: any, ai: number) => ({
      title: a.title,
      kind: a.kind,
      description: a.description ?? null,
      durationMinutes: a.durationMinutes ?? null,
      url: a.file ? fileUrl(p.slug, `a${ai}`, a.kind !== 'worksheet' && a.kind !== 'file') : a.url ?? null,
      downloadUrl: a.file ? fileUrl(p.slug, `a${ai}`) : null,
      external: !a.file && !!a.url,
    })),
    bundleItems: (p.bundleItems ?? []).map((b: any) => ({ slug: b.slug, title: b.title, category: b.category, image: b.image?.url ?? null })),
    progress: lessonCount(p) ? { done: completed.length, total: lessonCount(p), last: ent.progress?.last ?? null } : null,
  };
}

/** The media file behind a library ref, if the email owns the product. */
export async function fileFor(strapi: any, email: string, slug: string, ref: string) {
  const owned = await ownedProduct(strapi, email, slug);
  if (!owned) return null;
  const p = owned.product;
  let media: any = null;
  if (ref === 'download') media = p.downloadFile;
  let m = ref.match(/^m(\d+)l(\d+)([va])$/);
  if (m) {
    const lesson = p.modules?.[Number(m[1])]?.lessons?.[Number(m[2])];
    media = m[3] === 'v' ? lesson?.video : lesson?.attachment;
  }
  m = ref.match(/^a(\d+)$/);
  if (m) media = p.assets?.[Number(m[1])]?.file;
  return resolveMedia(media);
}

export async function setLessonDone(strapi: any, email: string, slug: string, key: string, done: boolean) {
  const owned = await ownedProduct(strapi, email, slug);
  if (!owned || !/^\d+\.\d+$/.test(key)) return null;
  const set = new Set<string>(Array.isArray(owned.ent.progress?.completed) ? owned.ent.progress.completed : []);
  if (done) set.add(key);
  else set.delete(key);
  const progress = { completed: [...set], last: key };
  await strapi.documents(ENT).update({ documentId: owned.ent.documentId, data: { progress } });
  return progress;
}

/** Public "what's included" for the shop (titles only, no content). */
export async function outlineFor(strapi: any, slug: string) {
  const p = (await strapi.documents('api::product.product').findFirst({
    filters: { slug },
    status: 'published',
    populate: { downloadFile: true, bundleItems: true, modules: { populate: ['lessons'] }, assets: true },
  })) as any;
  if (!p) return null;
  return {
    kind: kindOf(p),
    modules: (p.modules ?? []).map((m: any) => ({
      title: m.title,
      lessons: (m.lessons ?? []).map((l: any) => ({ title: l.title, durationMinutes: l.durationMinutes ?? null, preview: !!l.isPreview })),
    })),
    assets: (p.assets ?? []).map((a: any) => ({ title: a.title, kind: a.kind, durationMinutes: a.durationMinutes ?? null })),
    bundleItems: (p.bundleItems ?? []).map((b: any) => ({ slug: b.slug, title: b.title, category: b.category })),
    hasDownload: !!p.downloadFile,
    readOnline: !!p.downloadFile && p.readOnline !== false,
  };
}
