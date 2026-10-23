import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useI18n } from "../i18n/context";

// Native modality makes the rest of the page inert; wrap Tab at browser-chrome boundaries too.
export function containDialogFocus(event: React.KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab" || (event.target as Element).closest("dialog") !== event.currentTarget) return;
  const dialog = event.currentTarget;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
  )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled, [hidden], [inert], input[type="hidden"]') && (el.checkVisibility?.({ checkVisibilityCSS: true }) ?? el.getClientRects().length > 0) && !el.closest('[inert], details:not([open]) > :not(summary)'));
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  if (!first || !controls.includes(active as HTMLElement) || (event.shiftKey ? active === first : active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
    if (!first) dialog.focus();
  }
}

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl";
  busy?: boolean;
}

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, maxWidth = "lg", busy = false }) => {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected && document.activeElement === document.body) previous.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;
  const maxWidthClass = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-lg", xl: "max-w-xl", "2xl": "max-w-2xl" }[maxWidth];
  const content = (
    <dialog ref={dialogRef} tabIndex={-1} aria-labelledby={titleId} aria-busy={busy}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}
      onKeyDown={containDialogFocus}
      className={`shared-modal w-full ${maxWidthClass} p-0 bg-slate-900/95 text-slate-100 border border-white/[0.09] rounded-2xl shadow-2xl shadow-black/80 overflow-visible ring-1 ring-white/5 backdrop:bg-slate-950/80 backdrop:backdrop-blur-md`}>
      <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl" style={{ maxHeight: "inherit" }}>
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/[0.07] bg-slate-950/30">
          <h3 id={titleId} className="min-w-0 break-words font-bold text-slate-100 text-sm tracking-tight">{title}</h3>
          <button type="button" onClick={() => { if (!busy) onClose(); }} disabled={busy} aria-label={t.common.close}
            className="btn-press shrink-0 text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-white/[0.08] transition-colors disabled:opacity-50">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 p-4 sm:p-6 overflow-y-auto overscroll-contain flex-1 text-slate-300 text-sm">{children}</div>
      </div>
    </dialog>
  );
  return typeof document === "undefined" ? content : createPortal(content, document.body);
};
