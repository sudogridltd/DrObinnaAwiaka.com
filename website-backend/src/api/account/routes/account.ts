const open = (description: string) => ({ auth: false as const, policies: [], description });

export default {
  routes: [
    { method: 'POST', path: '/account/code', handler: 'account.requestCode', config: open('Email a sign-in code') },
    { method: 'POST', path: '/account/verify', handler: 'account.verify', config: open('Check the code and sign in (sets the session cookie)') },
    { method: 'POST', path: '/account/logout', handler: 'account.logout', config: open('Sign out') },
    { method: 'GET', path: '/account/me', handler: 'account.me', config: open('Who is signed in') },
    { method: 'GET', path: '/account/library', handler: 'account.library', config: open('Everything the signed-in customer owns') },
    { method: 'GET', path: '/account/owned', handler: 'account.owned', config: open('Slugs of products the signed-in customer owns (for the shop)') },
    { method: 'GET', path: '/account/items/:slug', handler: 'account.item', config: open('One owned item with its content') },
    { method: 'GET', path: '/account/file', handler: 'account.file', config: open('Stream a file from an owned item') },
    { method: 'POST', path: '/account/progress', handler: 'account.progress', config: open('Mark a lesson done / not done') },
    { method: 'GET', path: '/catalog/:slug', handler: 'account.outline', config: open("Public 'what's included' for a shop item") },
  ],
};
