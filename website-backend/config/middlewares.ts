import type { Core } from '@strapi/strapi';

const config: Core.Config.Middlewares = [
  'strapi::logger',
  'strapi::errors',
  {
    name: 'strapi::security',
    config: {
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'connect-src': ["'self'", 'https:'],
          'img-src': ["'self'", 'data:', 'blob:', 'market-assets.strapi.io', 'res.cloudinary.com'],
          'media-src': ["'self'", 'data:', 'blob:', 'market-assets.strapi.io', 'res.cloudinary.com'],
          upgradeInsecureRequests: null,
        },
      },
    },
  },
  {
    name: 'strapi::cors',
    config: {
      enabled: true,
      // explicit list: browsers ignore '*' when credentials are allowed
      headers: ['Content-Type', 'Authorization', 'Accept', 'Origin', 'Range'],
      // the library sign-in cookie is sent with fetch(..., { credentials: 'include' })
      credentials: true,
      origin: [
        'http://localhost:5173', // Vite dev server
        'http://localhost:4173', // Vite preview
        'http://localhost:3000',
        'http://127.0.0.1:5173',
        'https://drobinnaawiaka.com',
        'https://www.drobinnaawiaka.com',
        // extra origins (staging, local tests): CORS_ORIGINS=https://a.example,http://127.0.0.1:4199
        ...(process.env.CORS_ORIGINS || '')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ],
    },
  },
  'strapi::poweredBy',
  'strapi::query',
  {
    // includeUnparsed: the Paystack webhook signature is checked against the raw body
    name: 'strapi::body',
    config: { includeUnparsed: true },
  },
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];

export default config;
