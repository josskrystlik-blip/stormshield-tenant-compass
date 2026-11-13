import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { auditQuery, confQuery, keysQuery, meQuery, membersQuery, orgQuery, orgsQuery, siemQuery } from "@/lib/queries";
import { createKey, inviteUser, saveModuleConfig, testSiemDestination, updateKey } from "@/lib/sep.functions";
import { useT } from "@/lib/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OrgBadge } from "@/components/OrgBadge";
import { UsagePanel } from "@/components/UsagePanel";
import { CreateOrgDialog } from "@/components/CreateOrgDialog";
import { toast } from "sonner";
import { Copy, RotateCw } from "lucide-react";

export const Route = createFileRoute("/_authenticated/orgs/$orgId")({
  head: () => ({ meta: [{ title: "Organisation — SEP Console" }, { name: "description", content: "Détail d'une organisation : clés, configuration, consommation, SIEM." }, { property: "og:title", content: "Organisation — SEP Console" }, { property: "og:description", content: "Détail d'organisation SEP." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: OrgPage,
});

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

function useRights(orgId: string) {
  const { data: me } = useQuery(meQuery);
  const { data: orgs = [] } = useQuery(orgsQuery);
  const byId = new Map(orgs.map((o) => [o.id, o]));
  const chain: string[] = [];
  for (let id: string | null | undefined = orgId; id; id = byId.get(id)?.parent_id) chain.push(id);
  const roles = me?.memberships.filter((m) => chain.includes(m.org_id)).map((m) => m.role) ?? [];
  return { admin: roles.includes("admin"), manage: roles.includes("admin") || roles.includes("operator"), auditor: roles.includes("admin") || roles.includes("auditor") };
}

function OrgPage() {
  const { orgId } = Route.useParams();
  const { t } = useT();
  const { data: org } = useQuery(orgQuery(orgId));
  const { data: orgs = [] } = useQuery(orgsQuery);
  const rights = useRights(orgId);
  if (!org) return null;
  const children = orgs.filter((o) => o.parent_id === org.id);
  const isCustomer = org.kind === "customer";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold">{org.name}</h1><OrgBadge org={org} /></div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">{org.sep_tenant_id ? `${t("sepTenant")}: ${org.sep_tenant_id}` : org.id}{org.expires_at && ` · ${t("expires")} ${new Date(org.expires_at).toLocaleDateString()}`}</p>
        </div>
        {!isCustomer && rights.admin && <CreateOrgDialog parents={[{ id: org.id, name: org.name, kind: org.kind }]} />}
      </div>
      {org.is_demo && !rights.manage && <div className="rounded border border-accent bg-accent/10 px-4 py-2 text-sm">{t("demoReadOnly")}</div>}
      <Tabs defaultValue={isCustomer ? "keys" : "children"}>
        <TabsList className="flex-wrap">
          {!isCustomer && <TabsTrigger value="children">{t("children")}</TabsTrigger>}
          {isCustomer && <TabsTrigger value="keys">{t("keys")}</TabsTrigger>}
          {isCustomer && <TabsTrigger value="config">{t("config")}</TabsTrigger>}
          <TabsTrigger value="usage">{t("usage")}</TabsTrigger>
          {isCustomer && <TabsTrigger value="siem">{t("siem")}</TabsTrigger>}
          <TabsTrigger value="users">{t("users")}</TabsTrigger>
          {rights.auditor && <TabsTrigger value="audit">{t("audit")}</TabsTrigger>}
          {rights.admin && <TabsTrigger value="security">{t("security")}</TabsTrigger>}
        </TabsList>
        {!isCustomer && <TabsContent value="children"><Children list={children} /></TabsContent>}
        {isCustomer && <TabsContent value="keys"><Keys orgId={orgId} canManage={rights.manage} /></TabsContent>}
        {isCustomer && <TabsContent value="config"><Config orgId={orgId} canManage={rights.manage} /></TabsContent>}
        <TabsContent value="usage"><UsagePanel orgIds={isCustomer ? [orgId] : descendants(orgs, orgId)} /></TabsContent>
        {isCustomer && <TabsContent value="siem"><Siem orgId={orgId} canManage={rights.manage} /></TabsContent>}
        <TabsContent value="users"><Users orgId={orgId} isAdmin={rights.admin} /></TabsContent>
        {rights.auditor && <TabsContent value="audit"><Audit orgId={orgId} /></TabsContent>}
        {rights.admin && <TabsContent value="security"><OrgSecurity org={org} /></TabsContent>}
      </Tabs>
    </div>
  );
}

function descendants(orgs: { id: string; parent_id: string | null; kind: string }[], root: string) {
  const out: string[] = []; const stack = [root];
  while (stack.length) { const id = stack.pop()!; for (const o of orgs) if (o.parent_id === id) { stack.push(o.id); if (o.kind === "customer") out.push(o.id); } }
  return out;
}

function Children({ list }: { list: any[] }) {
  const { t } = useT();
  if (!list.length) return <p className="py-6 text-sm text-muted-foreground">{t("noData")}</p>;
  return (
    <div className="rounded-lg border bg-card"><Table>
      <TableHeader><TableRow><TableHead>{t("name")}</TableHead><TableHead>{t("type")}</TableHead><TableHead>{t("status")}</TableHead></TableRow></TableHeader>
      <TableBody>{list.map((o) => (
        <TableRow key={o.id}><TableCell><Link to="/orgs/$orgId" params={{ orgId: o.id }} className="font-medium text-primary hover:underline">{o.name}</Link></TableCell><TableCell><OrgBadge org={o} /></TableCell><TableCell className="text-sm">{o.status}</TableCell></TableRow>
      ))}</TableBody>
    </Table></div>
  );
}

function Keys({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data: keys = [] } = useQuery(keysQuery(orgId));
  const doCreate = useServerFn(createKey);
  const doUpdate = useServerFn(updateKey);
  const [form, setForm] = useState({ module: "kas", displayName: "", algorithm: "RSA-OAEP", length: 2048 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["keys", orgId] });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try { await doCreate({ data: { orgId, ...form, usages: ["encrypt", "decrypt"] } }); setForm({ ...form, displayName: "" }); refresh(); } catch (x) { err(x); }
  }
  async function act(keyId: string, action: "rotate" | "enable" | "disable") {
    try { await doUpdate({ data: { orgId, keyId, action } }); refresh(); } catch (x) { err(x); }
  }
  return (
    <div className="space-y-4">
      {canManage && (
        <form onSubmit={create} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="space-y-1"><Label>{t("module")}</Label>
            <Select value={form.module} onValueChange={(v) => setForm({ ...form, module: v })}><SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{["kas", "dke", "crypto"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <div className="flex-1 space-y-1"><Label>{t("name")}</Label><Input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
          <div className="space-y-1"><Label>{t("algorithm")}</Label>
            <Select value={form.algorithm} onValueChange={(v) => setForm({ ...form, algorithm: v, length: v === "AES-GCM" ? 256 : 2048 })}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>{["RSA-OAEP", "AES-GCM", "ECDSA"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <Button type="submit">{t("newKey")}</Button>
        </form>
      )}
      <div className="rounded-lg border bg-card"><Table>
        <TableHeader><TableRow><TableHead>{t("name")}</TableHead><TableHead>{t("module")}</TableHead><TableHead>{t("algorithm")}</TableHead><TableHead>{t("versions")}</TableHead><TableHead>{t("status")}</TableHead>{canManage && <TableHead className="text-right">{t("actions")}</TableHead>}</TableRow></TableHeader>
        <TableBody>{keys.map((k) => (
          <TableRow key={k.id}>
            <TableCell className="font-medium">{k.display_name}</TableCell>
            <TableCell className="font-mono text-xs">{k.module}</TableCell>
            <TableCell className="font-mono text-xs">{k.algorithm}{k.key_length ? `-${k.key_length}` : ""}</TableCell>
            <TableCell className="font-mono">v{k.version_count}</TableCell>
            <TableCell><Badge variant={k.status === "active" ? "default" : "secondary"}>{k.status}</Badge></TableCell>
            {canManage && <TableCell className="space-x-2 text-right">
              <Button size="sm" variant="outline" onClick={() => act(k.id, "rotate")}><RotateCw className="h-3.5 w-3.5" />{t("rotate")}</Button>
              <Button size="sm" variant="ghost" onClick={() => act(k.id, k.status === "active" ? "disable" : "enable")}>{k.status === "active" ? t("disable") : t("enable")}</Button>
            </TableCell>}
          </TableRow>))}
          {keys.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">{t("noData")}</TableCell></TableRow>}
        </TableBody>
      </Table></div>
    </div>
  );
}

function Config({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { data: ingestToken = "" } = useQuery({ queryKey: ["ingest-token", orgId], enabled: canManage, queryFn: async () => (await supabase.rpc("get_ingest_token", { _org: orgId })).data ?? "" });
  const { t } = useT();
  const qc = useQueryClient();
  const { data: confs = [] } = useQuery(confQuery(orgId));
  const save = useServerFn(saveModuleConfig);
  const ingestUrl = typeof window !== "undefined" ? `${window.location.origin}/api/public/logs/ingest/${orgId}` : "";
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <div><Label>{t("ingestUrl")}</Label><CopyField value={ingestUrl} /></div>
        {canManage && <div><Label>{t("ingestToken")} (Bearer / Basic password)</Label><CopyField value={ingestToken} secret /></div>}
      </div>
      {(["kas", "dke", "logs"] as const).map((m) => (
        <ConfEditor key={m} module={m} initial={confs.find((c) => c.module === m)?.config ?? {}} disabled={!canManage}
          onSave={async (config) => { try { await save({ data: { orgId, module: m, config } }); toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["conf", orgId] }); } catch (x) { err(x); } }} />
      ))}
    </div>
  );
}

function ConfEditor({ module, initial, disabled, onSave }: { module: string; initial: unknown; disabled: boolean; onSave: (c: Record<string, unknown>) => void }) {
  const { t } = useT();
  const [text, setText] = useState(JSON.stringify(initial, null, 2));
  useEffect(() => setText(JSON.stringify(initial, null, 2)), [initial]);
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2 flex items-center justify-between"><h3 className="font-mono text-sm font-medium">admin/{module}/conf</h3>
        {!disabled && <Button size="sm" onClick={() => { try { onSave(JSON.parse(text)); } catch { toast.error("JSON"); } }}>{t("save")}</Button>}</div>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} rows={6} className="font-mono text-xs" />
    </div>
  );
}

function CopyField({ value, secret = false }: { value: string; secret?: boolean }) {
  const [show, setShow] = useState(!secret);
  return (
    <div className="mt-1 flex gap-2">
      <Input readOnly value={show ? value : "•".repeat(24)} onFocus={() => setShow(true)} className="font-mono text-xs" />
      <Button type="button" size="icon" variant="outline" aria-label="Copy" onClick={() => { navigator.clipboard.writeText(value); toast.success("OK"); }}><Copy className="h-4 w-4" /></Button>
    </div>
  );
}

function Siem({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data: dests = [] } = useQuery(siemQuery(orgId));
  const test = useServerFn(testSiemDestination);
  const [f, setF] = useState({ name: "", kind: "webhook", endpoint: "", format: "json" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["siem", orgId] });
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!/^https:\/\//.test(f.endpoint)) { toast.error("https://"); return; }
    const { error } = await supabase.from("siem_destinations").insert({ org_id: orgId, ...f });
    if (error) { err(error); return; }
    setF({ ...f, name: "", endpoint: "" }); refresh();
  }
  return (
    <div className="space-y-4">
      {canManage && (
        <form onSubmit={add} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="space-y-1"><Label>{t("name")}</Label><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>{t("type")}</Label>
            <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="webhook">Webhook HTTPS</SelectItem><SelectItem value="splunk_hec">Splunk HEC</SelectItem><SelectItem value="sentinel">Microsoft Sentinel</SelectItem><SelectItem value="syslog_http">Syslog (HTTP relay)</SelectItem></SelectContent></Select></div>
          <div className="flex-1 space-y-1"><Label>{t("endpoint")}</Label><Input required placeholder="https://" value={f.endpoint} onChange={(e) => setF({ ...f, endpoint: e.target.value })} /></div>
          <div className="space-y-1"><Label>{t("format")}</Label>
            <Select value={f.format} onValueChange={(v) => setF({ ...f, format: v })}><SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="json">JSON</SelectItem><SelectItem value="cef">CEF</SelectItem></SelectContent></Select></div>
          <Button type="submit">{t("addDestination")}</Button>
        </form>
      )}
      <div className="rounded-lg border bg-card"><Table>
        <TableHeader><TableRow><TableHead>{t("name")}</TableHead><TableHead>{t("type")}</TableHead><TableHead>{t("endpoint")}</TableHead><TableHead>{t("lastSent")}</TableHead><TableHead>{t("enabledLbl")}</TableHead>{canManage && <TableHead />}</TableRow></TableHeader>
        <TableBody>{dests.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="font-medium">{d.name}</TableCell>
            <TableCell className="font-mono text-xs">{d.kind} · {d.format}</TableCell>
            <TableCell className="max-w-xs truncate font-mono text-xs">{d.endpoint}</TableCell>
            <TableCell className="text-xs">{d.last_sent_at ? new Date(d.last_sent_at).toLocaleString() : "—"} {d.last_status && <Badge variant={d.last_status === "ok" ? "default" : "destructive"}>{d.last_status}</Badge>}</TableCell>
            <TableCell><Switch checked={d.enabled} disabled={!canManage} onCheckedChange={async (v) => { await supabase.from("siem_destinations").update({ enabled: v }).eq("id", d.id); refresh(); }} /></TableCell>
            {canManage && <TableCell className="text-right"><Button size="sm" variant="outline" onClick={async () => { try { const r = await test({ data: { destId: d.id } }); toast(r.status); refresh(); } catch (x) { err(x); } }}>{t("sendTest")}</Button></TableCell>}
          </TableRow>))}
          {dests.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">{t("noData")}</TableCell></TableRow>}
        </TableBody>
      </Table></div>
    </div>
  );
}

function Users({ orgId, isAdmin }: { orgId: string; isAdmin: boolean }) {
  const { t } = useT();
  const qc = useQueryClient();
  const { data } = useQuery(membersQuery(orgId));
  const invite = useServerFn(inviteUser);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "operator" | "viewer" | "auditor">("viewer");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await invite({ data: { orgId, email, role, origin: window.location.origin } }); setEmail(""); toast.success(t("created")); qc.invalidateQueries({ queryKey: ["members", orgId] }); } catch (x) { err(x); }
  }
  const roles = ["admin", "operator", "viewer", "auditor"] as const;
  return (
    <div className="space-y-4">
      {isAdmin && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="flex-1 space-y-1"><Label>{t("email")}</Label><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-1"><Label>{t("role")}</Label>
            <Select value={role} onValueChange={(v) => setRole(v as any)}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{roles.map((r) => <SelectItem key={r} value={r}>{t(r)}</SelectItem>)}</SelectContent></Select></div>
          <Button type="submit">{t("invite")}</Button>
        </form>
      )}
      <div className="rounded-lg border bg-card"><Table>
        <TableHeader><TableRow><TableHead>{t("email")}</TableHead><TableHead>{t("role")}</TableHead><TableHead>{t("status")}</TableHead></TableRow></TableHeader>
        <TableBody>
          {data?.members.map((m) => (
            <TableRow key={m.id}><TableCell>{m.email ?? m.user_id}</TableCell>
              <TableCell>{isAdmin ? (
                <Select value={m.role} onValueChange={async (v) => { await supabase.from("memberships").update({ role: v as any }).eq("id", m.id); qc.invalidateQueries({ queryKey: ["members", orgId] }); }}>
                  <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger><SelectContent>{roles.map((r) => <SelectItem key={r} value={r}>{t(r)}</SelectItem>)}</SelectContent></Select>
              ) : t(m.role)}</TableCell>
              <TableCell><Badge>active</Badge></TableCell></TableRow>))}
          {data?.invitations.map((i) => (
            <TableRow key={i.id}><TableCell>{i.email}</TableCell><TableCell>{t(i.role)}</TableCell><TableCell><Badge variant="outline">invited</Badge></TableCell></TableRow>))}
        </TableBody>
      </Table></div>
    </div>
  );
}

function Audit({ orgId }: { orgId: string }) {
  const { t } = useT();
  const { data = [] } = useQuery(auditQuery(orgId));
  return (
    <div className="rounded-lg border bg-card"><Table>
      <TableHeader><TableRow><TableHead>{t("date")}</TableHead><TableHead>{t("actor")}</TableHead><TableHead>{t("action")}</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
      <TableBody>{data.map((a) => (
        <TableRow key={a.id}><TableCell className="whitespace-nowrap text-xs">{new Date(a.created_at).toLocaleString()}</TableCell><TableCell className="text-sm">{a.actor_email}</TableCell><TableCell className="font-mono text-xs">{a.action}</TableCell><TableCell className="max-w-md truncate font-mono text-xs">{JSON.stringify(a.details)}</TableCell></TableRow>))}
        {data.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">{t("noData")}</TableCell></TableRow>}
      </TableBody>
    </Table></div>
  );
}

function OrgSecurity({ org }: { org: any }) {
  const { t } = useT();
  const qc = useQueryClient();
  async function patch(p: Record<string, unknown>) {
    const { error } = await supabase.from("organizations").update(p as any).eq("id", org.id);
    if (error) { err(error); return; }
    toast.success(t("saved")); qc.invalidateQueries({ queryKey: ["org", org.id] }); qc.invalidateQueries({ queryKey: ["orgs"] });
  }
  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between"><Label>{t("mfaRequired")}</Label><Switch checked={org.mfa_required} onCheckedChange={(v) => patch({ mfa_required: v })} /></div>
      {org.kind === "customer" && (
        <div className="flex items-center justify-between"><div><Label>{t("apiMode")}</Label><p className="text-xs text-muted-foreground">{t("apiModeHelp")}</p></div>
          <Select value={org.api_mode} onValueChange={(v) => patch({ api_mode: v })}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="mock">{t("mock")}</SelectItem><SelectItem value="live">{t("live")}</SelectItem></SelectContent></Select></div>
      )}
    </div>
  );
}
