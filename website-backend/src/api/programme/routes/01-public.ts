const open = (description: string) => ({ auth: false as const, policies: [], description });

export default {
  routes: [
    { method: 'GET', path: '/programmes/:slug/status', handler: 'programme.status', config: open('Registration state, current batch and questions') },
    { method: 'POST', path: '/programmes/:slug/register', handler: 'programme.register', config: open('Register for the current batch (starts payment)') },
    { method: 'POST', path: '/programmes/:slug/waitlist', handler: 'programme.waitlist', config: open('Join the waitlist for the next batch') },
    { method: 'GET', path: '/programmes/:slug/share', handler: 'programme.share', config: open('Share links and text for the programme card') },
    { method: 'GET', path: '/programmes/:slug/card.png', handler: 'programme.cardPng', config: open('Share card image (PNG)') },
    { method: 'GET', path: '/programmes/:slug/card.svg', handler: 'programme.cardSvg', config: open('Share card image (SVG)') },
  ],
};
