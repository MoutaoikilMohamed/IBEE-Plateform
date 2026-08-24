#!/bin/sh
set -eu

cat > /usr/share/nginx/html/runtime-config.js <<EOF
window.__IBEE_CONFIG__ = {
  API_URL: "${API_URL:-}"
};
EOF
