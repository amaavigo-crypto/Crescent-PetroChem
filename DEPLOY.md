# Self-hosting: Linux + MySQL + PM2 + nginx

The app (`source-current/`) was built for Cloudflare Workers (D1 + R2 + ChatGPT Sites login).
`source-current/server/` runs the same Worker code on a normal Linux server:

| Original | Self-hosted |
|---|---|
| D1 (SQLite) | MySQL 8 on the same server, `server/mysql-d1.mjs` (translates the SQLite-only SQL) |
| R2 bucket | Private folder on disk, `STORAGE_DIR` (`server/local-bucket.mjs`) |
| ChatGPT Sites identity | Per-browser device cookie + admin username/password (`server/prod.mjs`) |
| Bootstrap HTTP endpoints | Disabled; use `npm run setup` on the server |

All 17 existing tests pass against MySQL 8.0 (`npm run test:mysql`, needs an empty test DB).
**HTTPS is required**: the admin cookie is `__Host-` + `Secure`, so admin login does not work over plain HTTP.

## 1. Packages (Ubuntu 24.04)
```sh
sudo apt update && sudo apt install -y mysql-server nginx certbot python3-certbot-nginx git
node -v            # needs >= 22.5
mysql --version    # Ubuntu 24.04 ships MySQL 8.0; tested on 8.0.46
sudo npm i -g pm2  # if not installed
```

## 2. MySQL database + app user
```sh
sudo mysql <<'SQL'
CREATE DATABASE crescent_petrochem CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin;
CREATE USER 'crescent_app'@'localhost' IDENTIFIED BY 'PUT-A-STRONG-PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON crescent_petrochem.* TO 'crescent_app'@'localhost';
SQL
```

## 3. Clone, build, load schema
```sh
cd ~
git clone https://github.com/amaavigo-crypto/Crescent-PetroChem.git crescent-petrochem
sudo mysql crescent_petrochem < ~/crescent-petrochem/mysql/01-schema.sql   # once, on the empty DB
cd ~/crescent-petrochem/source-current
npm ci --omit=dev
npm run build
mkdir -p ~/crescent-storage && chmod 750 ~/crescent-storage
cp .env.example .env && chmod 600 .env
nano .env   # DB_PASSWORD, STORAGE_DIR=/home/<user>/crescent-storage, PORT (default 3005)
```

## 4. First admin + catalogue
```sh
npm run setup -- --import-catalog
```
Creates `vishal.shah` (super_admin), asks for its password, and imports the original catalogue
(4 products, 50 grades). Skip `--import-catalog` if you will migrate live data instead (see below).
Forgot a password: `npm run setup -- --reset-password <username>`.

## 5. PM2
```sh
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup        # run the command it prints, once
curl http://127.0.0.1:3005/__health   # -> ok
```

## 6. nginx + HTTPS
- DNS: A record for the domain -> server IP (Cloudflare: proxy off until the certificate is issued).
- Copy `source-current/deploy/nginx-crescent.conf` to `/etc/nginx/sites-available/crescent`, replace the domain, enable, `sudo nginx -t && sudo systemctl reload nginx`.
- `sudo certbot --nginx -d your-domain`
- Admin: `https://your-domain/admin`

## Updating
```sh
cd ~/crescent-petrochem && git pull
cd source-current && npm ci --omit=dev && npm run build && pm2 reload crescent-petrochem
```
Schema changes later: apply new `mysql/*.sql` upgrade files manually before reloading.

## Backups (cron, daily)
```sh
mysqldump --single-transaction crescent_petrochem | gzip > ~/backups/crescent-$(date +%F).sql.gz
tar czf ~/backups/crescent-files-$(date +%F).tgz -C ~ crescent-storage
```
The DB stores file keys only; back up `STORAGE_DIR` together with the DB.

## Migrating the live ChatGPT Sites data (optional)
Needs a SQLite snapshot of the live D1 database from the platform owner, and a copy of the R2 files.
`python3 tools/export_sqlite_to_mysql.py --sqlite snapshot.sqlite --output data.sql`, import into the empty
schema instead of `--import-catalog`, then copy the R2 objects into `STORAGE_DIR` keeping the same keys.
See `docs/DEVELOPER-GUIDE.md`.

## Notes
- Admin sessions are tied to the browser's device cookie; clearing cookies = log in again.
- Login is rate-limited per device (app), per IP (server), and in nginx.
- `oai-*` / `cf-*` headers from the Internet are stripped; the server sets them itself.
- `scripts/dev.mjs` (mock identity) is for local preview only. Never run it on the server.
