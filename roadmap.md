# Roadmap

- [x] Restore mobile administration navigation and actions; manifest-only PWA with local icons. Signed-in partner/customer screens verified at 390/320 px and desktop, 24 related tests passed; device installation requires publication and a real phone check.

- [x] Consolidate KmaaS log statistics per tenant over one UTC day; hourly counters, transient raw SIEM relay, 48 h deduplication; 110 tests and real authenticated collector-to-UI/CSV check, tenant isolation and write refusal verified.
- [ ] Validate export from a real KmaaS and authenticated SIEM — requires authorized KmaaS/SIEM endpoints; synthetic JSON/NDJSON flow tested.

- [x] Add executable business regression tests and document real-integration coverage gaps — 45 tests pass; GitHub workflow added locally
- [ ] Complete real business integration tests — requires isolated PostgreSQL/Auth test environment, receiving test email, SEP/SIEM test endpoints; collection endpoint now present and synthetic flow verified
- [x] Establish systematic Git PR delivery and versioned packages/releases — ci.yml/cd.yml/release.yml en place, PR #4 fusionnée, release v0.2.0 publiée
- [ ] Validate PostgreSQL-compatible on-prem installation, including authentication and data access — complete independent installation not tested yet
- [x] Document on-prem environment configuration and secure service startup
- [x] Self-service partner signup with email confirmation, partner name and username
- [ ] Verify signup through email confirmation and first signed-in partner view — requires a receiving email address; reserved test domains are rejected by auth
- [x] Code published to private GitHub repo `josskrystlik-blip/stormshield-tenant-compass` (one-off snapshot; continuous sync needs Git sync in Project settings → Git)
- [x] Phase 1: design, FR/EN, sign-in, invitations, MFA TOTP, org hierarchy & roles, mock mode, demo tenant
- [x] Phase 2: create partners/customers/test tenants, keys (create/rotate/enable), KAS/DKE/logs config
- [x] Phase 3: log collection endpoint, usage charts + CSV, SIEM destinations (webhook, Splunk HEC, Sentinel, CEF)
- [ ] Phase 4a: live API — waiting on Stormshield API URL + platform API key
- [x] Phase 4b: company SSO (SAML/OIDC) — waiting on IdP details from user (OIDC Entra ID + Okta, mapping groupes → rôles ; reste : saisie des identifiants IdP par l’utilisateur)
- [ ] Phase 5: on-prem packaging (Docker + Postgres guide)
- [x] Test tenant expiry: hourly suspension, 7-day warning, extend/convert (email warnings not yet — needs sending domain)
- [x] Tenant health tab (last log, SIEM status, 24 h silence)
- [x] Priorité 2: MFA héritée et bloquante, audit filtres + CSV + SIEM, rotation planifiée des clés, régénération clé d ingestion
- [x] SSO SAML/OIDC — attend les détails IdP (OIDC Entra ID + Okta, mapping groupes → rôles ; reste : saisie des identifiants IdP par l’utilisateur)
- [ ] Next proposals: quotas, monthly report, white-label, audit export, key rotation schedule, Syslog TLS
- [x] Industrialiser CI/CD (PR légère, produit après fusion)
