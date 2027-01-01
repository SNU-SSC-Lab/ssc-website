# Server Portal database client

The `ssc` schema, migrations, and SQL function contracts live in
[SNU-SSC-Lab/ssc-db](https://github.com/SNU-SSC-Lab/ssc-db). This repository does not open a direct
PostgreSQL TCP connection or hold a database password.

## How the website connects

`lib/server/db.ts` (backed by `lib/server/postgrest-client.mjs`) calls `ssc-db`'s PostgREST HTTP RPCs
(`POST /rpc/<name>`) signed with a 60-second HS256 JWT carrying role `ssc_web`.

- **Shared helper for other server modules:** `rpc(name, args)` and `byteaHex(hash)` are exported from
  `lib/server/db.ts` so separate server modules (such as `lib/server/reserve-db.ts`) can call `web_*`
  and `op_*` RPCs without modifying `lib/server/db.ts`.
- **Errors:** Expired sessions and non-operator calls throw `DbAuthError` (`code === "42501"`). Network,
  timeout (5 s) and every other failed answer (`401`, `404`, `429`, `5xx`) throw `DbUnavailableError`
  without logging secrets so portal pages and actions render a localized outage banner instead of HTTP 500.
  Its `code` is the error that PostgreSQL or PostgREST reported. It is `null` when no answer came, and for
  `503` and `504`, where PostgREST itself got none. Only without a code does a screen say "연결 실패". With
  one it shows the code and sends the member to an organizer, because trying again does not help
  (`dbProblem()` in `lib/portal-copy.ts`). The reservation screen does not tell the two apart yet.
- **Dead entrances:** the host of `SSC_DB_REST_URL` can have several addresses, and some can be dead.
  `lib/server/entrance.mjs` first makes a TLS connection ready, with the certificate checked for that host.
  When an address fails, or is not ready after 0.3 s, the next one starts as well, and each gets 2 s. The
  request is written once, on the first ready connection, and is never sent again, so no reservation runs
  twice. A dead address comes last for 60 s in the same server process. Files of the records go from the
  browser straight to `SSC_DB_FILES_URL` and get no such help.
- **Member tiers:** Organizers are `owner`, `admin`, or `superadmin`. The member table offers edits
  only below the caller's tier; `superadmin` may edit all tiers. PostgreSQL enforces this again.
- **Member updates:** `op_update_member` sends role, Linux account, active status, division, and generation
  together. Blank account/division/generation inputs send `null` and clear the corresponding field.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SSC_DB_REST_URL` | Yes | Base URL of the `ssc-db` PostgREST boundary (`https://` required; `http://` allowed only for `localhost` or `127.0.0.1`) |
| `SSC_DB_JWT_SECRET` | Yes | Base64url-encoded HS256 signing key (>= 32 decoded bytes, matching JWK `k` from `deploy/rotate-jwt.sh` / `/etc/ssc-db/jwt.jwks`) |
| `SSC_DB_JWT_KID` | No | JWT `kid` header for JWKS key rotation (e.g. `k1`, `k2`; omit when talking to plain-secret `dev/run.sh`) |
| `SSC_DB_FALLBACK_ADDRESSES` | No | More IP addresses of the same entrance, with commas between them. They are called only after every address of the host failed, and the certificate is checked for the host as usual. Empty by default. They can change without notice, so keep them out of the repository |
| `SSC_DB_SITE_KEY` | In prod | Sent as `X-SSC-Site-Key` to pass the `nginx` front-door check (omit for local `dev/run.sh`) |
| `SSC_DB_FILES_URL` | For files | The outer address of the same `nginx`, without a path. Browsers get the files of the records from it (`https://`, or `http://` for `localhost`) |
| `SSC_DB_FILES_KEY` | For files | The 64 letters of `/etc/ssc-db/nginx-files-key.map`. They sign the addresses of the files |
| `SSC_HELP_URL` | No | Where "문의와 제보" of my page opens: the Slack conversation with whoever answers for the site, `https://slack.com/app_redirect?channel=<user id>`. Without it the page only copies the form |

Without the two `FILES` variables the records screen shows its texts, and no file can be opened.

Google OAuth also requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Tests

```bash
# Pure unit + local mock HTTP server tests (no Docker required)
node --test tests/db-postgrest.test.mjs

# Whole portal pages of the built site, with a played database and a played Google (needs `npm run build`)
node --test tests/portal.test.mjs

# Dead, false and slow entrances, played by local TLS servers (needs openssl; Linux or Windows)
node --test tests/db-entrance.test.mjs

# Live integration against a disposable ssc-db stack (from an ssc-db clone)
bash /path/to/ssc-db/dev/run.sh node --test /path/to/ssc-website/tests/db-postgrest.test.mjs
```
