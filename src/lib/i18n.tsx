import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "fr" | "en";

const dict = {
  fr: {
    appName: "SEP Console",
    tagline: "Administration multi-tenant du service de chiffrement Stormshield",
    heroText: "Opérez vos partenaires, clients et tenants de test depuis une seule console — en SaaS ou sur site.",
    signIn: "Se connecter", signOut: "Se déconnecter", email: "E-mail", password: "Mot de passe",
    partnerSignup: "Créer un compte partenaire", noAccount: "Pas encore de compte ?", partnerName: "Nom du partenaire", username: "Nom d’utilisateur",
    loginFailed: "E-mail ou mot de passe incorrect. Si vous n’avez pas de compte, créez un compte partenaire.",
    confirmSignup: "Vérifiez votre messagerie", confirmSignupText: "Si cette adresse peut être inscrite, un lien de confirmation vous a été envoyé. Confirmez votre e-mail avant de vous connecter. Si vous avez déjà un compte, connectez-vous ou réinitialisez votre mot de passe.",
    signupFailed: "Impossible de créer le compte. Vérifiez les champs et réessayez.", emailNotConfirmed: "Confirmez votre adresse e-mail avant de vous connecter.",
    forgot: "Mot de passe oublié ?", sendReset: "Envoyer le lien", resetSent: "Si ce compte existe, un e-mail a été envoyé.",
    setPassword: "Définir votre mot de passe", newPassword: "Nouveau mot de passe", save: "Enregistrer",
    continueGoogle: "Continuer avec Google", or: "ou", backToLogin: "Retour à la connexion", backToHome: "Retour à l’accueil",
    dashboard: "Tableau de bord", organizations: "Organisations", settings: "Paramètres", security: "Sécurité",
    partners: "Partenaires", customers: "Clients", tenants: "Tenants", demo: "Démo", test: "Test", production: "Production",
    platform: "Plateforme", partner: "Partenaire", customer: "Client",
    create: "Créer", cancel: "Annuler", name: "Nom", type: "Type", status: "Statut", actions: "Actions",
    createOrg: "Nouvelle organisation", adminEmail: "E-mail de l'administrateur", isTest: "Tenant de test",
    expiresIn: "Expire dans (jours)", created: "Organisation créée — invitation envoyée.",
    overview: "Vue d'ensemble", keys: "Clés", config: "Configuration", usage: "Consommation", siem: "SIEM",
    users: "Utilisateurs", audit: "Audit", module: "Module", algorithm: "Algorithme", versions: "Versions",
    newKey: "Nouvelle clé", rotate: "Nouvelle version", enable: "Activer", disable: "Désactiver",
    operations: "Opérations", last30: "30 derniers jours", failures: "Échecs", totalOps: "Opérations totales",
    byOperation: "Par opération", exportCsv: "Exporter CSV", destinations: "Destinations",
    addDestination: "Ajouter une destination", endpoint: "Point de terminaison", format: "Format",
    ingestUrl: "URL de collecte des logs (à renseigner dans export_url)", ingestToken: "Jeton de collecte",
    invite: "Inviter", role: "Rôle", admin: "Admin", operator: "Opérateur", viewer: "Lecteur", auditor: "Auditeur",
    mfa: "Authentification multi-facteurs", mfaEnable: "Activer la MFA (TOTP)", mfaEnabled: "MFA active",
    mfaScan: "Scannez ce QR code avec votre application d'authentification puis saisissez le code.",
    code: "Code", verify: "Vérifier", mfaRequired: "Imposer la MFA aux utilisateurs de cette organisation",
    mfaChallenge: "Vérification en deux étapes", apiMode: "Mode API", mock: "Simulé", live: "Réel",
    apiModeHelp: "Simulé : données locales fidèles à l'OpenAPI. Réel : appels à l'API Stormshield configurée.",
    language: "Langue", noData: "Aucune donnée", viewDemo: "Voir le tenant de démo", demoReadOnly: "Tenant de démo — lecture seule pour les partenaires.",
    expires: "Expire le", children: "Organisations rattachées", sepTenant: "ID tenant SEP",
    sendTest: "Tester", lastSent: "Dernier envoi", saved: "Enregistré", deploy: "Déploiement",
    deployHelp: "Cette console fonctionne en SaaS ou sur site (conteneur + Postgres).",
    welcome: "Bienvenue", noOrg: "Votre compte n'est rattaché à aucune organisation. Demandez une invitation à votre administrateur.",
    action: "Action", date: "Date", actor: "Auteur", enabledLbl: "Activé",
  },
  en: {
    appName: "SEP Console",
    tagline: "Multi-tenant administration for the Stormshield encryption service",
    heroText: "Run your partners, customers and test tenants from one console — SaaS or on-premises.",
    signIn: "Sign in", signOut: "Sign out", email: "Email", password: "Password",
    partnerSignup: "Create a partner account", noAccount: "No account yet?", partnerName: "Partner name", username: "Username",
    loginFailed: "Incorrect email or password. If you don’t have an account, create a partner account.",
    confirmSignup: "Check your email", confirmSignupText: "If this address can be registered, a confirmation link has been sent. Confirm your email before signing in. If you already have an account, sign in or reset your password.",
    signupFailed: "Unable to create the account. Check the fields and try again.", emailNotConfirmed: "Confirm your email address before signing in.",
    forgot: "Forgot password?", sendReset: "Send link", resetSent: "If this account exists, an email has been sent.",
    setPassword: "Set your password", newPassword: "New password", save: "Save",
    continueGoogle: "Continue with Google", or: "or", backToLogin: "Back to sign in", backToHome: "Back to home",
    dashboard: "Dashboard", organizations: "Organizations", settings: "Settings", security: "Security",
    partners: "Partners", customers: "Customers", tenants: "Tenants", demo: "Demo", test: "Test", production: "Production",
    platform: "Platform", partner: "Partner", customer: "Customer",
    create: "Create", cancel: "Cancel", name: "Name", type: "Type", status: "Status", actions: "Actions",
    createOrg: "New organization", adminEmail: "Administrator email", isTest: "Test tenant",
    expiresIn: "Expires in (days)", created: "Organization created — invitation sent.",
    overview: "Overview", keys: "Keys", config: "Configuration", usage: "Usage", siem: "SIEM",
    users: "Users", audit: "Audit", module: "Module", algorithm: "Algorithm", versions: "Versions",
    newKey: "New key", rotate: "New version", enable: "Enable", disable: "Disable",
    operations: "Operations", last30: "Last 30 days", failures: "Failures", totalOps: "Total operations",
    byOperation: "By operation", exportCsv: "Export CSV", destinations: "Destinations",
    addDestination: "Add destination", endpoint: "Endpoint", format: "Format",
    ingestUrl: "Log collection URL (set as export_url)", ingestToken: "Collection token",
    invite: "Invite", role: "Role", admin: "Admin", operator: "Operator", viewer: "Viewer", auditor: "Auditor",
    mfa: "Multi-factor authentication", mfaEnable: "Enable MFA (TOTP)", mfaEnabled: "MFA enabled",
    mfaScan: "Scan this QR code with your authenticator app, then enter the code.",
    code: "Code", verify: "Verify", mfaRequired: "Require MFA for users of this organization",
    mfaChallenge: "Two-step verification", apiMode: "API mode", mock: "Simulated", live: "Live",
    apiModeHelp: "Simulated: local data matching the OpenAPI. Live: calls the configured Stormshield API.",
    language: "Language", noData: "No data", viewDemo: "View demo tenant", demoReadOnly: "Demo tenant — read-only for partners.",
    expires: "Expires", children: "Child organizations", sepTenant: "SEP tenant ID",
    sendTest: "Test", lastSent: "Last sent", saved: "Saved", deploy: "Deployment",
    deployHelp: "This console runs as SaaS or on-premises (container + Postgres).",
    welcome: "Welcome", noOrg: "Your account is not linked to any organization. Ask your administrator for an invitation.",
    action: "Action", date: "Date", actor: "Actor", enabledLbl: "Enabled",
  },
} as const;

export type TKey = keyof typeof dict.fr;
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: TKey) => string };
const I18nCtx = createContext<Ctx>({ lang: "fr", setLang: () => {}, t: (k) => dict.fr[k] });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("fr");
  useEffect(() => {
    const s = localStorage.getItem("lang");
    if (s === "fr" || s === "en") setLangState(s);
    else if (!navigator.language.startsWith("fr")) setLangState("en");
  }, []);
  const setLang = (l: Lang) => { localStorage.setItem("lang", l); setLangState(l); };
  return <I18nCtx.Provider value={{ lang, setLang, t: (k) => dict[lang][k] }}>{children}</I18nCtx.Provider>;
}
export const useT = () => useContext(I18nCtx);
