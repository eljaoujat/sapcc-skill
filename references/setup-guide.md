# Setup guide — filling in `.env`

Companion to `scripts/setup.js`. Use it to **help the user** complete the configuration; never to fill secrets for them.

## Rules for the agent

1. **Check first, don't assume**: `node <skill-dir>/scripts/setup.js --json` (read-only). It never prints secret values.
2. **Never read or print `.env`** (`cat`, `sed`, `env | grep` are not needed): `setup.js` reports each variable as `ok` / `missing` / `placeholder`.
3. **Secrets are typed by the user into the file** (`HAC_PASSWORD`, `PORTAL_CLIENT_SECRET`). Do not ask the user to paste them in chat. Non-secret values (URLs, codes, usernames) may be given in chat; you can then write them in the file.
4. **Ask before `npm install`**: show the dependencies from `package.json`, get the user's OK, then install in the skill directory.
5. **Create the template only with consent**: `node <skill-dir>/scripts/setup.js --init` creates `.env` from `.env.example` (mode 600, never overwrites an existing file).
6. Re-run `setup.js` after each edit, then `--health-check`. Run commands from the directory that contains `.env`, or pass `--env-file <path>`.
7. Safety policy variables (`SAPCC_*`) are exported by the user in their shell, never in `.env`.

## Where to find each value

### HAC (`scripts/execute.js`)

| Variable | What to put | How to find it |
|---|---|---|
| `HAC_URL` | Base URL of the host that serves `/hac`, no trailing slash, no `/hac` suffix | `node scripts/portal.js endpoints list <environmentCode>` lists the URLs exposed by the environment. The HAC is not always on the same host as Backoffice (aspects such as `backoffice`, `admin`, `backgroundprocessing` differ); if `/hac/login` redirects to the site root or returns 404, you are on the wrong host or the endpoint restricts access (IP allowlist). |
| `HAC_USERNAME` | A dedicated technical user | Ask the SAP Commerce admin. Prefer a least-privilege account with the scripting role over the shared `admin`. |
| `HAC_PASSWORD` | Its password | Typed by the user in `.env` only. |

Quick manual check of a candidate host (status `200` = login page served):

```bash
curl -sS -o /dev/null -w "%{http_code}\n" "<HAC_URL>/hac/login"
```

Do not disable TLS verification (`-k`, `HAC_IGNORE_SSL`) on SAP-managed hosts; the skill refuses it anyway.

### Cloud Portal (`scripts/portal.js`)

| Variable | What to put | Notes |
|---|---|---|
| `PORTAL_SUBSCRIPTION_CODE` | CCv2 subscription code | Shown in the Cloud Portal for your subscription. |
| `PORTAL_TOKEN_ENDPOINT` | OAuth2 token URL | Template default is `https://ycloud.accounts.ondemand.com/oauth2/token`. |
| `PORTAL_CLIENT_ID` / `PORTAL_CLIENT_SECRET` | OAuth2 client credentials | Provided by the Cloud Portal administrator who created the API credentials. Secret typed by the user only. |
| `PORTAL_RESOURCE` | OAuth2 resource URN | Provided together with the client credentials. |
| `PORTAL_API_URL` | Optional | Defaults to `https://portalapi.commerce.ondemand.com/v2`. |

Portal and HAC are independent: you can configure only the one the user needs.

## Typical assisted flow

```
setup.js --json
  ├─ dependencies missing  → show package.json, ask OK → npm install (skill dir)
  ├─ .env missing          → ask consent → setup.js --init → tell the user which file to edit
  ├─ variables missing /   → list them (names only), explain where to find each (tables above),
  │  placeholder             let the user type secrets, optionally write non-secret values
  └─ all ok                → setup.js again → execute.js / portal.js --health-check
```

## Troubleshooting connection errors

| Message | Likely cause | Next step |
|---|---|---|
| `configuration incomplete: … (placeholder)` | Template values not replaced | Ask the user to fill them in; re-run `setup.js`. |
| `Impossible d'extraire le token CSRF` | `HAC_URL` does not serve `/hac/login` | `portal.js endpoints list <env>`; confirm the HAC host with the user; check IP allowlist. |
| `ENOTFOUND` / `ETIMEDOUT` / `ECONNREFUSED` | Wrong host, VPN/proxy, allowlist | Verify the host name and network access. |
| `401` / `403` / authentication failed | Wrong credentials or missing role | Ask the user to verify credentials and roles. |
