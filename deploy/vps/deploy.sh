#!/usr/bin/env bash
# Keeps the shop on the VPS up to date. Run by thriftedbd-deploy.timer.
#   deploy.sh             install the build named in the "live" release, if it's new
#   deploy.sh --rollback  go back to the previous build and stay there until the next push
# A new build is started next to the live one and tested first. If it fails there, the
# live shop is never touched; if it fails after the switch, the old build comes back.
set -euo pipefail

SRC="${DEPLOY_SRC:-https://github.com/safayetdib/thriftedbd/releases/download/live}"
ROOT=/srv/shop
REL="$ROOT/releases"
NODE=/opt/node/bin/node
ENV_FILE=/etc/thriftedbd/env
CHECK=thriftedbd-check

exec 9>"$ROOT/deploy.lock"
flock -n 9 || exit 0
say() { echo "deploy: $*"; }

healthy() { # port, seconds to wait, build folder
  local base="http://localhost:$1" ok=0 css p
  for _ in $(seq "$2"); do
    curl -fs -m 10 "$base/api/health" | grep -q '"db":"connected"' && { ok=1; break; }
    sleep 1
  done
  [ "$ok" = 1 ] || { say "port $1: no healthy answer"; return 1; }
  css=$(cd "$3/.next/static" && find . -name '*.css' | head -1)
  for p in / /products /admin/login /sitemap.xml "/_next/static/${css#./}"; do
    curl -fs -m 20 -o /dev/null "$base$p" || { say "port $1: $p failed"; return 1; }
  done
}

switch_to() {
  ln -sfn "$REL/$1" "$ROOT/current.new"
  mv -T "$ROOT/current.new" "$ROOT/current"
  systemctl restart thriftedbd
}

current=$(basename "$(readlink -f "$ROOT/current")")

if [ "${1:-}" = "--rollback" ]; then
  previous=$(cat "$ROOT/previous" 2>/dev/null || true)
  [ -n "$previous" ] && [ -d "$REL/$previous" ] && [ "$previous" != "$current" ] || { say "no earlier build to go back to"; exit 1; }
  echo "$current" > "$ROOT/skip"
  switch_to "$previous"
  healthy 3000 40 "$REL/$previous" && say "rolled back to $previous"
  exit
fi

# GitHub being unreachable, or live.txt being replaced right now, is not an error: try again later.
live=$(curl -fsSL -m 20 "$SRC/live.txt" 2>/dev/null) || exit 0
[[ "$live" =~ ^([0-9a-f]{40})\ ([0-9a-f]{64})$ ]] || { say "live.txt is not valid"; exit 1; }
sha="${BASH_REMATCH[1]}" sum="${BASH_REMATCH[2]}"
[ "$sha" = "$current" ] && exit 0
[ "$sha" = "$(cat "$ROOT/skip" 2>/dev/null || true)" ] && exit 0

say "new build $sha"
work=$(mktemp -d "$ROOT/incoming.XXXXXX")
trap 'systemctl stop "$CHECK" 2>/dev/null || true; rm -rf "$work"' EXIT
curl -fsSL -m 300 -o "$work/shop.tar.gz" "$SRC/shop-$sha.tar.gz" || { say "download failed, will retry"; exit 1; }

reject() { # don't retry a build that is broken; the next push has a new name
  echo "$sha" > "$ROOT/skip"
  say "REJECTED $sha: $*. The live shop is still on $current"
  exit 1
}

echo "$sum  $work/shop.tar.gz" | sha256sum -c --quiet || { say "checksum mismatch, will retry"; exit 1; }
mkdir "$work/app"
tar -xzf "$work/shop.tar.gz" -C "$work/app" --no-same-owner || reject "cannot unpack"
[ -f "$work/app/server.js" ] && [ -d "$work/app/.next/static" ] || reject "files are missing"
rm -rf "$work/app/.next/cache"
ln -s "$ROOT/cache" "$work/app/.next/cache" # resized photos are kept between builds
chmod 755 "$work/app"
chown -R root:shop "$work/app"
chown -R -h shop:shop "$work/app/.next"
rm -rf "${REL:?}/$sha"
mv "$work/app" "$REL/$sha"

systemctl stop "$CHECK" 2>/dev/null || true
systemd-run --quiet --collect --unit="$CHECK" -p User=shop -p WorkingDirectory="$REL/$sha" \
  -p EnvironmentFile="$ENV_FILE" -p NoNewPrivileges=true \
  -E NODE_ENV=production -E HOSTNAME=localhost -E PORT=3002 -E NODE_OPTIONS=--max-old-space-size=256 \
  "$NODE" server.js
healthy 3002 40 "$REL/$sha" || { rm -rf "${REL:?}/$sha"; reject "it failed its checks"; }
systemctl stop "$CHECK"

switch_to "$sha"
if ! healthy 3000 40 "$REL/$sha"; then
  switch_to "$current"
  rm -rf "${REL:?}/$sha"
  reject "it failed after the switch, so the old build was restored"
fi
echo "$current" > "$ROOT/previous"
rm -f "$ROOT/skip"
say "LIVE $sha"

# Keep the live build and the one before it.
for d in "$REL"/*/; do
  d=$(basename "$d")
  [ "$d" = "$sha" ] || [ "$d" = "$current" ] || rm -rf "${REL:?}/$d"
done
