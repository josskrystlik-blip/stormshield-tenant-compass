import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LangSwitch } from "@/components/LangSwitch";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Paramètres — SEP Console" },
      { name: "description", content: "Sécurité du compte, MFA et langue." },
      { property: "og:title", content: "Paramètres — SEP Console" },
      { property: "og:description", content: "Paramètres du compte SEP Console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { t } = useT();
  const [factors, setFactors] = useState<{ id: string; status: string }[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState({ current: "", next: "" });

  const load = () =>
    supabase.auth.mfa.listFactors().then(({ data }) => setFactors(data?.totp ?? []));
  useEffect(() => {
    load();
  }, []);

  async function start() {
    for (const f of factors.filter((f) => f.status !== "verified"))
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `SEP ${Date.now()}`,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!enroll) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code });
    if (error) {
      toast.error(error.message);
      return;
    }
    setEnroll(null);
    setCode("");
    toast.success(t("mfaEnabled"));
    load();
  }
  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({
      password: pw.next,
      current_password: pw.current,
    } as any);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPw({ current: "", next: "" });
    toast.success(t("saved"));
  }
  const verified = factors.filter((f) => f.status === "verified");

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">{t("settings")}</h1>
      <section className="rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("mfa")}</h2>
        {verified.length > 0 ? (
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm text-success">● {t("mfaEnabled")}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await supabase.auth.mfa.unenroll({ factorId: verified[0]!.id });
                load();
              }}
            >
              {t("disable")}
            </Button>
          </div>
        ) : enroll ? (
          <form onSubmit={verify} className="mt-3 space-y-3">
            <p className="text-sm text-muted-foreground">{t("mfaScan")}</p>
            <img src={enroll.qr} alt="QR" className="h-44 w-44 rounded border bg-card p-2" />
            <p className="font-mono text-xs text-muted-foreground">{enroll.secret}</p>
            <div className="flex gap-2">
              <Input
                inputMode="numeric"
                placeholder={t("code")}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-40 font-mono"
              />
              <Button>{t("verify")}</Button>
            </div>
          </form>
        ) : (
          <Button className="mt-3" onClick={start}>
            {t("mfaEnable")}
          </Button>
        )}
      </section>
      <section className="rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("password")}</h2>
        <form onSubmit={changePw} className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{t("password")}</Label>
            <Input
              type="password"
              required
              value={pw.current}
              onChange={(e) => setPw({ ...pw, current: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("newPassword")}</Label>
            <Input
              type="password"
              minLength={12}
              required
              value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
            />
          </div>
          <Button className="w-fit">{t("save")}</Button>
        </form>
      </section>
      <section className="flex items-center justify-between rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("language")}</h2>
        <LangSwitch />
      </section>
      <section className="rounded-lg border bg-card p-6">
        <h2 className="font-medium">{t("deploy")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("deployHelp")}</p>
      </section>
    </div>
  );
}
