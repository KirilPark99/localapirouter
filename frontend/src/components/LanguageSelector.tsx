import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { Globe, ChevronDown, Check, Search, X } from "lucide-react";
import { useI18n } from "../i18n/context";
import { Language, SUPPORTED_LANGUAGES } from "../i18n/types";

interface LanguageSelectorProps {
  variant?: "compact" | "full";
  className?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = "compact",
  className = "",
}) => {
  const { language, setLanguage, currentLanguage, t , tr } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const selectedItemRef = useRef<HTMLButtonElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const fitPopup = () => {
      const popup = popupRef.current;
      if (!popup) return;
      popup.style.transform = "";
      const rect = popup.getBoundingClientRect();
      const scale = rect.width / popup.offsetWidth || 1;
      const shift = Math.max(8 - rect.left, Math.min(0, window.innerWidth - 8 - rect.right));
      popup.style.transform = `translateX(${shift / scale}px)`;
      popup.style.maxHeight = `${Math.max(0, Math.min(380, (window.innerHeight - rect.top - 8) / scale))}px`;
    };
    fitPopup();
    window.addEventListener("resize", fitPopup);
    window.addEventListener("scroll", fitPopup, true);
    return () => {
      window.removeEventListener("resize", fitPopup);
      window.removeEventListener("scroll", fitPopup, true);
    };
  }, [isOpen, language]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // When dropdown opens: reset search and scroll selected language into view
  useEffect(() => {
    if (isOpen) {
      setSearchQuery("");
      const timer = setTimeout(() => {
        if (selectedItemRef.current) {
          selectedItemRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const filteredLanguages = useMemo(() => {
    if (!searchQuery.trim()) return SUPPORTED_LANGUAGES;
    const q = searchQuery.toLowerCase().trim();
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  if (variant === "full") {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 ${className}`}>
        {SUPPORTED_LANGUAGES.map((lang) => {
          const isSelected = lang.code === language;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => setLanguage(lang.code as Language)}
              className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all btn-press ${
                isSelected
                  ? "bg-indigo-600/20 border-indigo-500/50 text-white shadow-md shadow-indigo-600/10 ring-1 ring-indigo-500/30"
                  : "bg-slate-900/40 border-white/[0.06] text-slate-300 hover:bg-white/[0.04] hover:border-white/10 hover:text-white"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-xl shrink-0" role="img" aria-label={lang.name}>
                  {lang.flag}
                </span>
                <div>
                  <div className="text-xs font-semibold leading-tight flex items-center gap-1.5">
                    <span>{lang.nativeName}</span>
                    {lang.code === "en" && (
                      <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {tr("Default")}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{lang.name}</div>
                </div>
              </div>
              {isSelected && (
                <div className="w-5 h-5 rounded-full bg-indigo-500 flex items-center justify-center text-white shrink-0 shadow-xs">
                  <Check size={12} strokeWidth={3} />
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // Compact variant (used in Header bar and Login page)
  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-label={t.header.language}
        onClick={() => setIsOpen(!isOpen)}
        className={`btn-press flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all shadow-md cursor-pointer shrink-0 select-none ${
          isOpen
            ? "bg-indigo-600/20 border-indigo-500/60 text-white ring-1 ring-indigo-500/40"
            : "bg-slate-900/95 hover:bg-slate-800 border-slate-700/80 hover:border-slate-600 text-slate-100"
        }`}
        title={t.header.language}
      >
        <Globe size={14} className="text-indigo-400 shrink-0" />
        <span className="text-sm shrink-0" role="img" aria-label={currentLanguage.name}>
          {currentLanguage.flag}
        </span>
        <span className="hidden sm:inline font-semibold text-xs tracking-tight text-slate-100 whitespace-nowrap">
          {currentLanguage.nativeName}
        </span>
        <ChevronDown
          size={12}
          className={`text-slate-400 transition-transform duration-200 shrink-0 ${isOpen ? "rotate-180 text-indigo-300" : ""}`}
        />
      </button>

      {isOpen && (
        <div
          ref={popupRef}
          className="language-popup absolute mt-2 flex flex-col rounded-2xl bg-slate-900/98 border border-slate-700/90 shadow-2xl shadow-black/95 p-2 z-[100] backdrop-blur-2xl overflow-hidden ring-1 ring-white/10"
        >
          {/* Header & Search */}
          <div className="px-2 pt-1 pb-2 border-b border-white/[0.08] mb-1.5 shrink-0 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Globe size={14} className="text-indigo-400" />
                <span>{t.header.language}</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/[0.06] text-slate-400 border border-white/[0.08]">
                {filteredLanguages.length} / {SUPPORTED_LANGUAGES.length}
              </span>
            </div>

            {/* Quick search input */}
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.common.search}
                aria-label={t.common.search}
                className="w-full pl-8 pr-7 py-1 text-xs bg-slate-950/80 border border-slate-800 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500/80 focus:ring-1 focus:ring-indigo-500/30 transition-all"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={language === "ru" ? "Очистить поиск" : "Clear search"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable list with min-h-0 so flexbox allows scrolling */}
          <div
            ref={listContainerRef}
            tabIndex={0}
            className="overflow-y-auto min-h-0 flex-1 space-y-1 pr-1 overscroll-contain focus:outline-none custom-scrollbar"
            style={{
              scrollbarWidth: "thin",
              scrollbarColor: "#475569 transparent",
            }}
          >
            {filteredLanguages.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                {tr("No languages found")}
              </div>
            ) : (
              filteredLanguages.map((lang) => {
                const isSelected = lang.code === language;
                return (
                  <button
                    key={lang.code}
                    ref={isSelected ? selectedItemRef : undefined}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLanguage(lang.code as Language);
                      setIsOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all text-left cursor-pointer ${
                      isSelected
                        ? "bg-indigo-600/30 text-white font-semibold border border-indigo-500/50 shadow-sm"
                        : "text-slate-300 hover:bg-white/[0.08] hover:text-white hover:border-white/10 border border-transparent"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span className="text-lg shrink-0" role="img" aria-label={lang.name}>
                        {lang.flag}
                      </span>
                      <div className="truncate">
                        <div className="leading-tight font-medium text-slate-100 flex items-center gap-1.5">
                          <span>{lang.nativeName}</span>
                          {lang.dir === "rtl" && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              RTL
                            </span>
                          )}
                          {lang.code === "en" && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              {tr("Default")}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">{lang.name}</div>
                      </div>
                    </div>
                    {isSelected && (
                      <div className="w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center shrink-0 ml-2 shadow-xs">
                        <Check size={12} strokeWidth={3} />
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
