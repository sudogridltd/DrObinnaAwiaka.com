const open = (description: string) => ({ auth: false as const, policies: [], description });

export default {
  routes: [
    { method: 'GET', path: '/booking/availability', handler: 'booking-flow.availability', config: open('Open slots for a service') },
    { method: 'POST', path: '/booking/reserve', handler: 'booking-flow.reserve', config: open('Book an open slot (free, paid, or with a session credit)') },
    { method: 'GET', path: '/booking/credit', handler: 'booking-flow.credit', config: open('Look up a prepaid session credit') },
  ],
};
