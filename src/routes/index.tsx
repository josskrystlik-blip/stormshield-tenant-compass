import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { LangSwitch } from "@/components/LangSwitch";
import { useT } from "@/lib/i18n";
import { useAuthMode } from "@/lib/auth-mode";
import { Building2, KeyRound, Activity, ShieldCheck, Play } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SEP Console — Administration multi-tenant Stormshield" },
      {
        name: "description",
        content:
          "Gérez partenaires, clients et tenants de test du service de chiffrement Stormshield, en SaaS ou sur site.",
      },
      { property: "og:title", content: "SEP Console — Administration multi-tenant Stormshield" },
      {
        property: "og:description",
        content: "Partenaires, tenants, clés, consommation et SIEM depuis une seule console.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const { enterDemo } = useAuthMode();
  const features =
    lang === "fr"
      ? [
          [Building2, "Multi-tenant", "Plateforme, partenaires, clients, démo et tests."],
          [KeyRound, "Clés & modules", "KAS, DKE, crypto : création et rotation."],
          [Activity, "Consommation & SIEM", "Collecte des logs et transfert vers votre SIEM."],
          [ShieldCheck, "Accès durcis", "Rôles, SSO, MFA TOTP."],
        ]
      : [
          [Building2, "Multi-tenant", "Platform, partners, customers, demo and test."],
          [KeyRound, "Keys & modules", "KAS, DKE, crypto: create and rotate."],
          [Activity, "Usage & SIEM", "Log collection and SIEM forwarding."],
          [ShieldCheck, "Hardened access", "Roles, SSO, TOTP MFA."],
        ];
  return (
    <div className="min-h-screen bg-hero text-sidebar-foreground">
      <div className="grid-lines min-h-screen">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-sidebar-accent-foreground">
          <Logo />
          <div className="flex items-center gap-3">
            <LangSwitch />
            <Button asChild variant="secondary" size="sm">
              <Link to="/auth">{t("signIn")}</Link>
            </Button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 pb-24 pt-20">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-sidebar-primary">
            Stormshield Encryption Platform
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight text-sidebar-accent-foreground md:text-6xl">
            {t("tagline")}
          </h1>
          <p className="mt-6 max-w-2xl text-lg">{t("heroText")}</p>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Button
              asChild
              size="lg"
              className="bg-accent text-accent-foreground hover:bg-accent/90"
            >
              <Link to="/auth">{t("signIn")}</Link>
            </Button>
            <Button
              size="lg"
              variant="secondary"
              onClick={() => {
                enterDemo();
                navigate({ to: "/dashboard" });
              }}
            >
              <Play className="h-4 w-4" />
              {t("tryDemo")}
            </Button>
          </div>
          <div className="mt-24 grid gap-px overflow-hidden rounded-lg border border-sidebar-border bg-sidebar-border md:grid-cols-4">
            {features.map(([Icon, title, desc]: any) => (
              <div key={title} className="bg-sidebar p-6">
                <Icon className="h-5 w-5 text-sidebar-primary" />
                <h3 className="mt-4 font-medium text-sidebar-accent-foreground">{title}</h3>
                <p className="mt-1 text-sm">{desc}</p>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
