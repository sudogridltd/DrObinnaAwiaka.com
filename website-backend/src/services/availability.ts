/**
 * Booking availability — what counts as an "opening".
 *
 * A slot is open when it:
 *   - falls inside the weekly opening hours set on the Booking Page (in its timezone)
 *   - is not on a blocked date
 *   - starts at least `minNoticeHours` from now and within `maxDaysAhead` days
 *   - does not overlap (plus `bufferMinutes` either side) an existing booking that
 *     is confirmed, pending, or held for payment (hold not yet expired), or a
 *     published event
 *
 * Times are computed in the configured IANA timezone (default Africa/Lagos) and
 * returned as UTC ISO strings, so the browser can show them in any zone.
 */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface BookingSettings {
  timezone: string;
  weeklyHours: Array<{ day: string; start: string; end: string }>;
  blockedDates: Array<{ date: string; reason?: string | null }>;
  slotStepMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  holdMinutes: number;
}

export interface Slot {
  start: string; // ISO UTC
  end: string; // ISO UTC
  label: string; // "9:00 AM" in the booking timezone
}

export interface DayAvailability {
  date: string; // YYYY-MM-DD in the booking timezone
  slots: Slot[];
}

/** Statuses that occupy the calendar. payment_pending only while its hold is valid. */
export const ACTIVE_BOOKING_STATUSES = ['pending', 'confirmed', 'rescheduled'] as Array<'pending' | 'confirmed' | 'rescheduled'>;

const DEFAULT_SETTINGS: BookingSettings = {
  timezone: 'Africa/Lagos',
  weeklyHours: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day) => ({
    day,
    start: '09:00',
    end: '17:00',
  })),
  blockedDates: [],
  slotStepMinutes: 30,
  bufferMinutes: 15,
  minNoticeHours: 12,
  maxDaysAhead: 60,
  holdMinutes: 20,
};

export async function loadBookingSettings(strapi: any): Promise<BookingSettings> {
  const page = (await strapi.documents('api::booking-page.booking-page').findFirst({
    populate: ['weeklyHours', 'blockedDates'],
  })) as any;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    timezone: isValidTimeZone(page?.timezone) ? page.timezone : DEFAULT_SETTINGS.timezone,
    weeklyHours: page?.weeklyHours?.length ? page.weeklyHours : DEFAULT_SETTINGS.weeklyHours,
    blockedDates: page?.blockedDates ?? [],
    slotStepMinutes: Math.max(5, num(page?.slotStepMinutes, DEFAULT_SETTINGS.slotStepMinutes)),
    bufferMinutes: Math.max(0, num(page?.bufferMinutes, DEFAULT_SETTINGS.bufferMinutes)),
    minNoticeHours: Math.max(0, num(page?.minNoticeHours, DEFAULT_SETTINGS.minNoticeHours)),
    maxDaysAhead: Math.max(1, num(page?.maxDaysAhead, DEFAULT_SETTINGS.maxDaysAhead)),
    holdMinutes: Math.max(5, num(page?.holdMinutes, DEFAULT_SETTINGS.holdMinutes)),
  };
}

function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Offset (ms) of `timeZone` from UTC at instant `utcMs`. */
function tzOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** UTC instant for a wall-clock date ("2026-12-01") and time ("09:30") in `timeZone`. */
export function zonedToUtc(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - tzOffsetMs(guess, timeZone);
  // second pass settles DST transitions
  return guess - tzOffsetMs(first, timeZone);
}

/** Wall-clock date (YYYY-MM-DD) of a UTC instant in `timeZone`. */
export function zonedDate(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(utcMs)
  );
}

export function formatTime(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(utcMs));
}

export function formatDateLong(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(utcMs));
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function weekday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

const toMinutes = (hhmm: string) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

interface Busy {
  start: number;
  end: number;
}

/** Everything that occupies the calendar between two instants. */
async function loadBusy(strapi: any, fromMs: number, toMs: number, excludeBookingId?: string): Promise<Busy[]> {
  const nowIso = new Date().toISOString();
  const window = {
    startAt: { $lt: new Date(toMs).toISOString() },
    endAt: { $gt: new Date(fromMs).toISOString() },
  };
  const bookings = (await strapi.documents('api::booking-submission.booking-submission').findMany({
    filters: {
      ...window,
      $or: [
        { status: { $in: ACTIVE_BOOKING_STATUSES } },
        { status: 'payment_pending', holdExpiresAt: { $gt: nowIso } },
      ],
      ...(excludeBookingId ? { documentId: { $ne: excludeBookingId } } : {}),
    },
    fields: ['startAt', 'endAt'],
    limit: 1000,
  })) as any[];

  const events = (await strapi.documents('api::event.event').findMany({
    status: 'published',
    filters: window,
    fields: ['startAt', 'endAt'],
    limit: 200,
  })) as any[];

  return [...bookings, ...events]
    .filter((b) => b.startAt && b.endAt)
    .map((b) => ({ start: new Date(b.startAt).getTime(), end: new Date(b.endAt).getTime() }));
}

/**
 * Open slots for a session of `durationMinutes`, for each day from `fromDate` to
 * `toDate` (inclusive, YYYY-MM-DD in the booking timezone, capped to 62 days).
 */
export async function getAvailability(
  strapi: any,
  opts: { durationMinutes: number; fromDate?: string; toDate?: string; excludeBookingId?: string; now?: number }
): Promise<{ timezone: string; days: DayAvailability[]; settings: BookingSettings }> {
  const settings = await loadBookingSettings(strapi);
  const tz = settings.timezone;
  const now = opts.now ?? Date.now();
  const today = zonedDate(now, tz);
  const lastDay = addDays(today, settings.maxDaysAhead);

  let from = opts.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.fromDate) ? opts.fromDate : today;
  if (from < today) from = today;
  let to = opts.toDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.toDate) ? opts.toDate : addDays(from, 30);
  if (to > lastDay) to = lastDay;
  if (to > addDays(from, 62)) to = addDays(from, 62);
  if (to < from) return { timezone: tz, days: [], settings };

  const duration = Math.max(5, opts.durationMinutes || 60) * 60_000;
  const buffer = settings.bufferMinutes * 60_000;
  const earliest = now + settings.minNoticeHours * 3_600_000;
  const blocked = new Set(settings.blockedDates.map((b) => String(b.date).slice(0, 10)));

  const busy = await loadBusy(
    strapi,
    zonedToUtc(from, '00:00', tz) - buffer,
    zonedToUtc(addDays(to, 1), '00:00', tz) + buffer,
    opts.excludeBookingId
  );

  const days: DayAvailability[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const slots: Slot[] = [];
    if (!blocked.has(date)) {
      const ranges = settings.weeklyHours.filter((h) => h.day === weekday(date));
      for (const range of ranges) {
        const startMin = toMinutes(range.start);
        const endMin = toMinutes(range.end);
        for (let m = startMin; m + duration / 60_000 <= endMin; m += settings.slotStepMinutes) {
          const hh = String(Math.floor(m / 60)).padStart(2, '0');
          const mm = String(m % 60).padStart(2, '0');
          const start = zonedToUtc(date, `${hh}:${mm}`, tz);
          const end = start + duration;
          if (start < earliest) continue;
          const clash = busy.some((b) => start < b.end + buffer && end > b.start - buffer);
          if (clash) continue;
          slots.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), label: formatTime(start, tz) });
        }
      }
      slots.sort((a, b) => a.start.localeCompare(b.start));
    }
    days.push({ date, slots });
  }
  return { timezone: tz, days, settings };
}

/** True when `startIso` is currently an open slot for the given duration. */
export async function isSlotOpen(
  strapi: any,
  startIso: string,
  durationMinutes: number,
  excludeBookingId?: string
): Promise<boolean> {
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return false;
  const settings = await loadBookingSettings(strapi);
  const date = zonedDate(startMs, settings.timezone);
  const { days } = await getAvailability(strapi, { durationMinutes, fromDate: date, toDate: date, excludeBookingId });
  return !!days[0]?.slots.some((s) => new Date(s.start).getTime() === startMs);
}

/** Other active bookings overlapping [start, end) — used to catch a race after creating a booking. */
export async function findOverlaps(strapi: any, startMs: number, endMs: number, excludeBookingId: string) {
  const settings = await loadBookingSettings(strapi);
  const buffer = settings.bufferMinutes * 60_000;
  const busy = await loadBusy(strapi, startMs - buffer, endMs + buffer, excludeBookingId);
  return busy.filter((b) => startMs < b.end + buffer && endMs > b.start - buffer);
}
