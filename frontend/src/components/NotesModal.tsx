import React, { useState, useEffect, useId } from "react";
import { StickyNote, Save, Trash2 } from "lucide-react";
import { Modal } from "./Modal";
import { useI18n } from "../i18n/context";
import type { Language } from "../i18n/types";

const wordForms: Partial<Record<Language, Partial<Record<Intl.LDMLPluralRule, string>>>> = {
  ru: { one: "слово", few: "слова", many: "слов" },
  uk: { one: "слово", few: "слова", many: "слів" },
  be: { one: "слова", few: "словы", many: "слоў" },
  ar: { one: "كلمة", two: "كلمتان", few: "كلمات", many: "كلمة", other: "كلمة" },
};

interface NotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  entityType?: "provider" | "module" | "key";
  initialNotes?: string | null;
  onSave: (notes: string) => Promise<void>;
  onClear?: () => Promise<void>;
}

export const NotesModal: React.FC<NotesModalProps> = ({ isOpen, onClose, title, subtitle, entityType = "provider", initialNotes = "", onSave, onClear }) => {
  const { language, tr } = useI18n();
  const [notes, setNotes] = useState(initialNotes || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  useEffect(() => {
    if (isOpen) { setNotes(initialNotes || ""); setError(null); }
  }, [isOpen, initialNotes]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try { await onSave(notes); onClose(); }
    catch (err: any) { setError(err.message || tr("Failed to save note")); }
    finally { setSaving(false); }
  };
  const handleClear = async () => {
    if (saving || !window.confirm(tr("Delete this note?"))) return;
    setSaving(true);
    setError(null);
    try { if (onClear) await onClear(); else await onSave(""); setNotes(""); onClose(); }
    catch (err: any) { setError(err.message || tr("Failed to clear note")); }
    finally { setSaving(false); }
  };
  const requestClose = () => { if (!saving) onClose(); };
  const wordCount = notes.trim() ? notes.trim().split(/\s+/).length : 0;
  const plural = new Intl.PluralRules(language).select(wordCount);
  const wordLabel = wordForms[language]?.[plural]
    ?? (plural === "one" ? tr("word") : tr("words"));
  const entityLabel = entityType === "key" ? tr("API key") : entityType === "module" ? tr("Module") : tr("Provider");

  return (
    <Modal isOpen={isOpen} onClose={requestClose} title={title} busy={saving}>
      <div className="space-y-4">
        <div className="flex min-w-0 items-center gap-3 pb-3 border-b border-white/[0.08]">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400"><StickyNote size={20} /></div>
          <div className="min-w-0 break-words">
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">{entityLabel}</span>
            {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
          </div>
        </div>
        {error && <div role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">{error}</div>}
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-xs font-medium text-slate-300">{tr("Note text")}</label>
          <textarea id={inputId} value={notes} onChange={e => setNotes(e.target.value)} disabled={saving}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void handleSave(); } }}
            rows={7} placeholder={tr("Enter a note…")}
            className="w-full bg-slate-950/80 border border-white/10 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500/60 focus:ring-1 focus:ring-amber-500/30 font-sans leading-relaxed resize-y transition-all" autoFocus />
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400 px-1">
            <span>{`${notes.length} ${tr("chars")} • ${wordCount} ${wordLabel}`}</span>
            <span><kbd className="px-1 py-0.5 bg-slate-900 border border-white/10 rounded text-[10px] font-mono">Ctrl+Enter</kbd> {tr("for saving")}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.08]">
          {initialNotes && <button type="button" onClick={handleClear} disabled={saving} className="btn-press flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl disabled:opacity-50"><Trash2 size={13} /><span>{tr("Clear")}</span></button>}
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={requestClose} disabled={saving} className="px-3.5 py-1.5 text-xs text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] rounded-xl disabled:opacity-50">{tr("Cancel")}</button>
            <button type="button" onClick={handleSave} disabled={saving} className="btn-press flex items-center gap-1.5 px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-xl text-xs shadow-md shadow-amber-500/20 disabled:opacity-50"><Save size={14} /><span>{saving ? tr("Saving...") : tr("Save")}</span></button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
