#!/usr/bin/env bash
# Pilaris console + Discord push: reads live panel counts and the bot's
# Discord join/leave tracking, then POSTs one payload to the dashboard
# (POST /api/ingest: {console, discord}) every run.
#
# Install: root cron every 2 minutes, see /etc/cron.d/pilaris-console-push.
# Config (never commit the token): /home/ubuntu/console_push.env (mode 600)
#   INGEST_TOKEN=...
#   DASHBOARD_URL=https://pilaris-command-center.vercel.app   (optional)
# Env vars override the config file. MySQL is only read locally via the
# unix socket — it is never exposed publicly.
set -u

CONFIG_FILE="${CONSOLE_PUSH_CONFIG:-/home/ubuntu/console_push.env}"
if [ -f "$CONFIG_FILE" ]; then
  # shellcheck disable=SC1090
  set -a; . "$CONFIG_FILE"; set +a
fi

INGEST_TOKEN="${INGEST_TOKEN:-}"
DASHBOARD_URL="${DASHBOARD_URL:-https://pilaris-command-center.vercel.app}"
BOT_DB="${BOT_DB:-/var/lib/pterodactyl/volumes/c3485ed1-1a75-4533-9d32-8ae9c94afcab/data/pilaris.db}"
GUILD_ID="${DISCORD_GUILD_ID:-1569440683574562869}"

if [ -z "$INGEST_TOKEN" ]; then
  echo "console_push: INGEST_TOKEN is not set (config: $CONFIG_FILE)" >&2
  exit 1
fi

# --- Panel counts (local socket only) -------------------------------------
if [ "$(id -u)" = "0" ]; then
  MYSQL=(mysql -N -B panel)
else
  MYSQL=(sudo -n mysql -N -B panel)
fi

read_panel_count() {
  local query="$1"
  "${MYSQL[@]}" -e "$query" 2>/dev/null | tr -d ' \r\n'
}

USERS="$(read_panel_count 'select count(*) from users;')"
SERVERS="$(read_panel_count 'select count(*) from servers;')"

case "$USERS" in
  ''|*[!0-9]*) echo "console_push: could not read panel.users count" >&2; exit 1 ;;
esac
case "$SERVERS" in
  ''|*[!0-9]*) echo "console_push: could not read panel.servers count" >&2; exit 1 ;;
esac

# Hosted players are not obtainable from the panel DB alone (per-server
# live player counts live in Wings), so `players` is sent as null — the
# dashboard shows "no data" instead of a guessed number.
PLAYERS_JSON="null"

# --- Discord numbers (read-only copy of the bot SQLite) --------------------
DISCORD_TMPDIR="$(mktemp -d)"
trap 'rm -rf "$DISCORD_TMPDIR"' EXIT
DISCORD_JSON=""
if [ -f "$BOT_DB" ]; then
  cp "$BOT_DB" "$DISCORD_TMPDIR/pilaris.db" 2>/dev/null || true
  [ -f "$BOT_DB-wal" ] && cp "$BOT_DB-wal" "$DISCORD_TMPDIR/pilaris.db-wal" 2>/dev/null || true
  [ -f "$BOT_DB-shm" ] && cp "$BOT_DB-shm" "$DISCORD_TMPDIR/pilaris.db-shm" 2>/dev/null || true
  DISCORD_JSON="$(BOT_COPY="$DISCORD_TMPDIR/pilaris.db" GUILD_ID="$GUILD_ID" python3 - <<'PY'
import json, os, sqlite3, sys
from datetime import datetime, timedelta, timezone
try:
    from zoneinfo import ZoneInfo
    BUCHAREST = ZoneInfo("Europe/Bucharest")
except Exception:
    BUCHAREST = timezone(timedelta(hours=2))

def day_window(day):
    """[start, end) as naive UTC strings for a Bucharest calendar day."""
    start = datetime(day.year, day.month, day.day, tzinfo=BUCHAREST)
    end = start + timedelta(days=1)
    fmt = "%Y-%m-%d %H:%M:%S"
    return start.astimezone(timezone.utc).strftime(fmt), end.astimezone(timezone.utc).strftime(fmt)

out = {"members": None, "joins_today": None, "leaves_today": None,
       "net_today": None, "days": [], "recent_events": []}
try:
    con = sqlite3.connect(os.environ["BOT_COPY"])
    con.row_factory = sqlite3.Row
    guild = os.environ.get("GUILD_ID", "1569440683574562869")
    tables = {r[0] for r in con.execute(
        "select name from sqlite_master where type='table'")}
    today = datetime.now(BUCHAREST).date()
    if "discord_guild_stats" in tables:
        row = con.execute(
            "select members from discord_guild_stats where guild_id = ?",
            (guild,)).fetchone()
        if row and row["members"] is not None:
            out["members"] = int(row["members"])
    if "discord_member_events" in tables:
        days = []
        for offset in range(13, -1, -1):
            day = today - timedelta(days=offset)
            start, end = day_window(day)
            counts = {}
            for event in ("join", "leave"):
                n = con.execute(
                    "select count(*) from discord_member_events "
                    "where guild_id = ? and event = ? "
                    "and created_at >= ? and created_at < ?",
                    (guild, event, start, end)).fetchone()[0]
                counts[event] = int(n)
            days.append({"date": day.isoformat(),
                         "joins": counts["join"], "leaves": counts["leave"]})
        out["days"] = days
        out["joins_today"] = days[-1]["joins"]
        out["leaves_today"] = days[-1]["leaves"]
        out["net_today"] = days[-1]["joins"] - days[-1]["leaves"]
        recent = []
        for r in con.execute(
                "select username, event, created_at from discord_member_events "
                "where guild_id = ? order by id desc limit 10", (guild,)):
            raw = str(r["created_at"]).strip()
            at = raw.replace(" ", "T") + "Z" if "T" not in raw else raw
            recent.append({"username": r["username"], "event": r["event"], "at": at})
        out["recent_events"] = recent
    con.close()
except Exception as exc:  # bot DB unreadable right now: push console only
    print(f"console_push: discord read failed: {exc}", file=sys.stderr)
    sys.exit(0)
print(json.dumps(out))
PY
)"
fi

# --- Build payload and POST -------------------------------------------------
PAYLOAD_FILE="$(mktemp)"
trap 'rm -rf "$DISCORD_TMPDIR"; rm -f "$PAYLOAD_FILE"' EXIT
CAPTURED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
if [ -n "$DISCORD_JSON" ]; then
  printf '{"console":{"users":%s,"servers":%s,"players":%s,"captured_at":"%s"},"discord":%s}' \
    "$USERS" "$SERVERS" "$PLAYERS_JSON" "$CAPTURED_AT" "$DISCORD_JSON" > "$PAYLOAD_FILE"
else
  printf '{"console":{"users":%s,"servers":%s,"players":%s,"captured_at":"%s"}}' \
    "$USERS" "$SERVERS" "$PLAYERS_JSON" "$CAPTURED_AT" > "$PAYLOAD_FILE"
fi

curl -fsS --max-time 30 -X POST "$DASHBOARD_URL/api/ingest" \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @"$PAYLOAD_FILE" \
  && echo "console_push: ok users=$USERS servers=$SERVERS at $CAPTURED_AT" \
  || { echo "console_push: POST failed" >&2; exit 1; }
