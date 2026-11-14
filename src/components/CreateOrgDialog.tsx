import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createOrganization } from "@/lib/sep.functions";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { Plus } from "lucide-react";

export function CreateOrgDialog({
  parents,
}: {
  parents: { id: string; name: string; kind: string }[];
}) {
  const { t } = useT();
  const qc = useQueryClient();
  const create = useServerFn(createOrganization);
  const [open, setOpen] = useState(false);
  const [parentId, setParentId] = useState(parents[0]?.id ?? "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [isTest, setIsTest] = useState(false);
  const [days, setDays] = useState(30);
  const [apiMode, setApiMode] = useState<"mock" | "live">("mock");
  const [busy, setBusy] = useState(false);
  const parent = parents.find((p) => p.id === parentId);
  const kind = parent?.kind === "platform" ? "partner" : "customer";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await create({
        data: {
          parentId,
          name,
          kind,
          adminEmail: email,
          isTest: kind === "customer" && isTest,
          expiresDays: days,
          apiMode,
          origin: window.location.origin,
        },
      });
      toast.success(t("created"));
      qc.invalidateQueries({ queryKey: ["orgs"] });
      setOpen(false);
      setName("");
      setEmail("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  }

  if (!parents.length) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" />
          {t("createOrg")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("createOrg")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>
              {t("partner")} / {t("platform")}
            </Label>
            <Select value={parentId} onValueChange={setParentId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {parents.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({t(p.kind as any)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              → {t("type")}: <b>{t(kind)}</b>
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>{t("name")}</Label>
            <Input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t("adminEmail")}</Label>
            <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {kind === "customer" && (
            <>
              <div className="flex items-center justify-between">
                <Label>{t("isTest")}</Label>
                <Switch checked={isTest} onCheckedChange={setIsTest} />
              </div>
              {isTest && (
                <div className="space-y-1.5">
                  <Label>{t("expiresIn")}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>{t("apiMode")}</Label>
                <Select value={apiMode} onValueChange={(v) => setApiMode(v as any)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mock">{t("mock")}</SelectItem>
                    <SelectItem value="live">{t("live")}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t("apiModeHelp")}</p>
              </div>
            </>
          )}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
