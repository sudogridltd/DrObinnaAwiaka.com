import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  // Production sits behind nginx (HestiaCP) on https://api.drobinnaawiaka.com:
  // PUBLIC_URL gives Strapi its public address, IS_PROXIED makes it trust
  // X-Forwarded-Proto so the admin's secure session cookie can be set.
  url: env('PUBLIC_URL', ''),
  proxy: env.bool('IS_PROXIED', false),
  app: {
    keys: env.array('APP_KEYS'),
  },
});

export default config;
