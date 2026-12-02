/**
 * Business stats for the Strapi admin home screen widgets.
 * Everything is computed from the live data (orders, bookings, events,
 * programmes, subscribers, library) and cached for a minute.
 */
import { loadBookingSettings, formatDateLong, formatTime } from './availability';

const DAY = 86_400_000;
const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) + ` ${String(y).slice(2)}`;
};
/** Monday (UTC) of the week a date falls in. */
const weekStart = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x;
};
const weekLabel = (d: Date) => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

let cache: { at: number; data: any } | null = null;

export async function dashboardStats(strapi: any, { fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.data;
  const data = await compute(strapi);
  cache = { at: Date.now(), data };
  return data;
}

async function compute(strapi: any) {
  const now = new Date();
  const tz = (await loadBookingSettings(strapi)).timezone;
  const q = (uid: string) => strapi.db.query(uid);

  /* ── Revenue ─────────────────────────────────────── */
  const yearAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const paid = (await q('api::order.order').findMany({
    where: { status: 'paid', createdAt: { $gte: yearAgo } },
    select: ['id', 'total', 'paymentType', 'createdAt', 'orderNumber', 'parentOrderNumber'],
    populate: {
      items: { populate: { product: { select: ['id'], populate: { oneTimeOffer: { select: ['id'] } } } } },
      event: { select: ['id'], populate: { oneTimeOffer: { select: ['id'] } } },
    },
  })) as any[];

  const months: string[] = [];
  for (let i = 11; i >= 0; i--) months.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
  const byMonth: Record<string, number> = Object.fromEntries(months.map((m) => [m, 0]));
  const byType: Record<string, number> = {};
  for (const o of paid) {
    const total = Number(o.total) || 0;
    const k = monthKey(new Date(o.createdAt));
    if (k in byMonth) byMonth[k] += total;
    const type = o.paymentType === 'booking-deposit' ? 'booking' : o.paymentType;
    byType[type] = (byType[type] ?? 0) + total;
  }
  const thisMonth = byMonth[months[11]];
  const lastMonth = byMonth[months[10]];

  /* ── Sales: top products, one-time offer take-up ─── */
  const since90 = new Date(now.getTime() - 90 * DAY);
  const products: Record<string, { title: string; count: number; revenue: number }> = {};
  for (const o of paid) {
    if (o.paymentType !== 'product' || new Date(o.createdAt) < since90) continue;
    for (const item of o.items ?? []) {
      const key = item.productSlug || item.productTitle;
      products[key] ??= { title: item.productTitle, count: 0, revenue: 0 };
      products[key].count += Number(item.quantity) || 1;
      products[key].revenue += Number(item.lineTotal) || 0;
    }
  }
  const topProducts = Object.values(products).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const offersTaken = paid.filter((o) => o.paymentType === 'offer' && o.parentOrderNumber).length;
  // purchases that were followed by a one-time offer page
  const offersShown = paid.filter(
    (o) => o.paymentType !== 'offer' && (o.event?.oneTimeOffer || (o.items ?? []).some((i: any) => i.product?.oneTimeOffer))
  ).length;

  /* ── Bookings ────────────────────────────────────── */
  const upcoming = (await q('api::booking-submission.booking-submission').findMany({
    where: {
      startAt: { $gte: now, $lt: new Date(now.getTime() + 7 * DAY) },
      status: { $in: ['pending', 'confirmed', 'rescheduled'] },
    },
    select: ['id', 'name', 'startAt', 'status', 'sessionType'],
    orderBy: { startAt: 'asc' },
    limit: 50,
  })) as any[];
  const weeks: Date[] = [];
  for (let i = 7; i >= 0; i--) weeks.push(new Date(weekStart(now).getTime() - i * 7 * DAY));
  const since8w = weeks[0];
  const held = (await q('api::booking-submission.booking-submission').findMany({
    where: { startAt: { $gte: since8w, $lt: new Date(weekStart(now).getTime() + 7 * DAY) } },
    select: ['id', 'startAt', 'status'],
  })) as any[];
  const bookingsPerWeek = weeks.map((w) => ({
    label: weekLabel(w),
    value: held.filter((b) => {
      const t = new Date(b.startAt).getTime();
      return t >= w.getTime() && t < w.getTime() + 7 * DAY && ['confirmed', 'completed', 'rescheduled', 'pending'].includes(b.status);
    }).length,
  }));
  const recent = (await q('api::booking-submission.booking-submission').findMany({
    where: { startAt: { $gte: since90, $lt: now } },
    select: ['id', 'status'],
  })) as any[];

  /* ── Events & Xhale ──────────────────────────────── */
  const events = (await q('api::event.event').findMany({
    where: { endAt: { $gte: now }, publishedAt: { $notNull: true } },
    select: ['id', 'documentId', 'title', 'startAt', 'capacity', 'batchLabel'],
    orderBy: { startAt: 'asc' },
    limit: 10,
  })) as any[];
  const eventRows = [];
  for (const ev of events) {
    const sold = await strapi.documents('api::order.order').count({ filters: { event: { documentId: ev.documentId }, status: 'paid' } });
    eventRows.push({ title: ev.title, date: formatDateLong(new Date(ev.startAt).getTime(), tz), sold, capacity: ev.capacity ?? null });
  }
  const programmes = (await strapi.documents('api::programme.programme').findMany({
    status: 'published',
    populate: { currentBatch: true },
    sort: 'order:asc',
  })) as any[];
  const programmeRows = [];
  for (const p of programmes) {
    const b = p.currentBatch;
    const sold = b ? await strapi.documents('api::order.order').count({ filters: { event: { documentId: b.documentId }, status: 'paid' } }) : 0;
    const waiting = await strapi.documents('api::waitlist-entry.waitlist-entry').count({
      filters: { programme: { documentId: p.documentId }, notifiedAt: { $null: true } },
    });
    programmeRows.push({
      title: p.title,
      open: !!p.registrationOpen && !!b && new Date(b.endAt).getTime() > now.getTime(),
      batch: b ? b.batchLabel || b.title : null,
      sold,
      capacity: b?.capacity ?? null,
      waiting,
    });
  }

  /* ── Audience ────────────────────────────────────── */
  const subs = (await q('api::newsletter-subscriber.newsletter-subscriber').findMany({
    where: { createdAt: { $gte: since8w } },
    select: ['id', 'createdAt', 'source', 'sourceDetail', 'status'],
  })) as any[];
  const subscribersPerWeek = weeks.map((w) => ({
    label: weekLabel(w),
    value: subs.filter((s) => {
      const t = new Date(s.createdAt).getTime();
      return t >= w.getTime() && t < w.getTime() + 7 * DAY;
    }).length,
  }));
  const totalSubscribers = await q('api::newsletter-subscriber.newsletter-subscriber').count({ where: { status: 'subscribed' } });
  const magnets: Record<string, number> = {};
  for (const s of subs) if (s.source === 'lead-magnet' && s.sourceDetail) magnets[s.sourceDetail] = (magnets[s.sourceDetail] ?? 0) + 1;
  const topMagnets = Object.entries(magnets).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([slug, count]) => ({ slug, count }));

  /* ── Library ─────────────────────────────────────── */
  const ents = (await q('api::entitlement.entitlement').findMany({
    select: ['id', 'email', 'progress', 'lastOpenedAt'],
    populate: { product: { select: ['id', 'title', 'category'], populate: { modules: { populate: { lessons: true } } } } },
  })) as any[];
  const since30 = new Date(now.getTime() - 30 * DAY);
  const activeLearners = new Set(ents.filter((e) => e.lastOpenedAt && new Date(e.lastOpenedAt) >= since30).map((e) => e.email)).size;
  const courses: Record<string, { title: string; learners: number; finished: number; pctSum: number }> = {};
  for (const e of ents) {
    const p = e.product;
    if (!p || p.category !== 'course') continue;
    const total = (p.modules ?? []).reduce((n: number, m: any) => n + (m.lessons?.length ?? 0), 0);
    if (!total) continue;
    const done = Math.min(total, Array.isArray(e.progress?.completed) ? e.progress.completed.length : 0);
    courses[p.title] ??= { title: p.title, learners: 0, finished: 0, pctSum: 0 };
    courses[p.title].learners += 1;
    courses[p.title].pctSum += done / total;
    if (done === total) courses[p.title].finished += 1;
  }

  return {
    generatedAt: now.toISOString(),
    currency: 'NGN',
    revenue: {
      thisMonth,
      lastMonth,
      last12Months: months.map((m) => ({ label: monthLabel(m), value: Math.round(byMonth[m]) })),
      byType: Object.entries(byType).map(([type, value]) => ({ type, value: Math.round(value) })).sort((a, b) => b.value - a.value),
      ordersThisMonth: paid.filter((o) => monthKey(new Date(o.createdAt)) === months[11]).length,
    },
    sales: { topProducts, offers: { shown: offersShown, taken: offersTaken } },
    bookings: {
      next7Days: upcoming.map((b) => ({
        name: b.name,
        session: b.sessionType,
        when: `${formatDateLong(new Date(b.startAt).getTime(), tz)}, ${formatTime(new Date(b.startAt).getTime(), tz)}`,
        status: b.status,
      })),
      perWeek: bookingsPerWeek,
      last90Days: {
        completed: recent.filter((b) => b.status === 'completed').length,
        cancelled: recent.filter((b) => b.status === 'cancelled').length,
        noShow: recent.filter((b) => b.status === 'no-show').length,
      },
    },
    events: { upcoming: eventRows, programmes: programmeRows },
    audience: { totalSubscribers, perWeek: subscribersPerWeek, topLeadMagnets: topMagnets },
    library: {
      activeLearners30d: activeLearners,
      owners: new Set(ents.map((e) => e.email)).size,
      courses: Object.values(courses).map((c) => ({
        title: c.title,
        learners: c.learners,
        finished: c.finished,
        avgProgress: Math.round((c.pctSum / Math.max(1, c.learners)) * 100),
      })),
    },
  };
}
