#!/bin/bash
# Turns on HTTPS once the DNS record exists. Adds its own nginx files and never edits another site's.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); IP=$(curl -4fsS https://api.ipify.org || hostname -I | awk '{print $1}')
for h in community.plexi.dev; do
  # Asks a public resolver, because the server's own can remember an old "doesn't exist" answer for an hour.
  got=$(curl -fsS -m 10 -H 'accept: application/dns-json' "https://1.1.1.1/dns-query?name=$h&type=A" | grep -oE '"data":"[0-9.]+"' | head -1 | cut -d'"' -f4 || true)
  [ "$got" = "$IP" ] || { echo "$h points to '${got:-nothing}', not $IP. Add a DNS-only A record, then try again."; exit 1; }
done
enable() { # file, name
  install -m 644 "$HERE/$1" "/etc/nginx/sites-available/$2"; ln -sfn "/etc/nginx/sites-available/$2" "/etc/nginx/sites-enabled/$2"
  if ! nginx -t 2>/tmp/hypnospace-nginx; then cat /tmp/hypnospace-nginx; rm -f "/etc/nginx/sites-enabled/$2"; echo "nginx refused the config, so it was not turned on."; exit 1; fi
  systemctl reload nginx
}
install -d -m 755 /var/www/hypnospace-acme
enable nginx-http.conf hypnospace-http
certbot certonly --webroot -w /var/www/hypnospace-acme --cert-name community.plexi.dev -d community.plexi.dev --non-interactive --keep-until-expiring --deploy-hook 'systemctl reload nginx'
enable nginx-https.conf hypnospace-https
echo "HTTPS is on."
