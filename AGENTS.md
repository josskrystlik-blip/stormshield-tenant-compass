<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Architecture rules

- Business handler regression tests live in src/test with mocked I/O, and docs/tests-metier.md records the remaining real-integration checks; mocks must not be treated as proof of auth or PostgreSQL RLS enforcement.
- Keep on-prem instructions in docs/deploiement-on-prem.md with separate public build-time and private runtime templates; this prevents server secrets from entering browser bundles.
- Tenancy is a tree in `organizations` (platform > partner > customer); access is decided by `has_org_role` over ancestors, so a role on a parent applies to all descendants.
- Roles live only in `memberships`; invitations take priority, and confirmed self-service partner signups get a new isolated partner with a fixed admin membership via `handle_partner_signup`. Signup metadata never chooses a role or parent; public partner signups are excluded from platform bootstrap.
- Partner signup profile fields are captured once at account creation in protected `profiles`; provisioning on email confirmation is transactional and idempotent to prevent metadata edits or retries creating extra tenants.
- All Stormshield SEP API calls go through server functions in `src/lib/sep.functions.ts`; `api_mode` per org picks mock (DB mirror only) or live (`sep-live.server.ts`, creds from SEP_API_* secrets), and the DB mirror is always updated so the UI reads one source.
- Usage comes only from SEP log export: the authenticated collector normalizes KmaaS v2 JSON/NDJSON, atomically increments hourly `usage_counters`, and forwards raw logs in memory to SIEM; `usage_events` is deprecated. Expiring SHA-256 receipts deduplicate logs and domain business actions for 48 hours, preventing retries and correlated technical logs from inflating consumption without retaining log content.
- UI strings go through `src/lib/i18n.tsx` (FR/EN); never hardcode user-facing text in one language.
- SSO (Entra ID via Microsoft provider, Okta via the single custom OIDC provider) is bound per email domain in `sso_connections` on platform/partner orgs; `syncSsoMemberships` runs after SSO sign-in and only adds/removes memberships with `source='sso'`, so manual grants are never overwritten by IdP groups.
- CI/CD is split: `ci.yml` (PR only: lint, typecheck, coverage, build check), `cd.yml` (main: product archive + image), `release.yml` (tag: promote cd artefacts, no rebuild); keeps branch builds cheap and releases identical to what was tested.
- Desktop and mobile administration share navigation and permission-gated actions; keep platform organizations accessible so platform admins can manage their security and SSO settings.
- Installability uses a manifest and local icons only, without an app-shell service worker; administrative data and authentication must remain network-backed.
