import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n";
import { useAuthMode } from "@/lib/auth-mode";
import { toast } from "sonner";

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
  const { mode, signInGoogle, enterDemo } = useAuthMode();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode === "firebase" || mode === "demo") {
      navigate({ to: "/dashboard" });
    }
  }, [mode, navigate]);

  async function handleGoogle() {
    setBusy(true);
    try {
      await signInGoogle();
      navigate({ to: "/dashboard" });
    } catch (error) {
      console.error("Google sign-in failed:", error);
      toast.error(t("googleSignInFailed"));
    } finally {
      setBusy(false);
    }
  }

  function handleDemo() {
    enterDemo();
    navigate({ to: "/dashboard" });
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
        <div className="m-auto w-full max-w-sm space-y-5">
          <div>
            <h1 className="text-2xl font-semibold">{t("signIn")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("signInGoogleHint")}</p>
          </div>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={handleGoogle}
          >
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
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            {t("or")}
            <div className="h-px flex-1 bg-border" />
          </div>
          <Button
            size="lg"
            className="w-full bg-accent text-accent-foreground hover:bg-accent/90"
            onClick={handleDemo}
          >
            <Play className="h-4 w-4" />
            {t("tryDemo")}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t("demoModeBanner")}</p>
        </div>
      </div>
    </div>
  );
}
