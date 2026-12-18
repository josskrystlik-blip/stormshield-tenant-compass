#!/bin/sh
# Generates deploy/compose/.env with fresh secrets and matching JWT keys.
# Usage: ./generate-env.sh [public_url]   (default http://localhost:8080)
set -eu
cd "$(dirname "$0")"
[ -e .env ] && { echo ".env already exists; remove it first to regenerate." >&2; exit 1; }
PUBLIC_URL="${1:-http://localhost:8080}"
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # $1 role
  h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64)
  p=$(printf '{"role":"%s","iss":"sep-console","iat":%s,"exp":%s}' "$1" "$(date +%s)" "$(( $(date +%s) + 315360000 ))" | b64)
  s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64)
  printf '%s.%s.%s' "$h" "$p" "$s"
}
JWT_SECRET=$(openssl rand -hex 32)
umask 077
cat > .env <<ENV
PUBLIC_URL=$PUBLIC_URL
HTTP_PORT=8080
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$JWT_SECRET
ANON_KEY=$(jwt anon)
SERVICE_ROLE_KEY=$(jwt service_role)
# Local default: accounts are confirmed without e-mail. Set to false and fill SMTP_* for production.
MAILER_AUTOCONFIRM=true
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_ADMIN_EMAIL=
# Optional, live SEP mode only.
SEP_API_URL=
SEP_API_KEY_NAME=
SEP_API_KEY_VALUE=
ENV
echo "Wrote $(pwd)/.env (PUBLIC_URL=$PUBLIC_URL)"
