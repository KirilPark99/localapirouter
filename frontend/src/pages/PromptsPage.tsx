import { useEffect, useState } from "react";
import { MessageSquareText, Plus } from "lucide-react";
import { apiRequest } from "../api/client";
import { LoadError } from "../components/LoadError";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";
import type { PromptTarget } from "../types";

const roles = ["system", "user", "developer", "assistant"] as const;
type Profile = PromptTarget & { text: string; role: typeof roles[number] };
const path = "/api/admin/prompts";
const field = "block w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100 focus:border-indigo-400";
const primary = "btn-press inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50";

export function PromptsPage() {
  const { t, tr } = useI18n();
  const [profiles, setProfiles] = useState<PromptTarget[]>([]);
  const [targets, setTargets] = useState<string[]>([]);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : t.common.error); }
    finally { setBusy(false); }
  }

  function load() {
    return run(async () => {
      const [items, catalog] = await Promise.all([
        apiRequest<PromptTarget[]>(path),
        apiRequest<{ data: { id: string; model_type: string }[] }>("/v1/models"),
      ]);
      setProfiles(items);
      setTargets(catalog.data.filter(m => m.model_type === "openai" && !/^(prompt|fusion|judge|smart)\//.test(m.id))
        .map(m => m.id).sort());
    });
  }
  useEffect(() => { void load(); }, []);

  function open(slug?: string) {
    void run(async () => {
      setEditing(!!slug);
      setDraft(slug ? await apiRequest<Profile>(`${path}/${slug}`) : { slug: "", target: "", text: "", role: "system" });
    });
  }

  function remove(slug: string) {
    if (!window.confirm(tr("Delete {name}?", { name: `prompt/${slug}` }))) return;
    void run(async () => {
      await apiRequest(`${path}/${slug}`, { method: "DELETE" });
      setProfiles(items => items.filter(p => p.slug !== slug));
    });
  }

  function save(profile: Profile) {
    void run(async () => {
      const { slug, target } = await apiRequest<Profile>(editing ? `${path}/${profile.slug}` : path, {
        method: editing ? "PUT" : "POST", body: JSON.stringify(profile),
      });
      setProfiles(items => [{ slug, target }, ...items.filter(p => p.slug !== slug)]);
      setDraft(null);
    });
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-100">
          <MessageSquareText size={20} className="text-indigo-400" />{tr("Prompts")}
        </h2>
        <p className="mt-1 text-xs text-slate-400">{tr("The prompt is added only if the history has no assistant reply.")}</p>
      </div>
      <button className={primary} disabled={busy} onClick={() => open()}><Plus size={15} />{tr("New profile")}</button>
    </div>
    {!draft && error && <LoadError message={error} onRetry={load} loading={busy} />}
    <div className="glass-panel divide-y divide-white/10 rounded-2xl text-sm">
      {!profiles.length && !error && <p role="status" className="p-8 text-center text-slate-400">
        {busy ? t.common.loading : tr("No prompt profiles yet")}
      </p>}
      {profiles.map(({ slug, target }) => <div key={slug} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 break-all font-mono">
          <div className="font-semibold text-slate-100">prompt/{slug}</div>
          <div className={`mt-1 text-xs ${targets.includes(target) ? "text-slate-400" : "text-amber-300"}`}>{target}</div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
          <a className="text-indigo-300 hover:underline" href={`?model=prompt/${slug}#playground`}>{t.nav.playground}</a>
          <button disabled={busy} onClick={() => open(slug)}>{t.common.edit}</button>
          <button disabled={busy} className="text-rose-300" onClick={() => remove(slug)}>{t.common.delete}</button>
        </div>
      </div>)}
    </div>
    <Modal isOpen={!!draft} busy={busy} title={editing ? tr("Edit profile") : tr("New profile")}
      onClose={() => { setDraft(null); setError(""); }} maxWidth="xl">
      {draft && <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(draft); }}>
        <label className="block">{t.common.slug}
          <div className="mt-1 flex items-center gap-2 font-mono">prompt/
            <input className={field} required readOnly={editing} maxLength={93} pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]*"
              placeholder="editor" value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value })} />
          </div>
        </label>
        <label className="block">{tr("Model or route")}
          <select className={field} required value={draft.target} onChange={e => setDraft({ ...draft, target: e.target.value })}>
            <option value="" disabled>—</option>
            {draft.target && !targets.includes(draft.target) && <option disabled value={draft.target}>{draft.target} ({t.common.disabled})</option>}
            <optgroup label={tr("Routes")}>{targets.filter(id => id.startsWith("route/")).map(id => <option key={id}>{id}</option>)}</optgroup>
            <optgroup label={t.nav.models}>{targets.filter(id => !id.startsWith("route/")).map(id => <option key={id}>{id}</option>)}</optgroup>
          </select>
        </label>
        <label className="block">{tr("Prompt role")}
          <select className={field} value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value as Profile["role"] })}>
            {roles.map(role => <option key={role} value={role}>{role}</option>)}
          </select>
        </label>
        <label className="block">{t.logs.prompt}
          <textarea className={field} required rows={8} maxLength={65536} value={draft.text}
            onChange={e => setDraft({ ...draft, text: e.target.value })} />
        </label>
        {error && <p role="alert" className="break-words text-rose-300">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>{t.common.cancel}</button>
          <button className={primary} disabled={busy || !draft.text.trim() || !targets.includes(draft.target)}>{t.common.save}</button>
        </div>
      </form>}
    </Modal>
  </div>;
}
