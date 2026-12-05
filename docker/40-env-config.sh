#!/bin/sh
set -eu

SITE_KEY=$(printf '%s' "${RECAPTCHA_SITE_KEY:-}" | tr -d '\r\n' | sed 's/\\/\\\\/g; s/"/\\"/g')

cat > /usr/share/nginx/html/env-config.js <<EOF
window.__BIBLIOTK_ENV__ = {
  recaptchaSiteKey: "${SITE_KEY}",
};
EOF
