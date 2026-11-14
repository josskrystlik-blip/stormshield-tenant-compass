import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
export function OrgBadge({ org }: { org: { kind: string; is_demo: boolean; is_test: boolean } }) {
  const { t } = useT();
  if (org.is_demo)
    return <Badge className="bg-accent text-accent-foreground hover:bg-accent">{t("demo")}</Badge>;
  if (org.is_test)
    return (
      <Badge variant="outline" className="border-warning">
        {t("test")}
      </Badge>
    );
  return <Badge variant="secondary">{t(org.kind as any)}</Badge>;
}
