#!/usr/bin/env bash
# Asks for the private R2 bucket's details, saves them for the backup job and tests an upload.
set -euo pipefail
file=/etc/thriftedbd/backup.env
read -rp "Bucket name [thriftedbd-backups]: " bucket
bucket="${bucket:-thriftedbd-backups}"
read -rp "Access Key ID: " id
read -rsp "Secret Access Key (hidden while you paste): " secret
echo
for v in "$bucket" "$id" "$secret"; do
  [[ "$v" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "That value is empty or has unexpected characters. Nothing was saved."; exit 1; }
done
[ ! -e "$file" ] || cp -p "$file" "$file.old"
(umask 077 && printf 'BACKUP_R2_BUCKET=%s\nBACKUP_R2_ACCESS_KEY_ID=%s\nBACKUP_R2_SECRET_ACCESS_KEY=%s\n' "$bucket" "$id" "$secret" > "$file")
if systemd-run --quiet --collect --wait --pipe -p User=shopbackup -p EnvironmentFile=/etc/thriftedbd/env \
  -p EnvironmentFile="$file" /srv/shop/bin/backup.sh --upload; then
  echo "WORKING: backups are now also kept in $bucket"
else
  if [ -e "$file.old" ]; then mv "$file.old" "$file"; else rm "$file"; fi
  echo "That did not work, so nothing was changed. Check the bucket name and both keys."
  exit 1
fi
rm -f "$file.old"
