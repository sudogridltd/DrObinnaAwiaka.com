/**
 * PM2 Ecosystem Configuration — Dr Obinna Awiaka
 *
 * Runs under the `obweb` user's own PM2 daemon (systemd unit pm2-obweb),
 * from the app directory on the server:
 *
 *   nodeapp/
 *     .env                 WEB_PORT / API_PORT (written by deploy/setup-server.sh)
 *     ecosystem.config.cjs
 *     web/                 Vike SSR frontend   (web/.env  → VITE_* runtime values)
 *     api/                 Strapi v5 backend   (api/.env  → Strapi secrets, MySQL)
 *
 * Usage (as obweb):
 *   pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save
 */
const fs = require('fs');
const path = require('path');

// Read a .env file without requiring dotenv as a dependency
function readEnv(file) {
  const vars = {};
  if (!fs.existsSync(file)) return vars;
  fs.readFileSync(file, 'utf-8')
    .split('\n')
    .forEach((line) => {
      const match = line.match(/^\s*([^#=]+?)\s*=\s*(.*?)\s*$/);
      if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, '');
    });
  return vars;
}

const rootEnv = readEnv(path.join(__dirname, '.env'));
const webEnv = readEnv(path.join(__dirname, 'web', '.env'));
const apiEnv = readEnv(path.join(__dirname, 'api', '.env'));

const WEB_PORT = parseInt(rootEnv.WEB_PORT || process.env.WEB_PORT || '4100', 10);
const API_PORT = parseInt(rootEnv.API_PORT || process.env.API_PORT || '1337', 10);

module.exports = {
  apps: [
    {
      name: 'drobinnaawiaka-web',
      // esbuild bundle of website/server.ts (express + vike renderPage)
      script: './server.js',
      cwd: path.join(__dirname, 'web'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '400M',
      env: {
        ...webEnv,
        NODE_ENV: 'production',
        PORT: WEB_PORT,
        // server-side rendering fetches Strapi directly, not through nginx
        STRAPI_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`,
      },
    },
    {
      name: 'drobinnaawiaka-api',
      // Strapi's own CLI (`strapi start`) runs the compiled app in dist/.
      // Not start.js: that is the cPanel/LiteSpeed entry, which imports Strapi's
      // ESM build and fails on Node 22 here (ERR_UNSUPPORTED_DIR_IMPORT).
      script: './node_modules/@strapi/strapi/bin/strapi.js',
      args: 'start',
      cwd: path.join(__dirname, 'api'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '768M',
      env: {
        ...apiEnv,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: API_PORT,
      },
    },
  ],
};
