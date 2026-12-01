/**
 * One-time data fixes for databases created before a change in the seed data.
 * Each migration runs once per database; completion is recorded in Strapi's
 * core store, so restarts and deploys never repeat it.
 *
 * The seeder only creates missing records (so admin edits are never
 * overwritten), which means rows seeded earlier keep their old values — these
 * migrations bring those rows up to date.
 */
import fs from 'fs';
import path from 'path';

const STORE = { type: 'core' as const, name: 'data-migrations' };
const EXCHANGE_RATE = 1650; // the ₦/$ rate the site's naira labels were based on
const USD_THRESHOLD = 5000; // a price under ₦5,000 here is a leftover dollar amount

function seedContent(): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'database', 'seeds', 'static-content.json'), 'utf8'));
  } catch {
    return {};
  }
}

const dollarLabelToNaira = (label: string) =>
  label.replace(/\$\s?([\d,.]+)/g, (_: string, n: string) =>
    `₦${Math.round(Number(n.replace(/,/g, '')) * EXCHANGE_RATE).toLocaleString('en-NG')}`
  );

/** 2026-12: prices still in dollars; services without bookable/duration. */
async function nairaAndBookableServices(strapi: any) {
  const seed = seedContent();
  let converted = 0;

  // db.query touches every row, draft and published versions alike
  for (const uid of ['api::product.product', 'api::service.service']) {
    const rows = (await strapi.db.query(uid).findMany()) as any[];
    for (const row of rows) {
      const data: Record<string, unknown> = {};
      const price = Number(row.price);
      if (price > 0 && price < USD_THRESHOLD) data.price = Math.round(price * EXCHANGE_RATE);
      const original = Number(row.originalPrice);
      if (original > 0 && original < USD_THRESHOLD) data.originalPrice = Math.round(original * EXCHANGE_RATE);
      const deposit = Number(row.depositAmount);
      if (deposit > 0 && deposit < USD_THRESHOLD) data.depositAmount = Math.round(deposit * EXCHANGE_RATE);
      if (typeof row.priceLabel === 'string' && row.priceLabel.includes('$')) data.priceLabel = dollarLabelToNaira(row.priceLabel);
      if (Object.keys(data).length) {
        await strapi.db.query(uid).update({ where: { id: row.id }, data });
        converted++;
      }
    }
  }

  // Services seeded before `bookable` / `durationMinutes` existed
  const seededServices: Record<string, any> = Object.fromEntries((seed.services ?? []).map((s: any) => [s.slug, s]));
  const services = (await strapi.db.query('api::service.service').findMany()) as any[];
  let servicesFixed = 0;
  for (const row of services) {
    const data: Record<string, unknown> = {};
    const ref = seededServices[row.slug];
    if (row.bookable === null || row.bookable === undefined) data.bookable = ref ? !!ref.bookable : true;
    if (!row.durationMinutes) {
      const m = String(row.duration ?? '').match(/(\d+)\s*min/i);
      data.durationMinutes = ref?.durationMinutes ?? (m ? Number(m[1]) : 60);
    }
    if (Object.keys(data).length) {
      await strapi.db.query('api::service.service').update({ where: { id: row.id }, data });
      servicesFixed++;
    }
  }

  strapi.log.info(`[migrations] naira prices: ${converted} row(s) converted; services updated: ${servicesFixed}`);
}

/** 2026-12: publish the Xhale groups that were seeded as drafts, with their taglines. */
async function publishXhaleGroups(strapi: any) {
  const seed = seedContent();
  let published = 0;
  for (const group of seed.programmes ?? []) {
    if (!group.publish) continue;
    const draft = (await strapi.documents('api::programme.programme').findFirst({
      filters: { slug: group.slug },
      status: 'draft',
    })) as any;
    if (!draft) continue;
    const live = await strapi.documents('api::programme.programme').findFirst({
      filters: { slug: group.slug },
      status: 'published',
    });
    if (live) continue; // already public — leave the owner's version alone
    if (!draft.tagline && group.tagline) {
      await strapi.documents('api::programme.programme').update({
        documentId: draft.documentId,
        data: { tagline: group.tagline },
      });
    }
    await strapi.documents('api::programme.programme').publish({ documentId: draft.documentId });
    published++;
  }
  strapi.log.info(`[migrations] Xhale groups published: ${published}`);
}

const MIGRATIONS: Array<{ id: string; run: (strapi: any) => Promise<void> }> = [
  { id: '2026-12-01-naira-prices-and-bookable-services', run: nairaAndBookableServices },
  { id: '2026-12-01-publish-xhale-groups', run: publishXhaleGroups },
];

export async function runDataMigrations(strapi: any) {
  const done: string[] = ((await strapi.store.get({ ...STORE, key: 'done' })) as string[] | null) ?? [];
  for (const m of MIGRATIONS) {
    if (done.includes(m.id)) continue;
    try {
      await m.run(strapi);
      done.push(m.id);
      await strapi.store.set({ ...STORE, key: 'done', value: done });
    } catch (err) {
      // not recorded as done, so it is retried on the next start
      strapi.log.error(`[migrations] ${m.id} failed: ${(err as Error).message}`);
    }
  }
}
