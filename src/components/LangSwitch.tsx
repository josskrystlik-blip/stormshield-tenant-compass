import { useT } from "@/lib/i18n";
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useT();
  return (
    <div
      className={`inline-flex rounded-md border border-current/20 text-xs font-mono ${className}`}
    >
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`px-2 py-1 uppercase ${lang === l ? "bg-accent text-accent-foreground" : "opacity-70"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
