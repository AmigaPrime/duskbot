# dusk Artifacts

People with a dusk bot account, and the bots in their chats, make artifacts: an `app` (one HTML file or one React
component) or a `doc` (a rich document several people edit live). They edit them at `artifacts.dusk.bot`, share them
(private, invited, anyone with the link, public) and open them from a card in chat. Code: `apps/artifacts`. Contract:
`shared/artifacts.ts` and `shared/artifacts-bridge.ts`.

## Architecture

```
artifacts.dusk.bot            dusk-artifacts (apps/artifacts/server/main.ts): app shell, REST API, /v1/live websocket
  │  session cookie, CSRF, live token, consent UI; every capability call is checked again on the server
  └─ iframe  usercontent.dusk.bot/shim/v1      dusk-usercontent (apps/artifacts/server/usercontent-main.ts): static shim only
       └─ iframe  srcdoc = the artifact         always opaque (sandbox="allow-scripts allow-forms")
```

- Two deployd apps on Contabo, each with a preview twin: `dusk-artifacts` / `dusk-artifacts-preview` and
  `dusk-usercontent` / `dusk-usercontent-preview`. They are separate from the account service so a deploy or crash of
  either never touches sign-in, billing or clouds, and live editing has its own memory and restart cadence.
- Data: MongoDB `dusk_artifacts` (preview `dusk_artifacts_preview`) on `mongod-dusk`, tables in
  [`docs/mongodb.md`](mongodb.md). Blobs in the R2 bucket `dusk-artifacts` (preview: `$DUSK_ARTIFACTS_DATA/objects`).
- Identity stays with the account service. Web sign-in is a handoff: `artifacts.dusk.bot/auth/sign-in` redirects to
  `dusk.bot/v1/artifacts/handoff`, which returns a single-use 60 s code that the artifacts service redeems over
  `DUSK_ARTIFACTS_INTERNAL_SECRET`. Bot tokens (`dusk_ar_…`, Ed25519, one hour) are minted by the account service with
  `DUSK_ARTIFACTS_SIGNING_KEY` and verified offline with `DUSK_ARTIFACTS_VERIFY_KEYS`.
- Live documents: Yjs served by Hocuspocus on `/v1/live`. deployd's nginx template already upgrades websockets and
  keeps them for 3600 s; Hocuspocus pings every 30 s, under Cloudflare's 100 s idle cut.

## Security invariants

Each one has a test; a change that breaks one is a security bug.

1. Untrusted code never runs on `artifacts.dusk.bot`. It runs in an opaque `srcdoc` frame inside the shim, on the
   user-content origin. The inner frame never gets `allow-same-origin`, `allow-top-navigation*`, `allow-popups*`,
   `allow-downloads` or `allow-modals`.
2. No token enters a frame. The parent holds the session cookie, the CSRF value and the live token; the shim holds only
   its MessagePort; the artifact holds nothing. `dusk_ar_` tokens live only in the harness process.
3. The shim only talks to an allowlisted parent (`artifacts.dusk.bot`, `artifacts-preview.dusk.bot`, plus
   `DUSK_ARTIFACTS_PARENT_ORIGINS`), posts with an exact `targetOrigin`, never `*`, and checks `event.source` and a
   128-bit nonce. Its response carries `frame-ancestors` with the same list.
4. CSP: the shell is `default-src 'self'` with `frame-src` the user-content origin and `frame-ancestors 'none'`. The
   shim (and so the `srcdoc` inside it) has `default-src 'none'`, `connect-src` only the pinned CDNs, `form-action
   'none'`, `frame-src 'none'` and `webrtc 'block'`. A typed credential has nowhere to go.
5. Cookie-authenticated writes need JSON, `Origin === DUSK_ARTIFACTS_PUBLIC_URL` and the `x-dusk-art-csrf` header. Bot
   routes read only `Authorization: Bearer dusk_ar_…`, never a cookie, and send no CORS headers. The service's cookies
   use the `__Host-` prefix.
6. The usercontent host gets no secrets: `deploy/env.mjs` cuts its env down to origins and mode, and
   `deploy/artifacts/check-env.mjs` refuses a file that carries a database URI, key or mail credential.
7. The artifacts service never writes an account database: `check-env.mjs` refuses `MONGODB_DB=dusk` or `dusk_prod`.
8. Every artifact response sends `x-robots-tag: noindex, nofollow, noarchive`; the user-content robots.txt is
   `Disallow: /`.

Known open risks: browsers that ignore the CSP `webrtc` directive, and WKWebView on iOS (an artifact could reach a
STUN server from a nested `about:blank` frame); and while user content runs on `usercontent.dusk.bot` (opaque mode),
a phishing artifact sits under dusk.bot's name for Safe Browsing. A separate registrable domain in `site` mode fixes
the second.

## Kill switch and takedown

- Kill switch: set `DUSK_ARTIFACTS_PUBLIC_VIEWING=0` in the `[artifacts]` section of dusk.env (or the production env
  file) and redeploy the artifacts app: `deploy/artifacts/deploy.sh production artifacts`. Every non-member view stops
  at once; owners and members keep access. Turn it back with `1`.
- Takedown of one artifact: `POST /v1/admin/artifacts/:id/takedown {reason}` as an admin (`DUSK_ARTIFACTS_ADMIN_EMAILS`),
  or on the VPS from the app's checkout `node apps/artifacts/scripts/takedown.ts <id> --reason "..."` with the app's
  env. It sets `state = taken_down`, blocks every version, closes live connections, emails the owner and writes an
  `artifact_audit` row. Content is kept 90 days as evidence.
- Auto-hold: 3 reports from different accounts or IPs within 24 hours on a link or public artifact set
  `under_review`; non-members then see a notice until an admin acts. Reports email `DUSK_ARTIFACTS_REPORT_EMAILS`.

## Deploy

```
deploy/artifacts/deploy.sh preview                 # both preview apps, usercontent first
deploy/artifacts/deploy.sh production artifacts    # only the shell and API
DRY_RUN=1 deploy/artifacts/deploy.sh production    # build and check the env files, print the deploy commands
```

- Hosts: `artifacts(-preview).dusk.bot` and `usercontent(-preview).dusk.bot` (a hyphen, not a second level: the
  Cloudflare universal certificate covers one wildcard level). `ARTIFACTS_DOMAIN` and `USERCONTENT_DOMAIN` override
  them; a bare label becomes `<label>.apps.siddz.com`, which needs no DNS change.
- Env: the `[artifacts]` section of `~/.config/duskbot/dusk.env`, names in `deploy/artifacts/production.env.example`.
  A name ending `_PREVIEW` or `_PRODUCTION` goes to that stage only, and a leading `ARTIFACTS_` is dropped, so
  `ARTIFACTS_MONGODB_URI_PREVIEW` reaches preview as `MONGODB_URI`. An older `deploy/env.mjs` refuses a dusk.env with
  an unknown section, so add `[artifacts]` only once every checkout that deploys (main included) has this env.mjs;
  until then pass `ENV_FILE` and `USERCONTENT_ENV_FILE` (0600 files).
- `check-env.mjs` stops a deploy whose `DUSK_ARTIFACTS_PUBLIC_URL` or `DUSK_ARTIFACTS_USERCONTENT_ORIGIN` is not the
  host being deployed, and `check-strip-types.mjs` stops one that Node could not load.
- From a network that blocks the VPS, tunnel the deploy API: `ssh -fN -L 14545:127.0.0.1:4545 contabo` and
  `DEPLOY_URL=http://127.0.0.1:14545`.
- The account service needs `DUSK_ARTIFACTS_URL`, `DUSK_ARTIFACTS_INTERNAL_SECRET` and `DUSK_ARTIFACTS_SIGNING_KEY`
  (`deploy/account/production.env.example`) before sign-in handoff and bot tokens work.

## First-time setup (owner runbook; never put values in the repo)

1. Mongo users, on the VPS as the mongo admin (the password is prompted, never typed on the command line):
   ```
   mongosh "mongodb://127.0.0.1:29018/admin?replicaSet=rs-dusk" -u <admin user>
   db.getSiblingDB("admin").createUser({ user: "dusk_artifacts", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "dusk_artifacts" }] })
   db.getSiblingDB("admin").createUser({ user: "dusk_artifacts_preview", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "dusk_artifacts_preview" }] })
   db.getSiblingDB("admin").getUser("<the user in /etc/mongod-dusk/backup.yaml>")
   ```
   If the backup user's roles are per database rather than `backup` or `readAnyDatabase`, grant it `read` on both new
   databases. Put the URIs in dusk.env as `ARTIFACTS_MONGODB_URI_PREVIEW` / `_PRODUCTION` and `ARTIFACTS_MONGODB_DB_…`.
2. R2: create the bucket `dusk-artifacts` and an API token with Object Read and Write on that bucket only; put the
   endpoint, region `auto`, bucket and key pair in `DUSK_ARTIFACTS_S3_*_PRODUCTION`. R2 has no object versioning, so
   deleted blobs are recoverable only through the service's own trash (30 days) and version history.
3. Keys: `DUSK_ARTIFACTS_INTERNAL_SECRET` and `DUSK_ARTIFACTS_SECRET` are 32+ random characters (`openssl rand -base64 48`).
   The bot-token key pair comes from `node apps/cloud-service/scripts/keygen.mjs art-2026-12 ~/.config/duskbot/keys`:
   the private key file's line (`kid:<pkcs8 base64url>`) goes to the account service as `DUSK_ARTIFACTS_SIGNING_KEY`,
   and the printed public key, written `kid:<x>`, to the artifacts service as `DUSK_ARTIFACTS_VERIFY_KEYS`.
4. DNS and Cloudflare: the records in [Hosts and DNS](#hosts-and-dns).
5. Backups: once both services have started, add `/var/lib/dusk-artifacts /var/lib/dusk-artifacts-preview` to
   `DUSK_BACKUP_PATHS` and `dusk_artifacts dusk_artifacts_preview` to `DUSK_BACKUP_MONGO_DBS` in
   `/etc/dusk-backup/dusk.env` (`deploy/account/backup.env.example`), then run
   `systemctl start dusk-backup@dusk.service` and check its log for both databases. A path that does not exist yet
   fails the run, so add the folders only after the first start.
6. Logs: deployd writes `/root/autorunner/logs/dusk-artifacts*.log` and `dusk-usercontent*.log`, which the existing
   `/etc/logrotate.d/dusk` glob (`deploy/account/logrotate.conf`) already rotates.

## Hosts and DNS

Cloudflare, proxied, SSL mode Full (strict), WebSockets on:

| Record | Type | Target | Serves |
| --- | --- | --- | --- |
| `artifacts.dusk.bot` | A | 169.58.211.160 | `dusk-artifacts` |
| `artifacts-preview.dusk.bot` | A | 169.58.211.160 | `dusk-artifacts-preview` |
| `usercontent.dusk.bot` | A | 169.58.211.160 | `dusk-usercontent` (opaque mode) |
| `usercontent-preview.dusk.bot` | A | 169.58.211.160 | `dusk-usercontent-preview` |

deployd writes each app's nginx site and gets its certificate on the first deploy with that `--domain`; nothing is
edited by hand. A separate user-content domain (site mode) later adds its apex and `*` records, a CAA record for
Let's Encrypt and Cloudflare, and a Search Console property.

## Verification

On preview after every deploy (and the same on production, plus a rollback drill: redeploy the previous commit with
`DUSK_ARTIFACTS_PUBLIC_VIEWING=0`):

1. `deploy ls` shows both apps running, `deploy logs dusk-artifacts-preview` shows the start of this deploy, and
   `curl -s https://artifacts-preview.dusk.bot/v1/health` answers 200.
2. Headers: `curl -sI https://artifacts-preview.dusk.bot/` has the shell CSP with `frame-ancestors 'none'`,
   `Cross-Origin-Opener-Policy: same-origin` and `X-Frame-Options: DENY`; `curl -sI
   https://usercontent-preview.dusk.bot/shim/v1` has `default-src 'none'`, `webrtc 'block'`, `frame-ancestors` equal
   to the parent list, `x-robots-tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`. Compare with the
   goldens in the service's tests.
3. `curl -s https://artifacts-preview.dusk.bot/robots.txt` blocks AdsBot and `/a/`, `/p/`;
   `curl -s https://usercontent-preview.dusk.bot/robots.txt` is `Disallow: /`.
4. A `/v1/live` websocket stays open 10 minutes idle, and a redeploy reloads a document with no lost edits.
5. The two-profile live editing check and the browser end-to-end suite (`apps/artifacts/scripts/e2e.ts`) against the
   preview hosts.
6. A backup run (`systemctl start dusk-backup@dusk.service`) logs no "holds no database" line.
