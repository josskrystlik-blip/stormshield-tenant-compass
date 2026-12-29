import { useQuery } from "@tanstack/react-query";
import { geoNaturalEarth1, geoPath, geoGraticule10 } from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { useMemo, useState } from "react";
import { Globe2, Pause, Play, ShieldCheck } from "lucide-react";
import { consoleGeoUsageQuery } from "@/lib/console-api";
import {
  COUNTRY_META,
  flowSeverity,
  getCountryFlag,
  getCountryLabel,
  SEP_HUB,
  summarizeGeoCounters,
  type GeoFlow,
} from "@/lib/geo-origins";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

const MAP_W = 860;
const MAP_H = 420;

const SEVERITY_STYLE = {
  ok: { stroke: "#2dd4bf", glow: "#2dd4bf", dot: "#5eead4", badge: "text-emerald-300" },
  warning: { stroke: "#fb923c", glow: "#f97316", dot: "#fdba74", badge: "text-amber-300" },
  high: { stroke: "#f87171", glow: "#ef4444", dot: "#fca5a5", badge: "text-rose-300" },
} as const;

type AtlasTopology = Parameters<typeof feature>[0];
type AtlasObjects = Parameters<typeof feature>[1];

const PROJECTION = geoNaturalEarth1()
  .scale(158)
  .translate([MAP_W / 2 - 12, MAP_H / 2 + 24]);
const PATH_GEN = geoPath(PROJECTION);
const GRATICULE_PATH = PATH_GEN(geoGraticule10()) ?? "";

const COUNTRIES_GEO = feature(
  worldAtlas as unknown as AtlasTopology,
  (worldAtlas as unknown as { objects: { countries: AtlasObjects } }).objects.countries,
);
const COUNTRY_PATHS: { id: string; d: string }[] = (
  "features" in COUNTRIES_GEO ? COUNTRIES_GEO.features : [COUNTRIES_GEO]
)
  .map((f, idx) => ({
    id: String(f.id ?? idx),
    d: PATH_GEN(f) ?? "",
  }))
  .filter((x) => x.d.length > 0);

const HUB_POINT = PROJECTION([SEP_HUB.lon, SEP_HUB.lat]) ?? [MAP_W / 2, MAP_H / 2];

function buildArcPath(from: [number, number], to: [number, number]): string {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dist = Math.hypot(dx, dy);
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  // Lift arc gracefully northward for transatlantic/long-haul curves
  const lift = Math.min(115, Math.max(24, dist * 0.28));
  const cx = mx - dy * 0.06;
  const cy = Math.max(18, my - lift);
  return `M ${from[0].toFixed(1)} ${from[1].toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to[0].toFixed(1)} ${to[1].toFixed(1)}`;
}

export function GeoFlowMap({
  orgIds,
  customers = [],
  scopeLabel,
  compact = false,
}: {
  orgIds: string[];
  customers?: { id: string; name: string }[];
  scopeLabel?: string;
  compact?: boolean;
}) {
  const { t, lang } = useT();
  const [days, setDays] = useState<1 | 7 | 30>(30);
  const [playing, setPlaying] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string>("all");

  const validCustomerId =
    customerId !== "all" && customers.some((c) => c.id === customerId) ? customerId : "all";
  const effectiveOrgIds = useMemo(
    () => (validCustomerId === "all" ? orgIds : [validCustomerId]),
    [validCustomerId, orgIds],
  );
  const activeCustomerLabel =
    validCustomerId !== "all"
      ? (customers.find((c) => c.id === validCustomerId)?.name ?? null)
      : (scopeLabel ?? null);

  const { data: rows = [] } = useQuery({
    ...consoleGeoUsageQuery(effectiveOrgIds, days),
    enabled: effectiveOrgIds.length > 0,
  });

  const flows = useMemo(() => summarizeGeoCounters(rows), [rows]);
  const totalFlows = useMemo(() => flows.reduce((s, f) => s + f.total, 0), [flows]);
  const totalFailures = useMemo(() => flows.reduce((s, f) => s + f.failure, 0), [flows]);
  const overallFailRate = totalFlows > 0 ? (totalFailures / totalFlows) * 100 : 0;
  const maxTotal = flows[0]?.total ?? 1;

  const plotted = useMemo(() => {
    return flows
      .map((f) => {
        const meta = COUNTRY_META[f.country];
        if (!meta) return null;
        const pt = PROJECTION([meta.lon, meta.lat]);
        if (!pt) return null;
        const isSelfHub = Math.hypot(pt[0] - HUB_POINT[0], pt[1] - HUB_POINT[1]) < 14;
        const path = buildArcPath(pt, HUB_POINT);
        const sev = flowSeverity(f.failureRate);
        const weight = 0.25 + 0.75 * Math.sqrt(f.total / maxTotal);
        return { flow: f, pt, path, sev, weight, isSelfHub };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [flows, maxTotal]);

  const activeFlow: GeoFlow | null = useMemo(() => {
    if (!selected) return null;
    return flows.find((f) => f.country === selected) ?? null;
  }, [flows, selected]);

  const dayOptions: { value: 1 | 7 | 30; label: string }[] = [
    { value: 1, label: t("geoMapDays24h") },
    { value: 7, label: t("geoMapDays7") },
    { value: 30, label: t("geoMapDays30") },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-slate-800/80 bg-[#081523] text-slate-100 shadow-lg print:hidden">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0c1d30]/90 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Globe2 className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-semibold tracking-tight text-white">{t("geoMapTitle")}</h2>
            {activeCustomerLabel && (
              <span className="max-w-[14rem] truncate rounded border border-orange-400/35 bg-orange-500/15 px-1.5 py-0.5 text-[11px] font-medium text-orange-200">
                {activeCustomerLabel}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded border border-teal-500/30 bg-teal-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-3 w-3" />
              {t("geoMapPrivacy")}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">{t("geoMapSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {customers.length > 1 && (
            <select
              aria-label={t("geoMapCustomerFilter")}
              value={validCustomerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setSelected(null);
              }}
              className="h-7 max-w-[13rem] rounded-md border border-slate-700/80 bg-slate-900/90 px-2 text-xs text-slate-100 outline-none transition-colors hover:border-slate-500 focus:border-teal-400"
            >
              <option value="all">{t("geoMapAllCustomers")}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <div
            className="flex overflow-hidden rounded-md border border-slate-700/80 bg-slate-900/70"
            role="group"
            aria-label={t("period")}
          >
            {dayOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDays(opt.value)}
                className={`px-2.5 py-1 font-mono text-xs transition-colors ${
                  days === opt.value
                    ? "bg-teal-500/20 text-teal-200"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPlaying((p) => !p)}
            className="h-7 border-slate-700/80 bg-slate-900/70 px-2.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-white"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? t("geoMapPause") : t("geoMapPlay")}
          </Button>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-3 divide-x divide-slate-800/80 border-b border-slate-800/80 bg-[#0a1929]">
        <div className="px-4 py-2.5 sm:px-5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            {t("geoMapCountries")}
          </div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-white">{flows.length}</div>
        </div>
        <div className="px-4 py-2.5 sm:px-5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            {t("geoMapFlows")}
          </div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-teal-300">
            {totalFlows.toLocaleString()}
          </div>
        </div>
        <div className="px-4 py-2.5 sm:px-5">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">
            {t("geoMapFailureRate")}
          </div>
          <div
            className={`mt-0.5 font-mono text-lg font-semibold ${
              overallFailRate >= 15
                ? "text-rose-400"
                : overallFailRate >= 5
                  ? "text-amber-400"
                  : "text-emerald-400"
            }`}
          >
            {totalFlows > 0 ? `${overallFailRate.toFixed(1)} %` : "—"}
          </div>
        </div>
      </div>

      {/* Main layout: Map + Top Countries */}
      <div className={compact ? "grid" : "grid lg:grid-cols-[minmax(0,1fr)_17rem]"}>
        <div className="relative overflow-hidden bg-[radial-gradient(ellipse_at_50%_38%,#102a45_0%,#081523_72%)]">
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            className="block h-auto w-full select-none"
            role="img"
            aria-label={t("geoMapTitle")}
            onClick={() => setSelected(null)}
          >
            <defs>
              <filter id="geo-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <radialGradient id="geo-hub-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fb923c" stopOpacity="0.65" />
                <stop offset="60%" stopColor="#fb923c" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Graticule grid */}
            <path
              d={GRATICULE_PATH}
              fill="none"
              stroke="#1e3a5f"
              strokeWidth="0.45"
              strokeOpacity="0.45"
            />

            {/* Vector land */}
            <g>
              {COUNTRY_PATHS.map((c) => (
                <path
                  key={c.id}
                  d={c.d}
                  fill="#12263a"
                  stroke="#1f3b57"
                  strokeWidth="0.55"
                  className="transition-colors duration-200 hover:fill-[#19334d]"
                />
              ))}
            </g>

            {/* Curved flow arcs */}
            <g>
              {plotted.map(({ flow, path, sev, weight, isSelfHub }, idx) => {
                if (isSelfHub) return null;
                const st = SEVERITY_STYLE[sev];
                const isSelected = selected === flow.country;
                const dimmed = selected !== null && !isSelected;
                const duration = (3.8 - weight * 1.6).toFixed(2);
                const delay = ((idx * 0.43) % 2.4).toFixed(2);
                const strokeW = isSelected ? 2.6 : 0.9 + weight * 1.4;

                return (
                  <g
                    key={`arc-${flow.country}`}
                    opacity={dimmed ? 0.16 : isSelected ? 1 : 0.85}
                    className="cursor-pointer transition-opacity duration-200"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected((cur) => (cur === flow.country ? null : flow.country));
                    }}
                  >
                    {/* Soft glow trail */}
                    <path
                      d={path}
                      fill="none"
                      stroke={st.glow}
                      strokeWidth={strokeW + 2.2}
                      strokeOpacity={isSelected ? 0.35 : 0.14}
                      strokeLinecap="round"
                    />
                    {/* Animated dashed arc */}
                    <path
                      d={path}
                      fill="none"
                      stroke={st.stroke}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                      className={playing ? "geo-arc-animated" : "geo-arc-paused"}
                    />
                    {/* Traveling light packet */}
                    {playing && (
                      <circle r={isSelected ? 3.5 : 2.3} fill={st.dot} filter="url(#geo-glow)">
                        <animateMotion
                          dur={`${duration}s`}
                          begin={`${delay}s`}
                          repeatCount="indefinite"
                          path={path}
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Origin nodes */}
            <g>
              {plotted.map(({ flow, pt, sev, weight }) => {
                const st = SEVERITY_STYLE[sev];
                const isSelected = selected === flow.country;
                const dimmed = selected !== null && !isSelected;
                const radius = 2.6 + weight * 4.2;

                return (
                  <g
                    key={`node-${flow.country}`}
                    transform={`translate(${pt[0].toFixed(1)}, ${pt[1].toFixed(1)})`}
                    opacity={dimmed ? 0.25 : 1}
                    className="cursor-pointer transition-opacity duration-200"
                    onMouseEnter={() => setSelected(flow.country)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected((cur) => (cur === flow.country ? null : flow.country));
                    }}
                  >
                    <circle
                      r={radius + 4.5}
                      fill={st.glow}
                      fillOpacity={isSelected ? 0.32 : 0.16}
                      className={playing && (sev === "high" || isSelected) ? "geo-node-pulse" : ""}
                    />
                    <circle
                      r={radius}
                      fill={st.dot}
                      stroke="#081523"
                      strokeWidth="1.2"
                      filter={isSelected ? "url(#geo-glow)" : undefined}
                    />
                  </g>
                );
              })}
            </g>

            {/* Stormshield SEP hub beacon */}
            <g transform={`translate(${HUB_POINT[0].toFixed(1)}, ${HUB_POINT[1].toFixed(1)})`}>
              <circle r="22" fill="url(#geo-hub-glow)" />
              {playing && (
                <>
                  <circle
                    r="11"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="1.2"
                    className="geo-radar"
                  />
                  <circle
                    r="11"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="1"
                    className="geo-radar geo-radar-delay"
                  />
                </>
              )}
              <circle r="5" fill="#fb923c" stroke="#fff7ed" strokeWidth="1.5" />
              <text
                y="-11"
                textAnchor="middle"
                fill="#fed7aa"
                fontSize="9"
                fontFamily="IBM Plex Mono, monospace"
                fontWeight="600"
                className="pointer-events-none"
              >
                {t("geoMapHub")}
              </text>
            </g>
          </svg>

          {/* Active country overlay card */}
          {activeFlow && (
            <div className="pointer-events-none absolute bottom-3 left-3 max-w-xs rounded-md border border-slate-700/90 bg-[#0b1c2e]/95 p-3 shadow-xl backdrop-blur">
              <div className="flex items-center justify-between gap-4">
                <div className="font-medium text-white">
                  <span className="mr-1.5">{getCountryFlag(activeFlow.country)}</span>
                  {getCountryLabel(activeFlow.country, lang)}
                  <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                    {activeFlow.country}
                  </span>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    SEVERITY_STYLE[flowSeverity(activeFlow.failureRate)].badge
                  }`}
                >
                  {(activeFlow.failureRate * 100).toFixed(1)} %
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 font-mono text-xs">
                <div>
                  <div className="text-[10px] uppercase text-slate-400">{t("geoMapSuccess")}</div>
                  <div className="text-emerald-300">{activeFlow.success.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-400">{t("geoMapFailures")}</div>
                  <div className="text-rose-300">{activeFlow.failure.toLocaleString()}</div>
                </div>
              </div>
            </div>
          )}

          {/* Empty state overlay (still shows the glowing world map!) */}
          {flows.length === 0 && (
            <div className="absolute inset-x-4 bottom-4 mx-auto max-w-md rounded-md border border-slate-700/80 bg-[#0a1929]/90 px-4 py-2.5 text-center text-xs text-slate-300 backdrop-blur">
              {t("geoMapNoData")}
            </div>
          )}

          {/* Legend */}
          {flows.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-4 border-t border-slate-800/70 bg-[#091726]/90 px-4 py-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-teal-400" />
                {t("geoMapLegendOk")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-orange-400" />
                {t("geoMapLegendWarn")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                {t("geoMapLegendHigh")}
              </span>
            </div>
          )}
        </div>

        {/* Top origins sidebar */}
        {!compact && (
          <aside className="flex flex-col border-t border-slate-800/80 bg-[#0a1929] lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                {t("geoMapTopOrigins")}
              </span>
              {selected && (
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-[10px] font-medium text-teal-300 hover:underline"
                >
                  {t("geoMapAllOrigins")}
                </button>
              )}
            </div>
            <div className="max-h-[340px] flex-1 divide-y divide-slate-800/60 overflow-y-auto">
              {flows.length === 0 ? (
                <p className="px-4 py-6 text-xs text-slate-500">{t("noData")}</p>
              ) : (
                flows.slice(0, 12).map((f) => {
                  const sev = flowSeverity(f.failureRate);
                  const st = SEVERITY_STYLE[sev];
                  const isSelected = selected === f.country;
                  const pct = Math.max(4, Math.round((f.total / maxTotal) * 100));
                  return (
                    <button
                      key={f.country}
                      type="button"
                      onClick={() => setSelected((cur) => (cur === f.country ? null : f.country))}
                      className={`block w-full px-4 py-2.5 text-left transition-colors ${
                        isSelected ? "bg-teal-500/15" : "hover:bg-slate-800/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-slate-100">
                          <span className="mr-1.5">{getCountryFlag(f.country)}</span>
                          {getCountryLabel(f.country, lang)}
                        </span>
                        <span className="shrink-0 font-mono text-slate-200">
                          {f.total.toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: st.stroke }}
                          />
                        </div>
                        <span
                          className={`w-11 shrink-0 text-right font-mono text-[10px] ${st.badge}`}
                        >
                          {(f.failureRate * 100).toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
