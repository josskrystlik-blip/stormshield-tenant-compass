import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { signUpPartner } from "@/lib/partner-signup";
import { useServerFn } from "@tanstack/react-start";
import { syncSsoMemberships } from "@/lib/sso.functions";
import { ssoProviderOf } from "@/lib/sso-rules";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — SEP Console" },
      { name: "description", content: "Connectez-vous à la console d'administration SEP." },
      { property: "og:title", content: "Connexion — SEP Console" },
      { property: "og:description", content: "Accès sécurisé à la console Stormshield SEP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "forgot" | "signup" | "confirm">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [partnerName, setPartnerName] = useState("");
  const [username, setUsername] = useState("");
  const [loginError, setLoginError] = useState(false);

  const syncSso = useServerFn(syncSsoMemberships);
  async function enter() {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    if (ssoProviderOf(data.user.app_metadata?.provider as string | undefined)) {
      try {
        const r = await syncSso();
        if (r.linked && r.memberships === 0) toast.warning(t("ssoNoAccess"));
      } catch {
        /* sign-in still proceeds; memberships stay unchanged */
      }
    }
    navigate({ to: "/dashboard" });
  }

  useEffect(() => {
    void enter();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function microsoft() {
    const r = await lovable.auth.signInWithOAuth("microsoft", {
      redirect_uri: window.location.origin + "/auth",
    });
    if (r.error) toast.error(String(r.error.message ?? r.error));
    else if (!r.redirected) await enter();
  }

  async function okta() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "custom:app-oidc" as any,
      options: {
        redirectTo: window.location.origin + "/auth",
        scopes: "openid email profile groups",
      },
    });
    if (error) toast.error(error.message);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(false);
    setBusy(true);
    if (mode === "signup") {
      try {
        const { error } = await signUpPartner(
          { email, password, partnerName, username },
          window.location.origin,
        );
        if (error) {
          toast.error(t("signupFailed"));
          return;
        }
        setPassword("");
        setMode("confirm");
      } catch {
        toast.error(t("signupFailed"));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) {
        if (error.code === "email_not_confirmed") toast.error(t("emailNotConfirmed"));
        else setLoginError(true);
        return;
      }
      navigate({ to: "/dashboard" });
    } else {
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setBusy(false);
      toast.success(t("resetSent"));
    }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + "/auth",
    });
    if (r.error) toast.error(String(r.error.message ?? r.error));
    else if (!r.redirected) navigate({ to: "/dashboard" });
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden bg-hero p-10 text-sidebar-accent-foreground md:flex md:flex-col md:justify-between">
        <Logo />
        <p className="max-w-sm text-2xl font-medium leading-snug">{t("tagline")}</p>
        <p className="font-mono text-xs text-sidebar-foreground">
          SaaS · On-prem · OIDC/SAML · TOTP
        </p>
      </div>
      <div className="flex flex-col p-6">
        <div className="flex items-center justify-between gap-3 text-muted-foreground">
          <Button asChild variant="ghost" size="sm">
            <Link to="/">
              <ArrowLeft aria-hidden="true" />
              {t("backToHome")}
            </Link>
          </Button>
          <LangSwitch />
        </div>
        <div className="m-auto w-full max-w-sm">
          <h1 className="text-2xl font-semibold">
            {mode === "login"
              ? t("signIn")
              : mode === "signup"
                ? t("partnerSignup")
                : mode === "confirm"
                  ? t("confirmSignup")
                  : t("forgot")}
          </h1>
          {mode === "confirm" ? (
            <p role="status" className="mt-4 text-sm text-muted-foreground">
              {t("confirmSignupText")}
            </p>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              {mode === "signup" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="partner-name">{t("partnerName")}</Label>
                    <Input
                      id="partner-name"
                      required
                      maxLength={120}
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="username">{t("username")}</Label>
                    <Input
                      id="username"
                      autoComplete="nickname"
                      required
                      maxLength={80}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">{t("email")}</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {(mode === "login" || mode === "signup") && (
                <div className="space-y-1.5">
                  <Label htmlFor="pw">{t("password")}</Label>
                  <Input
                    id="pw"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={mode === "signup" ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}
              {loginError && (
                <p role="alert" className="text-sm text-destructive">
                  {t("loginFailed")}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {mode === "login"
                  ? t("signIn")
                  : mode === "signup"
                    ? t("partnerSignup")
                    : t("sendReset")}
              </Button>
            </form>
          )}
          {mode === "login" ? (
            <>
              <Button
                variant="link"
                className="mt-3 h-auto p-0"
                onClick={() => {
                  setLoginError(false);
                  setMode("forgot");
                }}
              >
                {t("forgot")}
              </Button>
              <div className="mt-4 text-sm text-muted-foreground">{t("noAccount")}</div>
              <Button
                variant="link"
                className="h-auto p-0"
                onClick={() => {
                  setLoginError(false);
                  setMode("signup");
                }}
              >
                {t("partnerSignup")}
              </Button>
              <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" />
                {t("or")}
                <div className="h-px flex-1 bg-border" />
              </div>
              <Button variant="outline" className="w-full" onClick={google}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                {t("continueGoogle")}
              </Button>
              <Button variant="outline" className="mt-2 w-full" onClick={microsoft}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <path fill="#F25022" d="M1 1h10v10H1z" />
                  <path fill="#7FBA00" d="M13 1h10v10H13z" />
                  <path fill="#00A4EF" d="M1 13h10v10H1z" />
                  <path fill="#FFB900" d="M13 13h10v10H13z" />
                </svg>
                {t("continueMicrosoft")}
              </Button>
              <Button variant="outline" className="mt-2 w-full" onClick={okta}>
                {t("continueOkta")}
              </Button>
            </>
          ) : (
            <Button variant="link" className="mt-3 h-auto p-0" onClick={() => setMode("login")}>
              {t("backToLogin")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
