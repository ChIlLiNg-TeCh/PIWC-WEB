# Deployment

Use Node.js `>=22.22.2`.

The production server serves both the built React app and `/api` from one
origin. Do not deploy the bundled `server/piwc.db`; configure a persistent
database path outside the application directory.

## Required configuration

Set these environment variables before running `npm start`:

- `DATABASE_PATH`: absolute path to the persistent SQLite database.
- `JWT_SECRET`: at least 32 cryptographically random bytes. Generate with
  `openssl rand -hex 32`.
- `APP_ORIGIN`: the public HTTPS origin, for example `https://church.example`.
- `TRUST_PROXY`: exact proxy IPs, `loopback`, or narrow CIDRs (`/24` or
  narrower for IPv4, `/64` or narrower for IPv6). Do not use `true`, `*`, or
  broad network ranges.
- `INITIAL_ADMIN_EMAIL`: initial Administrator account email.
- `INITIAL_ADMIN_PASSWORD`: initial Administrator password, at least 12
  characters and no more than 72 UTF-8 bytes.
- `INITIAL_ADMIN_NAME`: optional display name.
- `PORT`: optional internal HTTP port, default `3001`.

The configured initial Administrator account is created on first start and
only updated when its configured name, email, role, or password changes.
Changing the password invalidates existing sessions. Keep these values in the
deployment platform's secret manager, not in source control; the operator must
provision the real production secrets and database storage.

## Run

1. Configure HTTPS at a trusted reverse proxy and forward requests to the
   application port. The proxy must set `X-Forwarded-Proto: https`; restrict
   direct access to the application port. The app redirects non-HTTPS requests
   to `APP_ORIGIN`.
2. Provide the required environment variables and a persistent writable
   `DATABASE_PATH`.
3. Run `npm ci`, `npm run build`, then `npm start`.

The build must include `dist/index.html`; production startup fails clearly if
the frontend build artifact is missing. The application exposes `/healthz` for
load-balancer readiness checks. Use SIGTERM or SIGINT for a graceful shutdown.

## SQLite deployment limits

Run exactly one application instance against a SQLite database. Startup schema
and migrations are serialized, but this does not make SQLite suitable for
multiple live application replicas or high availability. Use a database
designed for concurrent replicas (and coordinated migrations) before scaling
out. Keep the SQLite database on persistent, writable storage local to that
single instance; do not place it on an unsupported network filesystem.

Production startup does not seed demonstration members or announcements.
Development startup may seed departments and announcements when those tables
are empty, but it does not create sample member records. Back up the production
database securely and never copy the bundled development database into
production.

**Department provisioning:** production startup skips the development seed
data, including departments. The application currently has no in-app workflow
or API to create, edit, or delete departments; it only lists departments and
allows Admins or District Pastors to assign department leaders. Provision the
required department rows through a reviewed one-time process before using
department selection in member registration. A clean production database will
otherwise have no departments available.

## Backup and recovery

Assign an operator to monitor backups and periodically perform a restore test.
Choose and document a retention period that meets church privacy and recovery
needs (for example, 30 daily and 12 monthly copies). Store backups encrypted,
access-controlled, and separately from the application host.

Use SQLite's online backup command so a live database is copied consistently:

```sh
sqlite3 "$DATABASE_PATH" ".backup '$BACKUP_PATH'"
sqlite3 "$BACKUP_PATH" "PRAGMA integrity_check;"
```

The integrity check must return `ok`. For recovery, stop the application,
restore the selected backup to the configured database path, and verify it
before restarting:

```sh
sqlite3 "$BACKUP_PATH" ".backup '$DATABASE_PATH'"
sqlite3 "$DATABASE_PATH" "PRAGMA integrity_check;"
```

After restarting, confirm `/healthz` is healthy and verify that expected member,
homecell, shepherd, and attendance data is present. Record the restore-test
date and outcome; do not consider backups usable until a restore has been
tested.

The app only accepts same-origin browser requests by default. Keep the frontend
and API on the configured `APP_ORIGIN`; do not expose the API on a separate
origin without adding an explicit, reviewed CORS and cookie policy.

## Netlify frontend with an external API

The repository includes `netlify.toml` for the static frontend build and a
Netlify Function that proxies `/api/*` and `/healthz` to the persistent Express
API. Netlify hosts the frontend and proxy only; it does not host this
SQLite-backed API or its persistent database.

1. Deploy `server/` separately to a Node.js host with a persistent writable
   disk. Configure its production environment as described above, including
   `DATABASE_PATH`, `JWT_SECRET`, `TRUST_PROXY`, and the initial Admin values.
2. Set the API host's `APP_ORIGIN` to the exact public Netlify site origin
   (for example, `https://your-site.netlify.app`, with no path). The API host
   must provide HTTPS.
3. In Netlify site environment variables, set `API_ORIGIN` to the API host's
   bare HTTPS origin (for example, `https://api.example.com`, with no path or
   trailing route). Make it available to Functions at runtime; it is not a
   frontend `VITE_` variable.
4. Configure the API host's reverse-proxy trust according to that host's
   documented proxy addresses. The Netlify Function forwards the original
   request's `Origin`, session cookie, and Netlify-provided client IP. Verify
   that the API host preserves the forwarded client IP chain so login rate
   limiting uses the visitor IP.
5. Set Netlify's build command to `npm run build` and publish directory to
   `dist` (these values are also in `netlify.toml`). SPA routes fall back to
   `index.html`; `/api/*` and `/healthz` are handled by the function.
6. Deploy the site and verify the Netlify site can load `/login`, `/healthz`,
   and authenticated API routes. Deploy previews have a different origin and
   will not be accepted by an API configured with only the production
   `APP_ORIGIN`.

The Netlify Function returns a clear `503` until `API_ORIGIN` is configured.
Do not point it at the development server or expose the SQLite file publicly.
Netlify Functions currently allow up to 6 MB of buffered request/response data
and 20 MB for streamed responses. This proxy buffers requests and streams
responses; the member API includes profile-photo data in list responses. Keep
uploads within the server's 5 MB request limit and verify roster response sizes.
If photo-heavy rosters approach the function response limit, move photo storage
out of the member JSON response before increasing the roster size.
