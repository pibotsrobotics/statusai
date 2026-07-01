# Machine — Pi backup at a glance

A short orientation for anyone (including you, six months from now) who
SSHes into this Pi and wants to know what's going on.

---

## What runs here

Every night at **03:00 IST**, cron triggers `~/machine-backup/run.sh`. That script:

1. Connects to Supabase Postgres (port 5432, direct — not the pooler).
2. Runs `pg_dump --format=custom` → a binary dump file in `/tmp`.
3. Encrypts it with `age` using the public key embedded in `~/machine-backup/.env`.
4. Drops the encrypted file into `~/machine-backup/dumps/`.
5. Writes a row into Supabase's `backup_log` table: when it started, when it
   finished, status, byte size, table count, hostname, error (if any).
6. Sweeps `~/machine-backup/dumps/` — keeps 7 daily + 4 weekly + 12 monthly,
   deletes the rest.

If any step fails, the script catches it, updates the `backup_log` row with
`status = 'failure'` and the error message, and exits 0 so cron doesn't email
spam. Failures are visible in the Machine web app under **Settings → Backups**.

---

## File map

```
/home/admin/machine-backup/
├── run.sh              ← the cron script
├── .env                ← DATABASE_URL + AGE_PUBLIC_KEY (chmod 600)
├── dumps/              ← encrypted .dump.age files, one per nightly run
├── logs/
│   ├── run.log         ← script output, every line timestamped
│   └── cron.log        ← cron's view (mostly empty unless cron itself failed)
└── Machine-Backup-Operations-Guide.pdf  ← the ops manual

/DATA/machine-backup-keys/
└── age-key.txt         ← AGE PRIVATE KEY. Decrypts every dump. Never delete.

/etc/logrotate.d/machine-backup   ← weekly rotation of *.log
```

The `age-key.txt` private key is also copied to 1Password and printed on
paper. Losing all three copies means every backup is unrecoverable.

---

## Quick health checks

```bash
# Most recent run outcome (last line is "done" on success)
tail -5 ~/machine-backup/logs/run.log

# Most recent backup file
ls -t ~/machine-backup/dumps/ | head -1

# How much disk are dumps using
du -sh ~/machine-backup/dumps/

# Verify cron is still scheduled
crontab -l
systemctl is-active cron

# Pull the last 5 runs out of Supabase
set -a; source ~/machine-backup/.env; set +a
psql "$DATABASE_URL" -c "
SELECT to_char(started_at AT TIME ZONE 'Asia/Kolkata', 'MM-DD HH24:MI') AS at,
       status,
       pg_size_pretty(bytes::bigint) AS size,
       COALESCE(error, '') AS error
FROM backup_log
ORDER BY started_at DESC
LIMIT 5;"
```

---

## When something's wrong

The Machine web app at <https://machine.nahyan.space> → **Settings → Backups**
is the single source of truth. Green banner = healthy. Amber = a window
missed. Red = stale > 72h or never ran.

For anything beyond a glance, see `Machine-Backup-Operations-Guide.pdf` in
this directory — it covers decrypting, restoring (test + prod), disaster
recovery, and a troubleshooting cheatsheet.

---

## Manual trigger

If you ever need to take a backup right now (e.g. before a risky migration):

```bash
~/machine-backup/run.sh
```

Runs in 10–30 seconds. A new row appears in `backup_log` and on the Backups
tab in the web app within a minute.
