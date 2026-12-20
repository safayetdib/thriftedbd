#!/usr/bin/env bash
# Daily copy of the shop's database. Run by thriftedbd-backup.timer.
# Kept on the VPS (30 daily, 12 monthly) and, once backup-setup.sh has been run, also sent to
# a private R2 bucket. Never use the photo bucket: it is public.
#   backup.sh           make a backup
#   backup.sh --upload  only resend the newest backup (used by backup-setup.sh)
set -euo pipefail
umask 077
DIR=/srv/backups
DB="${BACKUP_DB:-test}" # MONGODB_URI names no database, so the shop uses MongoDB's default, "test"
PATH="/opt/mongodb-tools/bin:$PATH"
step="starting"

alert() {
  echo "backup: FAILED while $step" >&2
  [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ] || return 0
  # The address holds the bot token: pass it on stdin, not where other processes can see it.
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$TELEGRAM_BOT_TOKEN" |
    curl -fsS -m 20 -o /dev/null -K - --data-urlencode "chat_id=$TELEGRAM_CHAT_ID" \
      --data-urlencode "text=thriftedBD: today's database backup failed while $step. The shop itself is not affected." || true
}
[ "${1:-}" = "--upload" ] || trap alert ERR # backup-setup.sh reports its own problems on screen

upload() { # file
  [ -n "${BACKUP_R2_BUCKET:-}" ] || { echo "backup: no off-server copy yet (run backup-setup.sh)"; return 0; }
  [ "$BACKUP_R2_BUCKET" != "${R2_BUCKET:-}" ] || { step="refusing to use the public photo bucket"; return 1; }
  local url="https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com/$BACKUP_R2_BUCKET/daily/$(basename "$1")"
  r2() { printf 'user = "%s:%s"\n' "$BACKUP_R2_ACCESS_KEY_ID" "$BACKUP_R2_SECRET_ACCESS_KEY" | curl -fsS -m 120 --retry 3 --aws-sigv4 aws:amz:auto:s3 -K - "$@"; }
  step="uploading the copy to R2"
  r2 -T "$1" "$url"
  step="checking the uploaded copy"
  [ "$(r2 "$url" | sha256sum | cut -d' ' -f1)" = "$(sha256sum < "$1" | cut -d' ' -f1)" ]
  echo "backup: off-server copy checked"
}

mkdir -p "$DIR/daily" "$DIR/monthly"
if [ "${1:-}" = "--upload" ]; then
  upload "$(ls -1 "$DIR"/daily/*.archive.gz | tail -1)"
  exit
fi

name="thriftedbd-$(date -u +%Y-%m-%dT%H%MZ).archive.gz"
tmp=$(mktemp -d "$DIR/tmp.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
step="reading the database"
jq -n --arg uri "$MONGODB_URI" '{uri: $uri}' > "$tmp/config.yml" # JSON is valid YAML; keeps the password off the command line
mongodump --config="$tmp/config.yml" --db="$DB" --gzip --archive="$tmp/$name" > "$tmp/log" 2>&1

step="checking the backup"
report=$(tr -d '`' < "$tmp/log")
for c in orders products customers users settings; do
  grep -q "done dumping $DB\.$c (" <<< "$report"
done
grep -qE "done dumping $DB\.products \([1-9]" <<< "$report" # an empty shop means something is wrong
gzip -t "$tmp/$name"
mv "$tmp/$name" "$DIR/daily/$name"
month="$DIR/monthly/thriftedbd-$(date -u +%Y-%m).archive.gz"
[ -e "$month" ] || cp "$DIR/daily/$name" "$month"
echo "backup: saved $name ($(stat -c %s "$DIR/daily/$name") bytes)"

ls -1 "$DIR"/daily/*.archive.gz | head -n -30 | xargs -r rm --
ls -1 "$DIR"/monthly/*.archive.gz | head -n -12 | xargs -r rm --
upload "$DIR/daily/$name"
