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

/** 2026-12: library access for orders paid before the library existed. */
async function libraryAccessForPastOrders(strapi: any) {
  const { grantForOrder } = await import('../services/library');
  const orders = (await strapi.documents('api::order.order').findMany({
    filters: { status: 'paid', paymentType: { $in: ['product', 'offer'] } },
    populate: { items: { populate: ['product'] }, offer: { populate: ['product'] }, customer: true },
    limit: 10000,
  })) as any[];
  for (const order of orders) await grantForOrder(strapi, order, order.customer?.documentId);
  strapi.log.info(`[migrations] library access granted for ${orders.length} past order(s)`);
}

/** Upload a file from database/seeds/samples once; reuse it if already in the media library. */
async function sampleMedia(strapi: any, name: string): Promise<number | null> {
  const filepath = path.join(process.cwd(), 'database', 'seeds', 'samples', name);
  if (!fs.existsSync(filepath)) return null;
  const existing = await strapi.db.query('plugin::upload.file').findOne({ where: { name } });
  if (existing) return existing.id;
  const mime: Record<string, string> = { pdf: 'application/pdf', mp3: 'audio/mpeg', mp4: 'video/mp4' };
  const ext = name.split('.').pop() as string;
  const [file] = await strapi.plugin('upload').service('upload').upload({
    data: { fileInfo: { name, alternativeText: name } },
    files: { filepath, originalFilename: name, mimetype: mime[ext] ?? 'application/octet-stream', size: fs.statSync(filepath).size },
  });
  return file?.id ?? null;
}

/**
 * 2026-12: sample content for every shop item (course lessons, ebook PDF,
 * resource audio/worksheets, bundle contents) so the purchase → library flow
 * works end to end. Only products with no content yet are filled; replace the
 * samples with the real material in Strapi.
 */
async function shopSampleContent(strapi: any) {
  let samples: Record<string, any> = {};
  try {
    samples = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'database', 'seeds', 'shop-samples.json'), 'utf8'));
  } catch {
    return;
  }
  let filled = 0;
  for (const [slug, sample] of Object.entries(samples)) {
    const draft = (await strapi.documents('api::product.product').findFirst({
      filters: { slug },
      status: 'draft',
      populate: ['modules', 'assets', 'downloadFile', 'bundleItems'],
    })) as any;
    if (!draft) continue;
    if (draft.modules?.length || draft.assets?.length || draft.downloadFile || draft.bundleItems?.length || draft.accessUrl) continue;

    const data: Record<string, unknown> = {};
    if (sample.libraryNote && !draft.libraryNote) data.libraryNote = sample.libraryNote;
    if (sample.downloadFile) data.downloadFile = await sampleMedia(strapi, sample.downloadFile);
    if (sample.readOnline !== undefined) data.readOnline = sample.readOnline;
    if (sample.modules) {
      data.modules = [];
      for (const m of sample.modules) {
        const lessons = [];
        for (const l of m.lessons) {
          lessons.push({
            title: l.title,
            notes: l.notes,
            durationMinutes: l.durationMinutes,
            isPreview: !!l.isPreview,
            ...(l.video ? { video: await sampleMedia(strapi, l.video) } : {}),
            ...(l.attachment ? { attachment: await sampleMedia(strapi, l.attachment) } : {}),
          });
        }
        (data.modules as any[]).push({ title: m.title, lessons });
      }
    }
    if (sample.assets) {
      data.assets = [];
      for (const a of sample.assets) {
        (data.assets as any[]).push({
          title: a.title,
          kind: a.kind,
          description: a.description,
          durationMinutes: a.durationMinutes,
          ...(a.file ? { file: await sampleMedia(strapi, a.file) } : {}),
          ...(a.url ? { url: a.url } : {}),
        });
      }
    }
    if (sample.bundleItems) {
      const items = (await strapi.documents('api::product.product').findMany({
        filters: { slug: { $in: sample.bundleItems } },
        status: 'draft',
        fields: ['documentId'],
      })) as any[];
      data.bundleItems = items.map((i) => ({ documentId: i.documentId }));
    }
    await strapi.documents('api::product.product').update({ documentId: draft.documentId, data });
    await strapi.documents('api::product.product').publish({ documentId: draft.documentId });
    filled++;
  }
  strapi.log.info(`[migrations] shop sample content added to ${filled} product(s)`);
}

/** 2026-12: offers get an explicit "delivers" (session | product) from what they link to. */
async function offerDelivers(strapi: any) {
  const offers = (await strapi.db.query('api::offer.offer').findMany({ populate: ['service', 'product'] })) as any[];
  for (const o of offers) {
    if (o.delivers) continue;
    const delivers = o.product && !o.service ? 'product' : 'session';
    await strapi.db.query('api::offer.offer').update({ where: { id: o.id }, data: { delivers } });
  }
  strapi.log.info(`[migrations] offers: delivers set on ${offers.length} row(s)`);
}


/**
 * Booking admin form: readable labels, and the fields in booking order —
 * who, session type + service, the slot picker, then notes. Only touches
 * the booking-submission form layout.
 */
async function bookingFormLayout(strapi: any) {
  const uid = 'api::booking-submission.booking-submission';
  const cts = strapi.plugin('content-manager').service('content-types');
  const ct = strapi.getModel(uid);
  const config = await cts.findConfiguration(ct);
  const labels: Record<string, [string, string?]> = {
    name: ['Name'],
    email: ['Email'],
    phone: ['Phone'],
    status: ['Status'],
    sessionType: ['Session type', 'Pick a service to link it and use its length and price, or type a new session type'],
    service: ['Service', 'Set automatically from the session type'],
    startAt: ['Session time'],
    endAt: ['Ends at', 'Set automatically from the session time'],
    amount: ['Amount (₦)', "Defaults to the service's price"],
    preferredDate: ['Preferred date', 'Only on older requests that have no session time'],
    preferredTime: ['Preferred time'],
    goals: ['Goals'],
    notes: ['Client notes'],
    internalNotes: ['Internal notes'],
  };
  const metadatas = { ...config.metadatas };
  for (const [field, [label, description]] of Object.entries(labels)) {
    if (!metadatas[field]) continue;
    metadatas[field] = {
      ...metadatas[field],
      edit: { ...metadatas[field].edit, label, ...(description ? { description } : {}) },
      list: { ...metadatas[field].list, label },
    };
  }
  const rows: Array<Array<[string, number]>> = [
    [['name', 6], ['email', 6]],
    [['phone', 6], ['status', 6]],
    [['sessionType', 6], ['service', 6]],
    [['startAt', 12]],
    [['endAt', 6], ['amount', 6]],
    [['preferredDate', 6], ['preferredTime', 6]],
    [['goals', 6], ['notes', 6]],
    [['internalNotes', 12]],
  ];
  const placed = new Set(rows.flat().map(([f]) => f));
  // keep any other field the form already shows, after ours
  const rest = (config.layouts?.edit ?? []).flat().filter((f: any) => f?.name && !placed.has(f.name));
  const edit = [
    ...rows.map((r) => r.filter(([f]) => ct.attributes[f]).map(([name, size]) => ({ name, size }))),
    ...rest.map((f: any) => [{ name: f.name, size: f.size ?? 6 }]),
  ].filter((r) => r.length);
  await cts.updateConfiguration(ct, {
    ...config,
    metadatas,
    layouts: { ...config.layouts, edit, list: ['id', 'name', 'sessionType', 'startAt', 'status'] },
  });
}

const MIGRATIONS: Array<{ id: string; run: (strapi: any) => Promise<void> }> = [
  { id: '2026-12-01-naira-prices-and-bookable-services', run: nairaAndBookableServices },
  { id: '2026-12-01-publish-xhale-groups', run: publishXhaleGroups },
  { id: '2026-12-01-shop-sample-content', run: shopSampleContent },
  { id: '2026-12-01-library-access-for-past-orders', run: libraryAccessForPastOrders },
  { id: '2026-12-02-offer-delivers', run: offerDelivers },
  { id: '2026-12-02-booking-form-layout', run: bookingFormLayout },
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
