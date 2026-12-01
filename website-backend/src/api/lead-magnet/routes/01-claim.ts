const open = (description: string) => ({ auth: false as const, policies: [], description });

export default {
  routes: [
    { method: 'POST', path: '/free-resources/claim', handler: 'lead-magnet.claim', config: open('Opt in for a free resource') },
    { method: 'GET', path: '/free-resources/download', handler: 'lead-magnet.download', config: open('Download a free resource (signed link)') },
  ],
};
