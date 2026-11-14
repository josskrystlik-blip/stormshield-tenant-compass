import { ShieldCheck } from "lucide-react";
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <span className="grid h-7 w-7 place-items-center rounded bg-accent text-accent-foreground">
        <ShieldCheck className="h-4 w-4" />
      </span>
      SEP Console
    </span>
  );
}
