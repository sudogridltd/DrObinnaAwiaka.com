import { factories } from '@strapi/strapi';

export default factories.createCoreController('api::booking-submission.booking-submission', () => ({
  /**
   * Bookings are made through POST /api/booking/reserve, which checks the slot
   * is open, holds it for payment and sends confirmations. The plain create
   * endpoint would skip all of that, so it is closed.
   */
  async create(ctx) {
    return ctx.badRequest('Please book through the booking page.');
  },
}));
