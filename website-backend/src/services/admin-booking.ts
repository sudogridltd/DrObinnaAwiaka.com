/**
 * Admin booking form helpers: the option lists behind the "Session type" and
 * "Session time" pickers (src/admin/fields), and the server-side fill-in that
 * makes an admin-made booking look like one made on the website.
 */
import { getAvailability, loadBookingSettings, zonedDate, formatTime } from './availability';

const SERVICE = 'api::service.service';
const BOOKING = 'api::booking-submission.booking-submission';

const minutes = (service: any) => Math.max(5, Number(service?.durationMinutes) || 60);

async function publishedServices(strapi: any) {
  return (await strapi.documents(SERVICE).findMany({
    status: 'published',
    fields: ['title', 'slug', 'durationMinutes', 'price', 'bookable', 'order'],
    sort: ['order:asc', 'title:asc'],
    limit: 200,
  })) as any[];
}

/** GET /drob-dashboard/booking-options */
export async function bookingOptions(strapi: any) {
  const settings = await loadBookingSettings(strapi);
  const services = await publishedServices(strapi);
  const titles = new Set(services.map((s) => String(s.title).toLowerCase()));
  // Session types already used on bookings that are not a service (typed in by hand)
  const rows = (await strapi.db.query(BOOKING).findMany({ select: ['sessionType'], limit: 2000, orderBy: { id: 'desc' } })) as any[];
  const custom = [...new Set(rows.map((r) => String(r.sessionType ?? '').trim()).filter(Boolean))]
    .filter((t) => !titles.has(t.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return {
    timezone: settings.timezone,
    services: services.map((s) => ({
      title: s.title,
      slug: s.slug,
      durationMinutes: minutes(s),
      price: Number(s.price) || 0,
      bookable: s.bookable !== false,
    })),
    sessionTypes: custom,
  };
}

/** GET /drob-dashboard/booking-slots?date=YYYY-MM-DD&duration=60&exclude=<documentId> */
export async function bookingSlots(strapi: any, q: { date?: string; duration?: string; exclude?: string }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(q.date ?? '')) ? String(q.date) : undefined;
  const result = await getAvailability(strapi, {
    durationMinutes: Number(q.duration) || 60,
    fromDate: date,
    toDate: date,
    excludeBookingId: q.exclude ? String(q.exclude) : undefined,
  });
  const day = result.days.find((d) => d.date === date) ?? result.days[0];
  return { timezone: result.timezone, date: day?.date ?? date ?? null, slots: day?.slots ?? [] };
}

const hasRelationChange = (v: any) =>
  v && typeof v === 'object' && ((v.connect?.length ?? 0) > 0 || (v.disconnect?.length ?? 0) > 0 || Array.isArray(v.set));

/**
 * Lifecycle fill-in (beforeCreate / beforeUpdate) for bookings saved in the admin:
 *  - session type matching a service → link that service (unless the relation
 *    was changed by hand in the same save), and use its price when no amount
 *  - start time → end time (service duration), preferred date/time
 */
export async function fillBookingFromAdmin(strapi: any, data: any, previous?: { startAt?: string | null; endAt?: string | null }) {
  if (!data) return;
  let service: any = null;

  if (typeof data.sessionType === 'string' && data.sessionType.trim()) {
    data.sessionType = data.sessionType.trim();
    service = await strapi.db.query(SERVICE).findOne({
      where: { title: { $eqi: data.sessionType }, publishedAt: { $notNull: true } },
      select: ['id', 'title', 'durationMinutes', 'price'],
    });
    if (service) {
      data.sessionType = service.title;
      if (!hasRelationChange(data.service)) data.service = service.id;
      if ((data.amount === undefined || data.amount === null || data.amount === '') && previous === undefined) {
        data.amount = Number(service.price) || 0;
      }
    }
  }

  if (data.startAt) {
    const start = new Date(data.startAt).getTime();
    if (Number.isNaN(start)) return;
    const startChanged = !previous || !previous.startAt || new Date(previous.startAt).getTime() !== start;
    const end = data.endAt ? new Date(data.endAt).getTime() : NaN;
    if (startChanged || Number.isNaN(end) || end <= start) {
      data.endAt = new Date(start + minutes(service) * 60_000).toISOString();
    }
    const tz = (await loadBookingSettings(strapi)).timezone;
    data.preferredDate = zonedDate(start, tz);
    data.preferredTime = formatTime(start, tz);
  }
}
