#!/usr/bin/env bash
#
# Dr Obinna Awiaka — one-time (and re-runnable) server setup on HestiaCP + PM2.
#
# Run as root on the server (the "Setup Production Server" workflow does this):
#
#   bash deploy/setup-server.sh [APP_USER] [WEB_PORT] [API_PORT]
#
# What it does (every step is skipped when already done):
#   1. checks node / npm / pm2 are on /usr/local/bin (shared with the other apps)
#   2. picks free ports (web near 4100, Strapi near 1337) unless given
#   3. creates the app directory  /home/<user>/web/<domain>/nodeapp/{web,api}
#   4. creates the MySQL database <user>_strapi through HestiaCP
#   5. writes nodeapp/.env (ports), api/.env (Strapi secrets + DB), web/.env
#   6. installs the nginx templates and points the domain at them
#   7. adds the api.<domain> alias + Let's Encrypt once its DNS points here
#   8. sets up the user's own PM2 daemon (systemd unit pm2-<user>)
#   9. authorises the GitHub deploy key for root
#
set -euo pipefail

APP_USER="${1:-obweb}"
INPUT_WEB_PORT="${2:-}"
INPUT_API_PORT="${3:-}"
DOMAIN="drobinnaawiaka.com"
API_DOMAIN="api.${DOMAIN}"
APP_DIR="/home/${APP_USER}/web/${DOMAIN}/nodeapp"
DB_SUFFIX="strapi"                 # HestiaCP prefixes it: <user>_strapi
DB_NAME="${APP_USER}_${DB_SUFFIX}"
HESTIA_BIN="/usr/local/hestia/bin"
TPL_NAME="drobinnaawiaka"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "============================================="
echo " Dr Obinna Awiaka — Server Setup"
echo " App user      : ${APP_USER}"
echo " Domain        : ${DOMAIN} (+ ${API_DOMAIN})"
echo " App directory : ${APP_DIR}"
echo "============================================="

id "${APP_USER}" >/dev/null 2>&1 || { echo "ERROR: user ${APP_USER} does not exist (create it in HestiaCP)"; exit 1; }
"$HESTIA_BIN/v-list-web-domain" "${APP_USER}" "${DOMAIN}" >/dev/null 2>&1 \
  || { echo "ERROR: web domain ${DOMAIN} not found for ${APP_USER} in HestiaCP"; exit 1; }

# ── 1. Node tooling (installed once for the whole server, see ultimateerm setup) ──
for BIN in node npm pm2; do
  [ -x "/usr/local/bin/$BIN" ] || { echo "ERROR: /usr/local/bin/$BIN missing"; exit 1; }
done
echo "==> node $(/usr/local/bin/node -v) | npm $(/usr/local/bin/npm -v) | pm2 $(/usr/local/bin/pm2 -v 2>/dev/null)"

port_in_use() { ss -tln 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"; }
read_env() { [ -f "$1" ] && grep -E "^$2=" "$1" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'"'" || true; }

# ── 2. Ports (keep the ones already chosen) ──
WEB_PORT="${INPUT_WEB_PORT:-$(read_env "${APP_DIR}/.env" WEB_PORT)}"
API_PORT="${INPUT_API_PORT:-$(read_env "${APP_DIR}/.env" API_PORT)}"
if [ -z "$WEB_PORT" ]; then
  WEB_PORT=4100
  while port_in_use "$WEB_PORT"; do WEB_PORT=$((WEB_PORT + 1)); [ $WEB_PORT -gt 4200 ] && { echo "ERROR: no free port near 4100"; exit 1; }; done
fi
if [ -z "$API_PORT" ]; then
  API_PORT=1337
  while port_in_use "$API_PORT"; do API_PORT=$((API_PORT + 1)); [ $API_PORT -gt 1437 ] && { echo "ERROR: no free port near 1337"; exit 1; }; done
fi
echo "==> Ports: WEB_PORT=${WEB_PORT}  API_PORT=${API_PORT}"

# ── 3. Directories ──
mkdir -p "${APP_DIR}/web" "${APP_DIR}/api/public/uploads"

cat > "${APP_DIR}/.env" <<EOF
# Ports for the PM2 apps and the nginx template (managed by deploy/setup-server.sh)
WEB_PORT=${WEB_PORT}
API_PORT=${API_PORT}
EOF

# ── 4 + 5. Database and Strapi .env ──
rand() { openssl rand -base64 "${1:-16}" | tr -d '\n'; }
if [ ! -f "${APP_DIR}/api/.env" ]; then
  DB_PASS="$(openssl rand -hex 20)"
  if "$HESTIA_BIN/v-list-database" "${APP_USER}" "${DB_NAME}" >/dev/null 2>&1; then
    echo "==> Database ${DB_NAME} exists — resetting its password for the new .env"
    "$HESTIA_BIN/v-change-database-password" "${APP_USER}" "${DB_NAME}" "${DB_PASS}"
  else
    echo "==> Creating MySQL database ${DB_NAME}..."
    "$HESTIA_BIN/v-add-database" "${APP_USER}" "${DB_SUFFIX}" "${DB_SUFFIX}" "${DB_PASS}" mysql
  fi

  echo "==> Writing ${APP_DIR}/api/.env (new secrets)"
  cat > "${APP_DIR}/api/.env" <<EOF
# ──── Server ────
HOST=127.0.0.1
PORT=${API_PORT}
NODE_ENV=production
PUBLIC_URL=https://${API_DOMAIN}
IS_PROXIED=true

# ──── Strapi secrets (generated on the server, never stored in GitHub) ────
APP_KEYS=$(rand),$(rand),$(rand),$(rand)
API_TOKEN_SALT=$(rand)
ADMIN_JWT_SECRET=$(rand)
TRANSFER_TOKEN_SALT=$(rand)
ENCRYPTION_KEY=$(rand)
JWT_SECRET=$(rand)

# ──── Database (HestiaCP MySQL) ────
DATABASE_CLIENT=mysql
DATABASE_HOST=127.0.0.1
DATABASE_PORT=3306
DATABASE_NAME=${DB_NAME}
DATABASE_USERNAME=${DB_NAME}
DATABASE_PASSWORD=${DB_PASS}
DATABASE_SSL=false

# ──── hCaptcha (TEST secret — replace with the real one; pairs with web VITE_HCAPTCHA_SITE_KEY) ────
HCAPTCHA_SECRET_KEY=0x0000000000000000000000000000000000000000

# ──── Paystack ────
PAYSTACK_SECRET_KEY=
PAYSTACK_CURRENCY=NGN

# ──── Email (SMTP) ────
SMTP_HOST=
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=
SMTP_PASS=
SMTP_FROM_EMAIL=noreply@${DOMAIN}
SMTP_FROM_NAME="Dr Obinna Awiaka"
SMTP_REPLY_TO=contact@${DOMAIN}

# ──── SMS (Termii) ────
TERMII_API_KEY=
TERMII_SENDER_ID=DrObinna
TERMII_BASE_URL=https://v3.api.termii.com

# ──── Links ────
FRONTEND_URL=https://${DOMAIN}
STRAPI_API_TOKEN=
EOF
else
  echo "==> api/.env exists — updating PORT only"
  sed -i "s/^PORT=.*/PORT=${API_PORT}/" "${APP_DIR}/api/.env"
fi

if [ ! -f "${APP_DIR}/web/.env" ]; then
  echo "==> Writing ${APP_DIR}/web/.env"
  cat > "${APP_DIR}/web/.env" <<EOF
# Read at build time (VITE_* are baked into the bundle) and at runtime by server.js.
VITE_STRAPI_URL=https://${API_DOMAIN}
# Create in Strapi admin → Settings → API Tokens, then paste here and redeploy.
VITE_STRAPI_API_TOKEN=
# hCaptcha TEST site key — replace with the real one (pairs with api HCAPTCHA_SECRET_KEY)
VITE_HCAPTCHA_SITE_KEY=10000000-ffff-ffff-ffff-000000000001
VITE_PAYSTACK_PUBLIC_KEY=
EOF
fi

chmod 600 "${APP_DIR}/.env" "${APP_DIR}/api/.env" "${APP_DIR}/web/.env"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

# ── 6. nginx templates ──
TPLS_DST="/usr/local/hestia/data/templates/web/nginx/php-fpm"
mkdir -p "$TPLS_DST"
for tpl in ${TPL_NAME}.tpl ${TPL_NAME}.stpl; do
  sed -e "s/127\.0\.0\.1:4100/127.0.0.1:${WEB_PORT}/g" \
      -e "s/127\.0\.0\.1:1337/127.0.0.1:${API_PORT}/g" \
      "${SCRIPT_DIR}/nginx/${tpl}" > "${TPLS_DST}/${tpl}"
  chmod 644 "${TPLS_DST}/${tpl}"
done
echo "==> Pointing ${DOMAIN} at the ${TPL_NAME} template"
"$HESTIA_BIN/v-change-web-domain-tpl" "${APP_USER}" "${DOMAIN}" "${TPL_NAME}" no

# ── 7. api.<domain>: DNS record, alias + SSL ──
SERVER_IP="$("$HESTIA_BIN/v-list-web-domains" "${APP_USER}" plain | awk -F'\t' -v d="${DOMAIN}" '$1==d {print $2}')"
[ -n "$SERVER_IP" ] || { echo "ERROR: could not read the IP of ${DOMAIN}"; exit 1; }
# The zone is hosted on this HestiaCP server (same user) — add the record if missing.
if "$HESTIA_BIN/v-list-dns-domain" "${APP_USER}" "${DOMAIN}" >/dev/null 2>&1; then
  if ! "$HESTIA_BIN/v-list-dns-records" "${APP_USER}" "${DOMAIN}" plain | awk -F'\t' '$2=="api" && $3=="A"' | grep -q .; then
    echo "==> Adding DNS record api A ${SERVER_IP}"
    "$HESTIA_BIN/v-add-dns-record" "${APP_USER}" "${DOMAIN}" api A "${SERVER_IP}"
  fi
  # ask the local nameserver first: public resolvers may still cache the old NXDOMAIN
  API_IP="$(dig +short "${API_DOMAIN}" A @127.0.0.1 | tail -1)"
else
  API_IP="$(dig +short "${API_DOMAIN}" A | tail -1)"
fi
if [ -n "$API_IP" ] && [ "$API_IP" = "$SERVER_IP" ]; then
  if ! "$HESTIA_BIN/v-list-web-domain" "${APP_USER}" "${DOMAIN}" | grep -qw "${API_DOMAIN}"; then
    echo "==> Adding alias ${API_DOMAIN}"
    "$HESTIA_BIN/v-add-web-domain-alias" "${APP_USER}" "${DOMAIN}" "${API_DOMAIN}" no
  fi
  # nginx must serve the new alias before Let's Encrypt calls it
  "$HESTIA_BIN/v-rebuild-web-domain" "${APP_USER}" "${DOMAIN}" no
  nginx -t >/dev/null 2>&1 && systemctl reload nginx
  echo "==> Issuing Let's Encrypt for ${DOMAIN}, www and api..."
  "$HESTIA_BIN/v-add-letsencrypt-domain" "${APP_USER}" "${DOMAIN}" "www.${DOMAIN},${API_DOMAIN}" \
    || echo "    WARN: Let's Encrypt failed — re-run this script once ${API_DOMAIN} resolves"
  API_READY=yes
else
  echo "    WARN: ${API_DOMAIN} resolves to '${API_IP:-nothing}', not ${SERVER_IP}."
  echo "          Add an A record ${API_DOMAIN} → ${SERVER_IP}, then re-run this setup."
  API_READY=no
fi

"$HESTIA_BIN/v-rebuild-web-domain" "${APP_USER}" "${DOMAIN}" no
nginx -t && systemctl reload nginx

# ── 8. The user's own PM2 daemon ──
APP_USER_HOME="$(getent passwd "${APP_USER}" | cut -d: -f6)"
mkdir -p "${APP_USER_HOME}/.pm2/"{logs,pids,modules}
chown -R "${APP_USER}:${APP_USER}" "${APP_USER_HOME}/.pm2"
if ! systemctl is-enabled "pm2-${APP_USER}" >/dev/null 2>&1; then
  echo "==> Installing systemd unit pm2-${APP_USER}"
  env PATH="$PATH:/usr/local/bin" /usr/local/bin/pm2 startup systemd -u "${APP_USER}" --hp "${APP_USER_HOME}" >/dev/null
fi
su - "${APP_USER}" -s /bin/bash -c "/usr/local/bin/pm2 save --force" >/dev/null 2>&1 || true

# ── 9. Deploy key (GitHub Actions logs in as root, like the ODORBN website) ──
if [ -f "${SCRIPT_DIR}/keys/deploy_key.pub" ]; then
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  touch /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys
  grep -qF "$(cat "${SCRIPT_DIR}/keys/deploy_key.pub")" /root/.ssh/authorized_keys \
    || cat "${SCRIPT_DIR}/keys/deploy_key.pub" >> /root/.ssh/authorized_keys
fi

echo ""
echo "============================================="
echo " Setup complete"
echo "   WEB_PORT=${WEB_PORT}  API_PORT=${API_PORT}"
echo "   App dir : ${APP_DIR}"
echo "   API DNS : ${API_READY}"
echo ""
echo " Next:"
echo "   1. Fill SMTP / Paystack / hCaptcha / Termii in ${APP_DIR}/api/.env and web/.env"
echo "   2. Push to the 'production' branch to deploy"
echo "   3. Open https://${API_DOMAIN}/admin and create the first admin user"
echo "============================================="
