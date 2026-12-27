#!/bin/bash
# Tests and installs the bot on the server. Run from Git Bash on your PC: bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=${1:-plexi}
npm run --silent typecheck & types=$!
npm test --silent
wait $types
# Only these files go. The token in src/.env stays on the PC.
tar -czf - --exclude='.env*' src package.json package-lock.json deploy assets | ssh "$HOST" 'set -e; d=$(mktemp -d); trap "rm -rf $d" EXIT; tar -xzf - -C "$d" --no-same-owner; bash "$d/deploy/install.sh"'
