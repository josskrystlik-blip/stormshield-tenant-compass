import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Définir le mot de passe — SEP Console" },
      {
        name: "description",
        content: "Choisissez votre mot de passe pour accéder à la console SEP.",
      },
      { property: "og:title", content: "Définir le mot de passe — SEP Console" },
      { property: "og:description", content: "Activation de compte SEP Console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPage,
});

function ResetPage() {
  const { t } = useT();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 12) {
      toast.error("12+");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("saved"));
    navigate({ to: "/dashboard" });
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-8">
        <Logo />
        <h1 className="text-xl font-semibold">{t("setPassword")}</h1>
        <div className="space-y-1.5">
          <Label htmlFor="pw">{t("newPassword")} (min. 12)</Label>
          <Input
            id="pw"
            type="password"
            minLength={12}
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        <Button className="w-full" disabled={busy}>
          {t("save")}
        </Button>
      </form>
    </div>
  );
}
