import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useI18n } from "../i18n";

export const LoadError: React.FC<{
  message: string;
  onRetry: () => unknown;
  loading?: boolean;
}> = ({ message, onRetry, loading = false }) => {
  const { t } = useI18n();
  return (
    <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200 space-y-3">
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 break-words"><strong>{t.common.error}</strong><p>{message}</p></div>
      </div>
      <button type="button" disabled={loading} onClick={() => { void onRetry(); }}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-rose-300/30 hover:bg-white/10 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">
        <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />{t.common.refresh}
      </button>
    </div>
  );
};
