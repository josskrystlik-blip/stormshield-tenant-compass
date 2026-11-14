import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";

export function MfaChallenge({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const [code, setCode] = useState("");
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp.find((f) => f.status === "verified");
    if (!factor) return onDone();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) {
      toast.error(error.message);
      return;
    }
    onDone();
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={verify} className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-8">
        <Logo />
        <h1 className="text-xl font-semibold">{t("mfaChallenge")}</h1>
        <Input
          inputMode="numeric"
          autoFocus
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono tracking-widest"
        />
        <Button className="w-full">{t("verify")}</Button>
      </form>
    </div>
  );
}
