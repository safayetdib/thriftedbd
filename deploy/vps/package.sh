#!/usr/bin/env bash
# Builds the shop and packs everything the VPS needs into one file.
set -euo pipefail
out="${1:?usage: package.sh <output.tar.gz>}"
BUILD_STANDALONE=1 pnpm build
app=.next/standalone
rm -rf "$app/public" "$app/.next/static" "$app/.next/cache"
cp -R public "$app/public"
cp -R .next/static "$app/.next/static"
if find "$app" -name '.env*' | grep -q .; then
  echo "Refusing to pack: found .env files in the build" >&2
  exit 1
fi
tar -czf "$out" -C "$app" .
