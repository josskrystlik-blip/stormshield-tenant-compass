import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { consoleMutations, consoleOrgsQuery, consoleSsoQuery } from "@/lib/console-api";
import type { ConsoleSsoMapping, OrgRole } from "@/lib/console-types";
import { useT } from "@/lib/i18n";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

export function SsoPanel({ orgId }: { orgId: string }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data } = useQuery(consoleSsoQuery(orgId));
  const conns = data?.connections ?? [];
  const allMappings = data?.mappings ?? [];
  const [provider, setProvider] = useState<"microsoft" | "okta">("microsoft");
  const [domain, setDomain] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["console", "sso", orgId] });

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t("ssoHelp")}</p>
      <form
        className="admin-form grid gap-3 rounded-lg border bg-card p-4 sm:flex sm:flex-wrap sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await consoleMutations.saveSsoConnection(orgId, provider, domain, true);
            setDomain("");
            toast.success(t("saved"));
            refresh();
          } catch (x) {
            err(x);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label>{t("ssoProvider")}</Label>
          <Select value={provider} onValueChange={(v) => setProvider(v as "microsoft" | "okta")}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="microsoft">Microsoft Entra ID</SelectItem>
              <SelectItem value="okta">Okta</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-48 flex-1 space-y-1.5">
          <Label htmlFor="sso-domain">{t("ssoDomain")}</Label>
          <Input
            id="sso-domain"
            required
            placeholder="entreprise.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
        </div>
        <Button type="submit">{t("ssoAdd")}</Button>
      </form>
      {conns.length === 0 && <p className="text-sm text-muted-foreground">{t("ssoNone")}</p>}
      {conns.map((c) => (
        <div key={c.id} className="space-y-4 rounded-lg border bg-card p-4">
          <div className="grid min-w-0 gap-3 sm:flex sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="break-all font-medium">
                {c.provider === "microsoft" ? "Microsoft Entra ID" : "Okta"} · @{c.email_domain}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Label htmlFor={`en-${c.id}`} className="text-sm">
                {t("enabled")}
              </Label>
              <Switch
                id={`en-${c.id}`}
                checked={c.enabled}
                onCheckedChange={async (v) => {
                  try {
                    await consoleMutations.saveSsoConnection(orgId, c.provider, c.email_domain, v);
                    refresh();
                  } catch (x) {
                    err(x);
                  }
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("delete")}
                onClick={async () => {
                  if (!window.confirm(t("ssoDeleteConfirm"))) return;
                  try {
                    await consoleMutations.deleteSsoConnection(orgId, c.id);
                    refresh();
                  } catch (x) {
                    err(x);
                  }
                }}
              >
                <Trash2 />
              </Button>
            </div>
          </div>
          <Mappings
            orgId={orgId}
            connectionId={c.id}
            rows={allMappings.filter((m) => m.connection_id === c.id)}
            onChanged={refresh}
          />
        </div>
      ))}
    </div>
  );
}

function Mappings({
  orgId,
  connectionId,
  rows,
  onChanged,
}: {
  orgId: string;
  connectionId: string;
  rows: ConsoleSsoMapping[];
  onChanged: () => void;
}) {
  const { t } = useT();
  const { data: orgs = [] } = useQuery(consoleOrgsQuery);
  const subtree = new Set([orgId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const o of orgs)
      if (o.parent_id && subtree.has(o.parent_id) && !subtree.has(o.id)) {
        subtree.add(o.id);
        grew = true;
      }
  }
  const targets = orgs.filter((o) => subtree.has(o.id));
  const name = (id: string) => orgs.find((o) => o.id === id)?.name ?? id;
  const [f, setF] = useState<{ group: string; target: string; role: OrgRole }>({
    group: "",
    target: orgId,
    role: "viewer",
  });

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{t("ssoMappings")}</h3>
      <form
        className="admin-form grid gap-3 sm:flex sm:flex-wrap sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await consoleMutations.saveSsoMapping(orgId, connectionId, f.group, f.target, f.role);
            setF({ ...f, group: "" });
            onChanged();
          } catch (x) {
            err(x);
          }
        }}
      >
        <div className="min-w-40 flex-1 space-y-1">
          <Label htmlFor={`g-${connectionId}`} className="text-xs">
            {t("ssoGroup")}
          </Label>
          <Input
            id={`g-${connectionId}`}
            required
            maxLength={200}
            value={f.group}
            onChange={(e) => setF({ ...f, group: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{t("organizations")}</Label>
          <Select value={f.target} onValueChange={(v) => setF({ ...f, target: v })}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {targets.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{t("role")}</Label>
          <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as OrgRole })}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["admin", "operator", "auditor", "viewer"] as OrgRole[]).map((r) => (
                <SelectItem key={r} value={r}>
                  {t(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          {t("ssoAddMapping")}
        </Button>
      </form>
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("ssoGroup")}</TableHead>
                <TableHead>{t("organizations")}</TableHead>
                <TableHead>{t("role")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.group_name}</TableCell>
                  <TableCell>{name(r.target_org_id)}</TableCell>
                  <TableCell>{t(r.role)}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("delete")}
                      onClick={async () => {
                        try {
                          await consoleMutations.deleteSsoMapping(orgId, r.id);
                          onChanged();
                        } catch (x) {
                          err(x);
                        }
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
