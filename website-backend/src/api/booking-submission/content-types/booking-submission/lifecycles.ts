/**
 * Booking status emails when the site owner changes a booking in the admin.
 *
 * Confirmations made by the site itself (free booking, payment received) are
 * sent by the booking flow, so here we only react to manual changes:
 *   pending   → confirmed     "your session is confirmed"
 *   any       → cancelled     "your session was cancelled"
 *   any       → rescheduled   "your session was moved" (with the new time)
 *   any       → completed     "thank you"
 * Emails go to the client only — never to the newsletter list.
 */
import { loadBookingSettings } from '../../../../services/availability';
import { bookingSummary, sendBookingConfirmed } from '../../../../services/commerce';
import { firstName, sendMail } from '../../../../services/mailer';
import { fillBookingFromAdmin } from '../../../../services/admin-booking';

const UID = 'api::booking-submission.booking-submission';

export default {
  async beforeCreate(event: any) {
    await fillBookingFromAdmin(strapi, event.params?.data);
  },

  async beforeUpdate(event: any) {
    const id = event.params?.where?.id;
    if (!id) return;
    const previous = await strapi.db.query(UID).findOne({ where: { id }, select: ['status', 'startAt', 'endAt'] });
    await fillBookingFromAdmin(strapi, event.params?.data, { startAt: previous?.startAt ?? null, endAt: previous?.endAt ?? null });
    if (!event.params?.data?.status) return;
    event.state = { ...(event.state || {}), previousStatus: previous?.status, previousStart: previous?.startAt };
  },

  async afterUpdate(event: any) {
    const { result, state } = event;
    const before = state?.previousStatus;
    const now = result?.status;
    if (!result?.email || !before || before === now) return;

    try {
      const booking = await strapi.db.query(UID).findOne({ where: { id: result.id }, populate: ['service'] });
      if (!booking) return;
      const tz = (await loadBookingSettings(strapi)).timezone;
      const hello = `Hi ${firstName(booking.name)},`;
      const details = booking.startAt ? bookingSummary(booking, tz) : [['Session', booking.sessionType] as [string, string]];

      if (now === 'confirmed' && before === 'pending') {
        await sendBookingConfirmed(strapi, booking);
      } else if (now === 'cancelled' && before !== 'payment_pending') {
        await sendMail(booking.email, 'Your session has been cancelled', hello, [
          { paragraphs: ['Your session below has been cancelled. If you did not expect this, just reply to this email.'], details },
        ]);
      } else if (now === 'rescheduled') {
        await sendMail(booking.email, 'Your session has been moved', hello, [
          { paragraphs: ['Your session has a new time:'], details },
        ]);
      } else if (now === 'completed') {
        await sendMail(booking.email, 'Thank you for your session', hello, [
          { paragraphs: ['Thank you for your session today. Reply to this email any time if you have questions or want to book your next one.'] },
        ]);
      }
    } catch (error) {
      strapi.log.error('[booking] status email failed: ' + (error as Error).message);
    }
  },
};
