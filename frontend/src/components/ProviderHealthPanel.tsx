import React, { useEffect, useMemo, useState } from "react";
import { Activity, ExternalLink } from "lucide-react";
import { apiRequest } from "../api/client";
import { useI18n } from "../i18n";
import type { Credential, Provider } from "../types";

type Group = {
  provider: string; model: string; credential_id: number | null; protocol: string;
  requests: number; succeeded: number; client_failures: number; cache_hits: number;
  attempts: number; attempt_successes: number; attempt_success_rate: number | null;
  client_success_rate: number | null; rate_limited: number; transport_failures: number; provider_failures: number;
  local_refusals: number; client_errors: number; cancelled: number; truncated: number; unknown: number;
  fallbacks_saved: number; ttft_p50_ms: number | null; ttft_p95_ms: number | null;
  latency_p50_ms: number | null; latency_p95_ms: number | null;
  samples: number; small_sample: boolean; last_success_at: string | null; timeline?: (number | null)[];
};

type Health = {
  hours: number; generated_at: string;
  totals: Record<string, number>;
  rates?: { client_success_rate: number | null; attempt_success_rate: number | null };
  groups: Group[];
};

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(1)}%`);
const ms = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${Math.round(v)}ms`);

const RateBar: React.FC<{ value: number | null | undefined }> = ({ value }) => {
  if (value === null || value === undefined) return <span className="text-slate-500">—</span>;
  const tone = value >= 0.9 ? "bg-emerald-500" : value >= 0.7 ? "bg-amber-400" : "bg-rose-500";
  const textTone = value >= 0.9 ? "text-emerald-300" : value >= 0.7 ? "text-amber-300" : "text-rose-300";
  return (
    <div className="flex items-center gap-2">
      <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden shrink-0" aria-hidden="true">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(2, value * 100))}%` }} />
      </div>
      <span className={`font-mono text-[11px] font-semibold tabular-nums ${textTone}`}>{pct(value)}</span>
    </div>
  );
};

const Sparkbar: React.FC<{ points?: (number | null)[] }> = ({ points }) => {
  if (!points || points.every((v) => v === null || v === undefined)) return <span className="text-slate-600">—</span>;
  return (
    <div className="flex items-end gap-[2px] h-5 w-[68px]" aria-hidden="true">
      {points.map((v, i) => {
        const h = v === null || v === undefined ? 12 : Math.max(20, Math.round(v * 100));
        const c = v === null || v === undefined ? "bg-slate-700/60" : v >= 0.9 ? "bg-emerald-500/70" : v >= 0.5 ? "bg-amber-400/75" : "bg-rose-500/75";
        return <span key={i} className={`flex-1 rounded-[1px] ${c}`} style={{ height: `${h}%` }} />;
      })}
    </div>
  );
};

export const ProviderHealthPanel: React.FC = () => {
  const { tr } = useI18n();
  const [hours, setHours] = useState(24);
  const [providerFilter, setProviderFilter] = useState("");
  const [credentialFilter, setCredentialFilter] = useState("");
  const [protocolFilter, setProtocolFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [allCredentials, setAllCredentials] = useState<Credential[]>([]);
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<Provider[]>("/api/admin/providers").then(setProviders).catch(() => setProviders([]));
    apiRequest<Credential[]>("/api/admin/credentials").then(setAllCredentials).catch(() => setAllCredentials([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError("");
    const params = new URLSearchParams({ hours: String(hours) });
    if (providerFilter) params.set("provider_name", providerFilter);
    if (credentialFilter) params.set("credential_id", credentialFilter);
    if (protocolFilter) params.set("protocol", protocolFilter);
    if (modelFilter.trim()) params.set("model", modelFilter.trim());
    const timer = setTimeout(() => {
      apiRequest<Health>(`/api/admin/logs/provider-health?${params.toString()}`)
        .then((r) => { if (!cancelled) setData(r); })
        .catch((e) => { if (!cancelled) setError(e.message || tr("Failed")); });
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [hours, providerFilter, credentialFilter, protocolFilter, modelFilter, tr]);

  // Filter to profile-level or resolved rows cleanly (groups are already keyed per credential/protocol).
  const groups = useMemo(() => data?.groups ?? [], [data]);
  const visibleGroups = showAll ? groups : groups.slice(0, 8);

  const openLogs = (g: Group, statusCode?: string) => {
    const params = new URLSearchParams();
    const provObj = providers.find((p) => p.name === g.provider);
    if (provObj) params.set("provider_id", String(provObj.id));
    else if (g.provider !== "unknown") params.set("search", g.provider);
    if (g.credential_id) params.set("credential_id", String(g.credential_id));
    if (g.model !== "unknown") params.set("model", g.model);
    if (g.protocol === "stream") params.set("is_stream", "true");
    if (statusCode) params.set("status_code", statusCode);
    params.set("hours", String(hours));
    const search = params.toString();
    window.sessionStorage.setItem("myairouter_logs_filter", search);
    if (window.location.hash !== "#logs") window.location.hash = "logs";
    window.dispatchEvent(new CustomEvent("myairouter:logs-filter", { detail: search }));
  };

  const renderDetail = (g: Group) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
      <span><span className="text-slate-500">429:</span> {g.rate_limited}</span>
      <span><span className="text-slate-500">{tr("Transport")}:</span> {g.transport_failures}</span>
      <span><span className="text-slate-500">{tr("Local refusals")}:</span> {g.local_refusals}</span>
      <span><span className="text-slate-500">{tr("Client errors")}:</span> {g.client_errors}</span>
      <span><span className="text-slate-500">{tr("Cancellations")}:</span> {g.cancelled}</span>
      <span><span className="text-slate-500">{tr("Fallbacks")}:</span> {g.fallbacks_saved}</span>
      {g.truncated > 0 && <span><span className="text-slate-500">{tr("Truncated streams")}:</span> {g.truncated}</span>}
      {g.unknown > 0 && <span><span className="text-slate-500">{tr("unknown")}:</span> {g.unknown}</span>}
      {g.credential_id && <span><span className="text-slate-500">#{g.credential_id}</span> · <button type="button" onClick={() => openLogs(g)} className="text-indigo-300 hover:underline cursor-pointer">{tr("view logs")}</button></span>}
      {g.provider !== "local" && g.attempts === 0 && (
        <span className="text-slate-500">· <button type="button" onClick={() => openLogs(g, "429")} className="text-indigo-300 hover:underline cursor-pointer">429</button></span>
      )}
    </div>
  );

  return (
    <section className="glass-panel border border-white/[0.06] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-100 text-sm sm:text-base flex items-center gap-2">
            <Activity size={16} className="text-indigo-400" />
            {tr("Provider health (passive)")}
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">{tr("Passive metrics from request logs — no provider calls are made.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={providerFilter} onChange={(e) => { setProviderFilter(e.target.value); setCredentialFilter(""); }} aria-label={tr("Provider")}
            className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 max-w-[210px]">
            <option value="">{tr("Provider")}: *</option>
            {providers.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
          </select>
          <select value={credentialFilter} onChange={(e) => setCredentialFilter(e.target.value)} aria-label={tr("Profile")}
            className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 max-w-[170px]">
            <option value="">{tr("All profiles")}</option>
            {allCredentials.filter((c) => !providerFilter || providers.find((p) => p.id === c.provider_id)?.name === providerFilter).map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
          <select value={protocolFilter} onChange={(e) => setProtocolFilter(e.target.value)} aria-label={tr("Protocol")}
            className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200">
            <option value="">{tr("All protocols")}</option>
            <option value="chat">chat</option>
            <option value="stream">stream</option>
          </select>
          <input value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} placeholder={tr("Model")}
            aria-label={tr("Model")} className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 w-32 sm:w-40" />
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="hours"
            className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200">
            {[24, 72, 168, 720].map((v) => <option key={v} value={v}>{v}h</option>)}
          </select>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="rounded-xl bg-slate-950/50 border border-white/[0.05] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">{tr("Client requests")}</div>
            <div className="text-lg font-bold font-mono text-slate-100 tabular-nums mt-0.5">{data.totals.requests}</div>
          </div>
          <div className="rounded-xl bg-slate-950/50 border border-white/[0.05] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">{tr("Client success")}</div>
            <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${(data.rates?.client_success_rate ?? 0) >= 0.9 ? "text-emerald-300" : "text-amber-300"}`}>{pct(data.rates?.client_success_rate)}</div>
          </div>
          <div className="rounded-xl bg-slate-950/50 border border-white/[0.05] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">{tr("Attempt success")}</div>
            <div className="text-lg font-bold font-mono text-sky-300 tabular-nums mt-0.5">{pct(data.rates?.attempt_success_rate)}</div>
          </div>
          <div className="rounded-xl bg-slate-950/50 border border-white/[0.05] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">{tr("Fallbacks")}</div>
            <div className="text-lg font-bold font-mono text-indigo-300 tabular-nums mt-0.5">{data.totals.fallbacks_saved}</div>
          </div>
          <div className="rounded-xl bg-slate-950/50 border border-white/[0.05] px-3 py-2.5">
            <div className="text-[11px] text-slate-400">{tr("Cache hits")}</div>
            <div className="text-lg font-bold font-mono text-slate-200 tabular-nums mt-0.5">{data.totals.cache_hits ?? 0}</div>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-rose-400 text-xs">{error}</p>}

      {data && groups.length === 0 && <p className="text-slate-500 text-xs py-4 text-center">{tr("No data")}</p>}

      {groups.length > 0 && (
        <>
          {/* Desktop table: compact, readable column widths, no squished 15-column layout */}
          <div className="hidden lg:block overflow-x-auto rounded-xl border border-white/[0.05]">
            <table className="w-full table-fixed text-left text-xs">
              <thead className="bg-slate-950/60 text-slate-400 text-[11px]">
                <tr>
                  <th className="py-2.5 pl-3 pr-2 font-medium w-[23%]">{tr("Provider")} / {tr("Model")}</th>
                  <th className="py-2.5 px-2 font-medium w-[8%]">{tr("Protocol")}</th>
                  <th className="py-2.5 px-2 font-medium text-right w-[8%]">{tr("Client requests")}</th>
                  <th className="py-2.5 px-2 font-medium w-[13%]">{tr("Client success")}</th>
                  <th className="py-2.5 px-2 font-medium w-[13%]">{tr("Attempt success")}</th>
                  <th className="py-2.5 px-2 font-medium text-right w-[11%]">TTFT p50 / p95</th>
                  <th className="py-2.5 px-2 font-medium text-right w-[11%]">{tr("Latency")} p50 / p95</th>
                  <th className="py-2.5 pl-2 pr-3 font-medium w-[13%]">{tr("Availability trend")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((g) => {
                  const key = `${g.provider}/${g.model}/${g.credential_id ?? "-"}/${g.protocol}`;
                  const isOpen = expanded === key;
                  return (
                    <React.Fragment key={key}>
                      <tr className="border-t border-white/[0.05] hover:bg-white/[0.025] align-middle">
                        <td className="py-2.5 pl-3 pr-2">
                          <div className="flex items-center gap-1.5">
                            <button type="button" onClick={() => setExpanded(isOpen ? null : key)} aria-expanded={isOpen}
                              className="text-left min-w-0 flex-1 cursor-pointer focus-visible:outline-indigo-400 focus-visible:outline-2 rounded">
                              <span className="block text-slate-100 font-medium truncate" title={g.provider}>{g.provider}</span>
                              <span className="block font-mono text-[11px] text-slate-400 truncate" title={g.model}>{g.model}{g.credential_id ? ` · #${g.credential_id}` : ""}</span>
                            </button>
                          </div>
                        </td>
                        <td className="px-2"><span className="px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-300 text-[10px] font-mono">{g.protocol}</span></td>
                        <td className="px-2 text-right font-mono tabular-nums text-slate-200">{g.requests}</td>
                        <td className="px-2"><RateBar value={g.client_success_rate} /></td>
                        <td className="px-2"><RateBar value={g.attempt_success_rate} /></td>
                        <td className="px-2 text-right font-mono text-[11px] tabular-nums text-slate-300 whitespace-nowrap">
                          {g.ttft_p50_ms == null && g.ttft_p95_ms == null ? <span className="text-slate-600" title={tr("No data")}>—</span> : `${ms(g.ttft_p50_ms)} / ${ms(g.ttft_p95_ms)}`}
                        </td>
                        <td className="px-2 text-right font-mono text-[11px] tabular-nums text-slate-300 whitespace-nowrap">
                          {g.latency_p50_ms == null && g.latency_p95_ms == null ? "—" : `${ms(g.latency_p50_ms)} / ${ms(g.latency_p95_ms)}`}
                        </td>
                        <td className="pl-2 pr-3">
                          <div className="flex items-center justify-between gap-2">
                            <Sparkbar points={g.timeline} />
                            <button type="button" onClick={() => openLogs(g)} title={tr("Open filtered logs")} aria-label={tr("Open filtered logs")}
                              className="p-1 rounded text-slate-400 hover:text-indigo-300 hover:bg-indigo-500/10 cursor-pointer">
                              <ExternalLink size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-950/40 border-t border-white/[0.04]">
                          <td colSpan={8} className="px-3 py-2.5 space-y-2">
                            {renderDetail(g)}
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                              <span>{tr("Samples")}: {g.samples}{g.small_sample ? ` (${tr("small sample")})` : ""}</span>
                              <span>{tr("Last success")}: {g.last_success_at ? new Date(g.last_success_at).toLocaleString() : "—"}</span>
                              <button type="button" onClick={() => openLogs(g)} className="text-indigo-300 hover:underline cursor-pointer">{tr("Open filtered logs")}</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile / narrow cards — readable, zero horizontal scroll */}
          <div className="lg:hidden space-y-2.5">
            {visibleGroups.map((g) => {
              const key = `${g.provider}/${g.model}/${g.credential_id ?? "-"}/${g.protocol}`;
              const isOpen = expanded === key;
              return (
                <div key={key} className="rounded-xl border border-white/[0.07] bg-slate-950/40 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 break-words">{g.provider}</div>
                      <div className="font-mono text-[11px] text-slate-400 break-all">{g.model}{g.credential_id ? ` · #${g.credential_id}` : ""}</div>
                    </div>
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">{g.protocol}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div><div className="text-slate-500">{tr("Client requests")}</div><div className="font-mono font-semibold text-slate-200">{g.requests}</div></div>
                    <div><div className="text-slate-500">{tr("Client")}</div><RateBar value={g.client_success_rate} /></div>
                    <div><div className="text-slate-500">{tr("Attempts")}</div><RateBar value={g.attempt_success_rate} /></div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="font-mono">TTFT: {g.ttft_p50_ms == null ? "—" : `${ms(g.ttft_p50_ms)} / ${ms(g.ttft_p95_ms)}`}</span>
                    <Sparkbar points={g.timeline} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-white/[0.05] text-[11px]">
                    <button type="button" onClick={() => setExpanded(isOpen ? null : key)} className="text-slate-300 hover:text-white cursor-pointer">
                      {isOpen ? tr("Hide details") : tr("Details")}
                    </button>
                    <button type="button" onClick={() => openLogs(g)} className="text-indigo-300 hover:underline cursor-pointer">{tr("Open filtered logs")}</button>
                  </div>
                  {isOpen && renderDetail(g)}
                </div>
              );
            })}
          </div>

          {groups.length > 8 && (
            <div className="text-center pt-1">
              <button type="button" onClick={() => setShowAll(!showAll)}
                className="text-xs text-indigo-300 hover:text-indigo-200 hover:underline cursor-pointer">
                {showAll ? tr("Show less") : `${tr("Show all")} (${groups.length})`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
