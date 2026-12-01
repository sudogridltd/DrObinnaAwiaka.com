const open = (description: string) => ({ auth: false as const, policies: [], description });

export default {
  routes: [
    { method: 'POST', path: '/checkout', handler: 'payment.checkout', config: open('Start a Paystack checkout (products, event ticket, one-time offer)') },
    { method: 'GET', path: '/checkout/order', handler: 'payment.access', config: open('Order details for the buyer (order number + access token)') },
    { method: 'GET', path: '/checkout/download', handler: 'payment.download', config: open('Download a purchased file (order number + access token)') },
    { method: 'GET', path: '/payments/verify', handler: 'payment.verify', config: open('Verify a payment by reference') },
    { method: 'POST', path: '/webhooks/paystack', handler: 'payment.webhook', config: open('Paystack webhook receiver — do not call directly') },
  ],
};
