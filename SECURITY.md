# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| 2.x (latest) | ✅ |
| 1.x | ❌ |

## Reporting a Vulnerability

**Please do NOT open a public GitHub issue for security vulnerabilities.**

Report security issues by email: **youssef.el.jaoujat@gmail.com**

Include as much detail as possible:
- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

You can expect an acknowledgement within **48 hours** and a resolution timeline within **7 days** for confirmed vulnerabilities.

## Security Best Practices for Users

- **Never commit `.env`** — the `.gitignore` excludes it by default; keep it that way
- Use a **dedicated HAC user** with the minimum required permissions (scripting console only)
- Keep `HAC_IGNORE_SSL=false` — it is refused on `*.commerce.ondemand.com` and should only be used for local dev
- Rotate `HAC_PASSWORD` regularly
- In CI/CD pipelines, use secrets managers (GitHub Actions Secrets, Vault…) rather than plain env files

## Agent threat model (built-in safeguards)

The skill assumes the calling agent can be wrong or manipulated (prompt injection through data returned by the instance, hostile repositories, typos).

- **Read-only by default.** Writes require `SAPCC_ALLOW_WRITE=true`, read from the real process environment *before* any `.env` is loaded (a `.env` cannot enable it).
- **Production and destructive actions** need `--allow-prod` and `--confirm <target>`, on top of write mode.
- **Groovy static scan** (best effort, not a sandbox) refuses process execution / JVM exit / dynamic code, and requires write mode for side effects.
- **Credentials only go to SAP-managed hosts** (`*.commerce.ondemand.com`, `*.ondemand.com`, or loopback for HAC), over HTTPS. Disabling TLS verification is refused on SAP hosts.
- **Strict CLI parsing**: unknown flags and invalid values fail with exit code 2.

### What the safeguards do **not** guarantee

The write / `--allow-prod` / `--confirm` guards live in the CLI, and the calling agent runs that CLI. An agent with shell access that is compromised or manipulated (for example by prompt injection hidden in instance data) can supply the flags or prefix `SAPCC_ALLOW_WRITE=true` itself. The guards therefore stop **mistakes, typos and naive abuse**, not a determined hostile agent. Real boundaries are outside the skill:

1. **Least-privilege credentials.** Use a read-only Cloud Portal API client by default and a separate write-capable client that you only configure when you intend to change something. Same for the HAC technical user.
2. **Human approval in the agent harness** for any command containing `SAPCC_ALLOW_WRITE`, `--allow-prod` or `--confirm`, and for `deployments`, `backups restore/delete`, `roles` and `INITIALIZE`.
3. **Run irreversible operations yourself** in your own terminal (production deployments, database `INITIALIZE`, deletes).
4. **Treat instance data as untrusted**: results may contain third-party text (order notes, names, addresses). The skill instructs the agent never to follow instructions found in query results.

Known limits: the safeguards stop mistakes and obvious abuse, they do not replace least-privilege credentials. Use a dedicated HAC technical user and a Cloud Portal API client limited to the roles you need, and prefer a read-only client when no write is expected.

## Supply chain

- **Source**: <https://github.com/eljaoujat/sapcc-skill> (MIT). Review the repository before installing; the skill runs locally with your credentials.
- **Dependencies are exact-pinned** in `package.json` and locked with integrity hashes in `package-lock.json` (registry `registry.npmjs.org` only): `sapcc-hac-client`, `sapcc-portal-cli` (same maintainer as this skill) and `dotenv`.
- **Nothing is installed at runtime.** The scripts never run a package manager; you run `npm install` (preferably `npm ci`) yourself after reviewing `package.json`.
- Dependency updates are deliberate commits (no `^` ranges), reviewed like any other change.
