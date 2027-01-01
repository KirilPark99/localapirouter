import React, { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import { useI18n } from "../i18n";
import type { RouterApiKey } from "../types";

type Candidate = {
  order: number; provider?: string | null; model?: string; credential_name?: string;
  credential_id?: number | null; priority?: number;
  available: boolean; reason?: string | null; scope?: string | null; retry_after?: number | null;
  load?: { concurrency?: string; rpm?: string };
  quota_rules?: Array<{ scope?: string; active?: boolean; remaining?: Record<string, number | null> }> | null;
};

export const RoutePreviewPanel: React.FC = () => {
  const { tr } = useI18n();
  const [model, setModel] = useState("");
  const [endpoint, setEndpoint] = useState("/chat/completions");
  const [stream, setStream] = useState(false);
  const [tools, setTools] = useState(false);
  const [vision, setVision] = useState(false);
  const [reasoning, setReasoning] = useState(false);
  const [routerKeyId, setRouterKeyId] = useState<number | "">("");
  const [keys, setKeys] = useState<RouterApiKey[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    candidates: Candidate[]; notes?: string[]; note?: string; snapshot_at: string;
    key_allowed?: boolean; key_denied_reason?: string | null;
    summary?: { total: number; available: number };
  } | null>(null);

  useEffect(() => {
    apiRequest<RouterApiKey[]>("/api/admin/keys").then(setKeys).catch(() => setKeys([]));
  }, []);

  const run = async () => {
    if (!model.trim()) return;
    setLoading(true); setError(""); setResult(null);
    try {
      setResult(await apiRequest(`/api/admin/routes/preview`, {
        method: "POST",
        body: JSON.stringify({
          model: model.trim(), endpoint, stream, tools, vision, reasoning,
          router_key_id: routerKeyId === "" ? null : routerKeyId,
        }),
      }));
    } catch (e) { setError(e instanceof Error ? e.message : tr("Preview failed")); }
    finally { setLoading(false); }
  };

  return (
    <div className="bg-slate-900/70 border border-white/[0.06] rounded-xl p-3.5 text-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-200">{tr("Check route")}</span>
        <span className="text-[11px] text-slate-400">{tr("No request is sent. Shows eligible candidates and reasons for exclusion.")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input value={model} onChange={(e) => setModel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void run(); }}
          placeholder={tr("Model or route/…")} aria-label={tr("Model or route/…")}
          className="bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 w-full sm:w-64 text-slate-200" />
        <select value={endpoint} onChange={(e) => setEndpoint(e.target.value)} aria-label={tr("Protocol")}
          className="bg-slate-950 border border-white/10 rounded-lg px-2 py-1.5 text-slate-200">
          {["/chat/completions", "/responses", "/embeddings", "/messages", "/audio/speech", "/audio/transcriptions"].map((ep) => (
            <option key={ep} value={ep}>{ep}</option>
          ))}
        </select>
        <select value={routerKeyId} onChange={(e) => setRouterKeyId(e.target.value ? Number(e.target.value) : "")}
          aria-label={tr("API key scope (optional)")}
          className="bg-slate-950 border border-white/10 rounded-lg px-2 py-1.5 text-slate-200 max-w-[240px]">
          <option value="">{tr("No key context")}</option>
          {keys.map((k) => <option key={k.id} value={k.id}>{k.name} (#{k.id})</option>)}
        </select>
        <label className="inline-flex items-center gap-1 text-slate-300"><input type="checkbox" checked={stream} onChange={(e) => setStream(e.target.checked)} />{tr("Streaming")}</label>
        <label className="inline-flex items-center gap-1 text-slate-300"><input type="checkbox" checked={tools} onChange={(e) => setTools(e.target.checked)} />{tr("Tools")}</label>
        <label className="inline-flex items-center gap-1 text-slate-300"><input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} />{tr("Vision")}</label>
        <label className="inline-flex items-center gap-1 text-slate-300"><input type="checkbox" checked={reasoning} onChange={(e) => setReasoning(e.target.checked)} />{tr("Reasoning")}</label>
        <button type="button" onClick={run} disabled={loading || !model.trim()}
          className="btn-press px-3 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/40 rounded-lg disabled:opacity-50 cursor-pointer">
          {loading ? tr("Checking…") : tr("Check route")}
        </button>
      </div>
      {error && <p role="alert" className="text-rose-400">{error}</p>}
      {result && (
        <div className="space-y-2.5">
          {result.key_allowed === false && <p className="text-amber-300">{tr("Access")}: {result.key_denied_reason || tr("no")}</p>}
          {result.summary && (
            <p className="text-[11px] text-slate-300">
              {tr("Available")}: <strong className="text-emerald-300">{result.summary.available}</strong> / {result.summary.total}
            </p>
          )}
          {result.notes && result.notes.length > 0 && (
            <ul className="text-[11px] text-amber-200/90 space-y-0.5 list-disc pl-4">{result.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          )}
          {result.candidates.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-white/[0.05]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/50"><tr className="text-slate-400 text-[11px]">
                  <th className="py-2 px-2.5 font-medium">#</th>
                  <th className="py-2 px-2 font-medium">{tr("Provider")} / {tr("Model")}</th>
                  <th className="py-2 px-2 font-medium">{tr("Profile")}</th>
                  <th className="py-2 px-2 font-medium">{tr("Available")}</th>
                  <th className="py-2 px-2 font-medium">{tr("Limits / load")}</th>
                  <th className="py-2 px-2 font-medium">{tr("Reason")}</th>
                </tr></thead>
                <tbody>
                  {result.candidates.map((c, i) => (
                    <tr key={i} className="border-t border-white/[0.05] align-top">
                      <td className="py-1.5 px-2.5 font-mono text-slate-400">{c.order + 1}</td>
                      <td className="py-1.5 px-2">
                        <div className="text-slate-200 font-medium">{c.provider || "—"}</div>
                        <div className="font-mono text-[11px] text-slate-400">{c.model || "—"}</div>
                      </td>
                      <td className="py-1.5 px-2 text-slate-300">
                        {c.credential_name || "—"}{c.priority !== undefined ? ` · P${c.priority}` : ""}
                      </td>
                      <td className={`py-1.5 px-2 font-medium ${c.available ? "text-emerald-400" : "text-amber-300"}`}>
                        {c.available ? tr("yes") : tr("no")}
                      </td>
                      <td className="py-1.5 px-2 text-[11px] font-mono text-slate-400">
                        {c.load?.concurrency && <span className="block">conc {c.load.concurrency}</span>}
                        {c.load?.rpm && <span className="block">rpm {c.load.rpm}</span>}
                        {c.quota_rules && c.quota_rules.length > 0 && <span className="block text-indigo-300/80">{c.quota_rules.filter((q) => q.active).length} {tr("active")}</span>}
                      </td>
                      <td className="py-1.5 px-2 text-slate-400">
                        {c.reason ? `${tr(c.reason)}${c.retry_after != null ? ` · ${Math.ceil(c.retry_after)}s` : ""}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-slate-500 text-[11px]">{result.note || tr("No data")}</p>}
          <p className="text-[10px] text-slate-500">{tr("Snapshot at {time}; live selection may differ.", { time: new Date(result.snapshot_at).toLocaleString() })}</p>
        </div>
      )}
    </div>
  );
};
