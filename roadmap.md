# Roadmap
- [x] Self-service partner signup with email confirmation, partner name and username
- [ ] Verify signup through email confirmation and first signed-in partner view — requires a receiving email address; reserved test domains are rejected by auth
- [x] Phase 1: design, FR/EN, sign-in, invitations, MFA TOTP, org hierarchy & roles, mock mode, demo tenant
- [x] Phase 2: create partners/customers/test tenants, keys (create/rotate/enable), KAS/DKE/logs config
- [x] Phase 3: log collection endpoint, usage charts + CSV, SIEM destinations (webhook, Splunk HEC, Sentinel, CEF)
- [ ] Phase 4a: live API — waiting on Stormshield API URL + platform API key
- [ ] Phase 4b: company SSO (SAML/OIDC) — waiting on IdP details from user
- [ ] Phase 5: on-prem packaging (Docker + Postgres guide)
- [ ] Auto-expiry cleanup of test tenants
