import type { Core } from '@strapi/strapi';
import runSeed from '../database/seeds/run-seed';
import { setupPermissions } from './utils/permissions';
import { runDataMigrations } from './utils/data-migrations';
import { dashboardStats } from './services/dashboard-stats';
import { bookingOptions, bookingSlots } from './services/admin-booking';
import { patchContentManagerStatusField, patchContentManagerStatusOutput } from './utils/status-field-fix';
import { notifySitemapRegenerate } from './utils/notify-sitemap';
import { notifyWaitlistIfOpen } from './services/programmes';

// Actions that change what's visible on the public site (and therefore the sitemap).
const SITEMAP_TRIGGER_ACTIONS = new Set([
  'create',
  'update',
  'publish',
  'unpublish',
  'delete',
]);

export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    // Bookings, orders, … have their own `status` field; without this the
    // admin rejects every save of them ("Invalid status").
    patchContentManagerStatusField(strapi);

    // Admin pickers for bookings (UI in src/admin/fields). Stored as plain
    // string/datetime columns, so switching a field to them needs no migration.
    strapi.customFields.register([
      { name: 'session-type', type: 'string' },
      { name: 'session-time', type: 'datetime' },
    ] as any);

    (strapi as any).documents.use(async (ctx: any, next: () => Promise<unknown>) => {
      const result = await next();
      // Programme saved/published with registration open → email its waitlist
      if (ctx.uid === 'api::programme.programme' && ['update', 'publish'].includes(ctx.action) && ctx.params?.documentId) {
        notifyWaitlistIfOpen(strapi, ctx.params.documentId).catch((err) =>
          strapi.log.warn('[programme] waitlist email failed: ' + (err as Error).message)
        );
      }
      if (SITEMAP_TRIGGER_ACTIONS.has(ctx.action)) {
        // Fire-and-forget — never block the document operation
        notifySitemapRegenerate(`${ctx.uid} ${ctx.action}`).catch(() => {});
      }
      return result;
    });
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    patchContentManagerStatusOutput(strapi);

    // Admin-only stats for the home screen widgets (src/admin/app.tsx).
    // Registered as an admin route: only signed-in admin users can call it.
    // nginx must proxy /drob-dashboard to Strapi (deploy/nginx/*.tpl).
    strapi.server.routes({
      type: 'admin',
      prefix: '/drob-dashboard',
      routes: [
        {
          method: 'GET',
          path: '/stats',
          handler: async (ctx: any) => {
            ctx.set('Cache-Control', 'no-store');
            ctx.body = await dashboardStats(strapi, { fresh: ctx.query.fresh === '1' });
          },
          config: { policies: ['admin::isAuthenticatedAdmin'] },
        },
        {
          // Options for the booking "Session type" picker
          method: 'GET',
          path: '/booking-options',
          handler: async (ctx: any) => {
            ctx.set('Cache-Control', 'no-store');
            ctx.body = await bookingOptions(strapi);
          },
          config: { policies: ['admin::isAuthenticatedAdmin'] },
        },
        {
          // Open slots for the booking "Session time" picker
          method: 'GET',
          path: '/booking-slots',
          handler: async (ctx: any) => {
            ctx.set('Cache-Control', 'no-store');
            ctx.body = await bookingSlots(strapi, ctx.query);
          },
          config: { policies: ['admin::isAuthenticatedAdmin'] },
        },
      ],
    } as any);

    // 1. Auto-seed on startup when the database is empty
    try {
      await runSeed(strapi);
    } catch (error) {
      console.error('❌ Bootstrap seeding failed:', error);
    }

    // 1b. One-time data fixes for rows seeded before a seed-data change
    try {
      await runDataMigrations(strapi);
    } catch (error) {
      console.error('❌ Data migrations failed:', error);
    }

    // 2. Ensure public role has correct API permissions
    try {
      await setupPermissions(strapi);
    } catch (error) {
      console.error('❌ Permission setup failed:', error);
    }

    // 3. One-time USD → NGN conversion for databases seeded before the seed
    //    data was in naira. Set RUN_PRICE_CONVERSION=true for ONE start, then
    //    remove it. Anything under ₦5,000 is treated as a dollar amount.
    if (process.env.RUN_PRICE_CONVERSION === 'true') {
      try {
        console.log('🔄 Starting USD to NGN price conversion...');
        const EXCHANGE_RATE = 1650;
        const THRESHOLD = 5000;
        let updatedCount = 0;

        for (const uid of ['api::product.product', 'api::service.service'] as const) {
          const rows = (await strapi.db.query(uid).findMany()) as any[];
          for (const row of rows) {
            if (!row.price || row.price >= THRESHOLD) continue;
            const updateData: any = { price: row.price * EXCHANGE_RATE };
            if (row.originalPrice && row.originalPrice < THRESHOLD) updateData.originalPrice = row.originalPrice * EXCHANGE_RATE;
            if (row.depositAmount && row.depositAmount < THRESHOLD) updateData.depositAmount = row.depositAmount * EXCHANGE_RATE;
            if (typeof row.priceLabel === 'string' && row.priceLabel.includes('$')) {
              updateData.priceLabel = row.priceLabel.replace(/\$\s?([\d,.]+)/g, (_: string, n: string) =>
                `₦${(Number(n.replace(/,/g, '')) * EXCHANGE_RATE).toLocaleString('en-NG')}`
              );
            }
            console.log(`Converting ${row.title}: $${row.price} -> ₦${updateData.price}`);
            await strapi.db.query(uid).update({ where: { id: row.id }, data: updateData });
            updatedCount++;
          }
        }
        console.log(`✅ Converted ${updatedCount} products/services to NGN.`);
      } catch (error) {
        console.error('❌ Failed to run price conversion:', error);
      }
    }

    // 4. Release unpaid booking holds: a payment_pending booking whose hold has
    //    expired is marked cancelled (availability already ignores it; this
    //    keeps the admin list tidy). A late payment still gets handled.
    const releaseHolds = async () => {
      try {
        const expired = await strapi.db.query('api::booking-submission.booking-submission').updateMany({
          where: { status: 'payment_pending', holdExpiresAt: { $lt: new Date() } },
          data: { status: 'cancelled', internalNotes: 'Payment not completed — slot released automatically.' },
        });
        if (expired?.count) strapi.log.info(`[booking] released ${expired.count} unpaid hold(s)`);
      } catch (error) {
        strapi.log.warn('[booking] hold release failed: ' + (error as Error).message);
      }
    };
    setInterval(releaseHolds, 10 * 60_000).unref();
  },
};
