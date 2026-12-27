#!/bin/bash
# Installs or updates the bot. Run on the server from the unpacked release folder. Touches nothing outside its own files.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
APP=/opt/hypnospace
NODE_VERSION=$(cat "$HERE/deploy/node-version")
id hypnospace >/dev/null 2>&1 || useradd --system --home-dir /var/lib/hypnospace --shell /usr/sbin/nologin hypnospace
install -d -m 755 $APP
install -d -m 700 -o hypnospace -g hypnospace /var/lib/hypnospace
install -d -m 750 -o root -g hypnospace /etc/hypnospace

if [ "$($APP/node/bin/node -v 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  tmp=$(mktemp -d); f="node-$NODE_VERSION-linux-x64.tar.xz"
  curl -fsS -o "$tmp/$f" "https://nodejs.org/dist/$NODE_VERSION/$f"
  curl -fsS -o "$tmp/sums" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
  (cd "$tmp" && grep " $f\$" sums | sha256sum -c -)
  rm -rf $APP/node.new; mkdir $APP/node.new
  tar -xJf "$tmp/$f" -C $APP/node.new --strip-components=1 --no-same-owner
  rm -rf $APP/node; mv $APP/node.new $APP/node; rm -rf "$tmp"
fi
install -m 640 -o root -g hypnospace "$HERE/deploy/config.json" /etc/hypnospace/config.json

rm -rf $APP/app.new; mkdir $APP/app.new
cp -r "$HERE/src" "$HERE/assets" "$HERE/package.json" "$HERE/package-lock.json" $APP/app.new/
(cd $APP/app.new && PATH="$APP/node/bin:$PATH" npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
chmod -R a+rX $APP/app.new
rm -rf $APP/app.old; [ -d $APP/app ] && mv $APP/app $APP/app.old
mv $APP/app.new $APP/app
install -d $APP/deploy
install -m 644 "$HERE"/deploy/nginx-http.conf "$HERE"/deploy/nginx-https.conf "$HERE"/deploy/https.sh $APP/deploy/
install -m 755 "$HERE/deploy/hypnospace" /usr/local/bin/hypnospace
install -m 644 "$HERE/deploy/hypnospace.service" /etc/systemd/system/hypnospace.service
systemctl daemon-reload
systemctl enable --quiet hypnospace
systemctl restart hypnospace
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 1
  if [ "$(curl -fsS http://127.0.0.1:3040/ 2>/dev/null)" = "Community Channels!" ]; then echo "The bot is installed and running."; exit 0; fi
done
echo "It did not start. Going back to the last version."
journalctl -u hypnospace --no-pager -n 30
if [ -d $APP/app.old ]; then rm -rf $APP/app; mv $APP/app.old $APP/app; systemctl restart hypnospace; fi
exit 1
