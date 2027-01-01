import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Play } from "lucide-react";
import { apiRequest } from "../api/client";
import type { DiscoveredModel, Provider, Credential } from "../types";
import { useI18n } from "../i18n";

const CHECKS = ["text", "streaming", "tools", "tool_continuation", "parallel_tools", "json_schema", "reasoning", "vision", "responses"] as const;
const COST: Record<string, number> = { text: 1, streaming: 1, tools: 1, tool_continuation: 2, parallel_tools: 2, json_schema: 1, reasoning: 1, vision: 1, responses: 0 };

type ProbeEntry = {
  status: string; reason?: string; implementation?: string; adapter_version?: string | null;
  checked_at?: string; declared?: boolean | string | null; protocol?: string;
};
type MatrixRow = {
  credential_id: number; credential_name: string; enabled: boolean; allowed: boolean | null;
  source: string | null; access_checked_at: string | null; probes: Record<string, ProbeEntry>;
};

export const ModelProbePanel: React.FC<{ models: DiscoveredModel[]; providers: Provider[] }> = ({ models, providers }) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [modelId, setModelId] = useState<number | "">("");
  const [credentialId, setCredentialId] = useState<number | "">("");
  const [checks, setChecks] = useState<string[]>(["text", "streaming", "tools"]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<Record<string, ProbeEntry> | null>(null);
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);

  const model = useMemo(() => models.find((m) => m.id === modelId), [models, modelId]);
  const availableCredentials = credentials.filter((c) => model && c.provider_id === model.provider_id);
  const toggleCheck = (name: string) =>
    setChecks((prev) => (prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]));
  const plannedRequests = checks.reduce((sum, c) => sum + (COST[c] ?? 1), 0);

  const loadMatrix = useCallback(async (id: number | "") => {
    if (id === "") { setMatrix([]); return; }
    try {
      const data = await apiRequest<{ matrix: MatrixRow[] }>(`/api/admin/models/${id}/probe`);
      setMatrix(data.matrix || []);
    } catch { setMatrix([]); }
  }, []);

  useEffect(() => { if (open && modelId !== "") void loadMatrix(modelId); }, [open, modelId, loadMatrix]);

  const openPanel = async () => {
    setOpen((value) => !value);
    if (!open && credentials.length === 0) {
      try { setCredentials(await apiRequest<Credential[]>("/api/admin/credentials")); }
      catch { setError(tr("Could not load profiles")); }
    }
  };

  const run = async () => {
    if (modelId === "" || credentialId === "" || checks.length === 0) return;
    setRunning(true); setError(""); setResults(null);
    try {
      const data = await apiRequest<{ results: Record<string, ProbeEntry> }>(
        `/api/admin/models/${modelId}/probe`, { method: "POST", body: JSON.stringify({ credential_id: credentialId, checks }) });
      setResults(data.results);
      await loadMatrix(modelId);
    } catch (e) { setError(e instanceof Error ? e.message : tr("Probe failed")); }
    finally { setRunning(false); }
  };

  const statusColor = (s: string) => s === "confirmed" ? "text-emerald-400" : s === "unsupported" ? "text-rose-400" : "text-amber-300";

  const renderRows = (probesMap: Record<string, ProbeEntry>) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead><tr className="text-slate-400">
          <th className="py-1 pr-2">{tr("Check")}</th><th className="pr-2">{tr("Status")}</th>
          <th className="pr-2">{tr("Implementation")}</th><th className="pr-2">{tr("Declared")}</th>
          <th className="pr-2">{tr("Checked at")}</th><th>{tr("Reason")}</th>
        </tr></thead>
        <tbody>
          {Object.entries(probesMap).map(([name, r]) => (
            <tr key={name} className="border-t border-white/[0.05]">
              <td className="py-1 pr-2 text-[11px]">{tr(name)}</td>
              <td className={`pr-2 font-medium ${statusColor(r.status)}`}>{tr(r.status)}</td>
              <td className="pr-2 text-slate-400">{r.implementation ? `${tr(r.implementation)}${r.adapter_version ? ` (${r.adapter_version})` : ""}` : "—"}</td>
              <td className="pr-2 text-slate-400">{r.declared === undefined || r.declared === null ? "—" : typeof r.declared === "boolean" ? (r.declared ? tr("yes") : tr("no")) : String(r.declared)}</td>
              <td className="pr-2 text-slate-400 text-[11px]">{r.checked_at ? new Date(r.checked_at).toLocaleString() : "—"}</td>
              <td className="text-slate-400">{r.reason ? tr(r.reason) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="bg-slate-900/70 border border-white/[0.06] rounded-xl p-3">
      <button type="button" onClick={openPanel} aria-expanded={open}
        className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {tr("Check capabilities")}
      </button>
      {open && (
        <div className="mt-3 space-y-3 text-xs">
          <p className="text-amber-300/90 text-[11px]">{tr("Uses real generation requests and consumes quota. Only the selected profile and model are tested; no fallback.")}</p>
          <div className="flex flex-wrap gap-2">
            <select value={modelId} aria-label={tr("Select model…")} onChange={(e) => { setModelId(e.target.value ? Number(e.target.value) : ""); setCredentialId(""); setResults(null); }}
              className="bg-slate-950 border border-white/10 rounded-lg px-2 py-1.5 max-w-full">
              <option value="">{tr("Select model…")}</option>
              {providers.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  {models.filter((m) => m.provider_id === p.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.display_name || m.provider_model_id}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select value={credentialId} aria-label={tr("Select profile…")} onChange={(e) => setCredentialId(e.target.value ? Number(e.target.value) : "")}
              disabled={!model} className="bg-slate-950 border border-white/10 rounded-lg px-2 py-1.5">
              <option value="">{tr("Select profile…")}</option>
              {availableCredentials.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" onClick={run} disabled={running || modelId === "" || credentialId === "" || checks.length === 0}
              className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/40 rounded-lg disabled:opacity-50 cursor-pointer">
              <Play size={12} className={running ? "animate-spin" : ""} />
              {running ? tr("Probing…") : tr("Run probe")}
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            {CHECKS.map((name) => (
              <label key={name} className="inline-flex items-center gap-1.5 text-slate-300">
                <input type="checkbox" checked={checks.includes(name)} onChange={() => toggleCheck(name)} /> {tr(name)}
              </label>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">{tr("Planned requests: {count}", { count: plannedRequests })}</p>
          {error && <p role="alert" className="text-rose-400">{error}</p>}
          {results && renderRows(results)}
          <div className="border-t border-white/10 pt-2">
            <p className="text-slate-300 font-medium mb-1.5">{tr("Saved capability matrix")}</p>
            {modelId === "" ? <p className="text-slate-500 text-[11px]">{tr("Select model…")}</p> : matrix.length === 0 ? (
              <p className="text-slate-500 text-[11px]">{tr("No data")}</p>
            ) : (
              <div className="space-y-2 overflow-x-auto">
                {matrix.map((row) => (
                  <div key={row.credential_id} className="rounded-lg bg-slate-950/50 border border-white/[0.05] p-2">
                    <div className="flex flex-wrap items-center gap-2 mb-1 text-[11px]">
                      <strong className="text-slate-200">{row.credential_name}</strong>
                      <span className={row.allowed === true ? "text-emerald-400" : row.allowed === false ? "text-rose-400" : "text-slate-400"}>
                        {tr("Access")}: {row.allowed === true ? "✓" : row.allowed === false ? "✕" : "?"} ({row.source || "—"})
                      </span>
                    </div>
                    {Object.keys(row.probes || {}).length > 0 ? renderRows(row.probes) : <span className="text-slate-500 text-[11px]">{tr("No data")}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
