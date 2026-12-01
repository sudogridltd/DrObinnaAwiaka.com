#!/usr/bin/env node
/**
 * Overlay settings from GitHub secrets onto a .env file fetched from the server.
 *
 *   node deploy/merge-env.js <file> KEY [TARGET=SOURCE ...]
 *
 *   KEY            set KEY from the environment variable KEY
 *   TARGET=SOURCE  set TARGET from the environment variable SOURCE
 *                  (e.g. VITE_PAYSTACK_PUBLIC_KEY=PAYSTACK_PUBLIC_KEY)
 *
 * Only non-empty values are applied, so a setting that is not in GitHub keeps
 * whatever the server has (generated Strapi secrets, the DB password …).
 * Values are quoted when needed and never printed — only key names are logged.
 */
const fs = require('fs');

const [file, ...specs] = process.argv.slice(2);
if (!file) {
  console.error('usage: merge-env.js <file> KEY [TARGET=SOURCE ...]');
  process.exit(1);
}

const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : [];
// Single quotes are read literally by bash, dotenv (Strapi) and the PM2
// ecosystem parser alike; escapes are not, so never use them.
const quote = (v, key) => {
  if (/^[\w@%+=:,./-]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!/["$\\`]/.test(v)) return `"${v}"`;
  console.error(`${key}: value contains both ' and one of " $ \\ \` — cannot be written safely; change it in GitHub`);
  process.exit(1);
};

const applied = [];
for (const spec of specs) {
  const [target, source = target] = spec.split('=');
  const value = process.env[source];
  if (value === undefined || value === '') continue;
  const entry = `${target}=${quote(value.replace(/\r?\n/g, ' ').trim(), target)}`;
  const i = lines.findIndex((l) => new RegExp(`^\\s*${target}\\s*=`).test(l));
  if (i >= 0) lines[i] = entry;
  else lines.push(entry);
  applied.push(target);
}

fs.writeFileSync(file, lines.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
console.log(`${file}: ${applied.length ? `set ${applied.join(', ')}` : 'nothing to change'} (from GitHub)`);
