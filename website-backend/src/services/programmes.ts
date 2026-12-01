/**
 * Programmes (Xhale for Singles, for Married, for Boys …) run in batches.
 *
 * A programme takes registrations for its `currentBatch` (an Event with date,
 * venue, price and capacity) while `registrationOpen` is on. When the batch's
 * paid seats reach its capacity, registration switches off by itself. The
 * owner then sets the next batch and switches registration back on, which
 * emails everyone on the waitlist.
 */
import { loadBookingSettings, formatDateLong } from './availability';
import { frontendUrl, firstName, notifyOwner, sendMail } from './mailer';
import { apiUrl } from './commerce';
import type { CardInput } from './share-card';

export type ProgrammeState = 'open' | 'full' | 'closed' | 'no-batch' | 'concluded';

const UID = 'api::programme.programme';

export async function loadProgramme(strapi: any, slug: string, opts: { allowDraft?: boolean } = {}) {
  const query = {
    filters: { slug },
    populate: { currentBatch: true, questions: true, image: true },
  };
  let prog = (await strapi.documents(UID).findFirst({ ...query, status: 'published' })) as any;
  if (!prog && opts.allowDraft) prog = (await strapi.documents(UID).findFirst({ ...query, status: 'draft' })) as any;
  return prog;
}

/** Seats paid for in a batch (pending checkouts don't close registration). */
async function paidSeats(strapi: any, eventDocumentId: string): Promise<number> {
  return strapi.documents('api::order.order').count({
    filters: { event: { documentId: eventDocumentId }, status: 'paid' },
  });
}

/** Seats left counting paid seats and checkouts started in the last 30 minutes. */
async function seatsAvailable(strapi: any, batch: any): Promise<number | null> {
  if (!batch?.capacity) return null;
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const taken = await strapi.documents('api::order.order').count({
    filters: {
      event: { documentId: batch.documentId },
      $or: [{ status: 'paid' }, { status: 'pending', createdAt: { $gt: since } }],
    },
  });
  return Math.max(0, batch.capacity - taken);
}

export async function programmeState(strapi: any, prog: any) {
  const batch = prog?.currentBatch ?? null;
  let state: ProgrammeState;
  let seatsLeft: number | null = null;
  if (!batch) state = 'no-batch';
  else if (new Date(batch.endAt).getTime() < Date.now()) state = 'concluded';
  else if (!prog.registrationOpen) state = 'closed';
  else {
    seatsLeft = await seatsAvailable(strapi, batch);
    state = seatsLeft === 0 ? 'full' : 'open';
  }
  return { state, batch, seatsLeft };
}

export const programmePageUrl = (slug: string) => frontendUrl(`/xhale/${slug}`);

export async function shareInfo(strapi: any, prog: any) {
  const { state, batch } = await programmeState(strapi, prog);
  const tz = (await loadBookingSettings(strapi)).timezone;
  const pageUrl = programmePageUrl(prog.slug);
  const card: CardInput = {
    brand: prog.brand || 'Xhale',
    group: prog.group || prog.title,
    tagline: prog.tagline,
    accent: prog.accentColor,
    url: pageUrl,
    batchLine: batch && state !== 'concluded'
      ? [batch.batchLabel, formatDateLong(new Date(batch.startAt).getTime(), tz)].filter(Boolean).join(' · ')
      : 'Next batch coming soon',
    venueLine: batch && state !== 'concluded' ? batch.location : null,
    statusLine: state === 'open' ? 'Scan to register' : 'Scan to join the waitlist',
  };
  const version = encodeURIComponent(String(prog.updatedAt || '').slice(0, 19));
  const title = `${prog.brand || 'Xhale'} for ${prog.group}`;
  return {
    state,
    pageUrl,
    cardUrl: apiUrl(`/programmes/${prog.slug}/card.png?v=${version}`),
    cardSvgUrl: apiUrl(`/programmes/${prog.slug}/card.svg?v=${version}`),
    shareText: `${title}${prog.tagline ? ` — ${prog.tagline}` : ''}. Register here: ${pageUrl}`,
    card,
  };
}

/** After a seat is paid: switch registration off when the batch is full. */
export async function closeIfFull(strapi: any, event: any) {
  const progRef = event?.programme;
  if (!progRef?.documentId || !event.capacity) return;
  const paid = await paidSeats(strapi, event.documentId);
  if (paid < event.capacity) return;
  const prog = (await strapi.documents(UID).findOne({ documentId: progRef.documentId, status: 'published', populate: ['currentBatch'] })) as any;
  if (!prog?.registrationOpen || prog.currentBatch?.documentId !== event.documentId) return;
  // Set it on both the draft and the published version directly: publishing
  // here would also publish any unsaved-for-release edits the owner is making.
  await strapi.db.query(UID).updateMany({ where: { documentId: prog.documentId }, data: { registrationOpen: false } });
  await notifyOwner(`${prog.title}: ${event.batchLabel || event.title} is full — registration closed`, [
    {
      paragraphs: [
        `All ${event.capacity} seats are taken, so registration has been switched off.`,
        'When this batch is done: create the next batch (an Event), set it as the programme\'s Current batch, switch "Registration open" back on and publish. Everyone on the waitlist is emailed automatically.',
      ],
    },
  ]);
}

/** Email the waitlist once registration is open again (each person once). */
export async function notifyWaitlistIfOpen(strapi: any, programmeDocumentId: string) {
  const prog = (await strapi.documents(UID).findOne({
    documentId: programmeDocumentId,
    status: 'published',
    populate: { currentBatch: true },
  })) as any;
  if (!prog) return;
  const { state, batch } = await programmeState(strapi, prog);
  if (state !== 'open') return;
  const entries = (await strapi.documents('api::waitlist-entry.waitlist-entry').findMany({
    filters: { programme: { documentId: programmeDocumentId }, notifiedAt: { $null: true } },
    limit: 1000,
  })) as any[];
  if (!entries.length) return;
  const tz = (await loadBookingSettings(strapi)).timezone;
  const when = batch ? formatDateLong(new Date(batch.startAt).getTime(), tz) : '';
  let sent = 0;
  for (const entry of entries) {
    const result = await sendMail(entry.email, `Registration is open: ${prog.title}`, `Hi ${firstName(entry.name)},`, [
      {
        paragraphs: [
          `You asked us to let you know — registration for ${prog.title} is open again${when ? ` (${batch.batchLabel ? batch.batchLabel + ', ' : ''}${when})` : ''}. Seats are limited.`,
        ],
        buttons: [{ label: 'Register now', url: programmePageUrl(prog.slug) }],
      },
    ]);
    // only mark people we actually reached; the rest are retried on the next save/publish
    if (!result.success) continue;
    sent++;
    await strapi.documents('api::waitlist-entry.waitlist-entry').update({
      documentId: entry.documentId,
      data: { notifiedAt: new Date().toISOString() },
    });
  }
  strapi.log.info(`[programme] waitlist for ${prog.slug}: emailed ${sent} of ${entries.length}`);
}
