"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Droplet,
  Menu,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { MODELS, formatContext } from "@/lib/models";
import type { ModelInfo, Theme } from "@/lib/types";

const THEMES: { id: Theme; label: string; hint: string; icon: React.ReactNode }[] = [
  { id: "light", label: "Terang", hint: "Kertas hangat", icon: <Sun size={15} aria-hidden="true" /> },
  { id: "dark", label: "Gelap", hint: "Graphite", icon: <Moon size={15} aria-hidden="true" /> },
  {
    id: "glass",
    label: "Liquid Glass",
    hint: "Translusen ala iOS 26",
    icon: <Droplet size={15} aria-hidden="true" />,
  },
];

interface Props {
  title: string;
  modelId: string;
  models: ModelInfo[];
  onModelChange: (id: string) => void;
  systemPrompt: string;
  temperature: number;
  onSystemPromptChange: (v: string) => void;
  onTemperatureChange: (n: number) => void;
  theme: Theme;
  onThemeChange: (t: Theme) => void;
  onOpenSidebar: () => void;
  onOpenPalette: () => void;
  hasConversation: boolean;
  menuButtonRef: React.RefObject<HTMLButtonElement | null>;
}

type Popover = "model" | "settings" | "theme" | null;

export default function Header({
  title,
  modelId,
  models,
  onModelChange,
  systemPrompt,
  temperature,
  onSystemPromptChange,
  onTemperatureChange,
  theme,
  onThemeChange,
  onOpenSidebar,
  onOpenPalette,
  hasConversation,
  menuButtonRef,
}: Props) {
  const [open, setOpen] = useState<Popover>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(null);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const modelList = models.length > 0 ? models : MODELS;
  const activeModel = modelList.find((m) => m.id === modelId) ?? modelList[0];

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bg px-3 sm:px-4">
      <button
        type="button"
        ref={menuButtonRef}
        onClick={onOpenSidebar}
        aria-label="Buka daftar percakapan"
        className="flex h-10 w-10 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink lg:hidden"
      >
        <Menu size={18} aria-hidden="true" />
      </button>

      <h1 className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{title}</h1>

      <div className="flex items-center gap-1" ref={wrapRef}>
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Buka pencarian dan perintah"
          title="Pencarian dan perintah (Ctrl+K)"
          className="hidden h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-2.5 text-[12.5px] text-muted transition-colors hover:border-ink/25 hover:text-ink sm:flex"
        >
          <Search size={14} aria-hidden="true" />
          Cari
          <kbd className="rounded border border-line bg-bg px-1 font-mono text-[10.5px]">Ctrl K</kbd>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen(open === "model" ? null : "model")}
            aria-haspopup="listbox"
            aria-expanded={open === "model"}
            className="flex h-10 max-w-[112px] items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2.5 text-[13px] text-ink transition-colors hover:border-ink/25 sm:max-w-none"
          >
            <span className="truncate">{activeModel.label}</span>
            <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted" />
          </button>

          {open === "model" && (
            <div
              role="listbox"
              aria-label="Pilih model"
              className="absolute right-0 top-12 z-30 w-[300px] max-w-[calc(100vw-1.5rem)] rounded-[14px] border border-line bg-surface p-1.5 shadow-lg"
            >
              <p className="px-2.5 pb-1.5 pt-2 text-[11.5px] text-muted">
                Model dari gateway DSC. Klik untuk memakai.
              </p>
              {modelList.map((m) => {
                const selected = m.id === activeModel.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onModelChange(m.id);
                      setOpen(null);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                      selected ? "bg-surface2" : "hover:bg-surface2"
                    }`}
                  >
                    <span className="mt-0.5 text-accent" aria-hidden="true">
                      {selected ? <Check size={15} /> : <span className="block h-[15px] w-[15px]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13.5px] font-medium text-ink">{m.label}</span>
                        <span className="shrink-0 font-mono text-[11px] text-muted">
                          {formatContext(m.contextWindow)}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                        {m.note}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1 text-[10.5px] text-muted">
                        {m.vision && <span className="rounded border border-line px-1.5 py-0.5">Vision</span>}
                        {m.tools && <span className="rounded border border-line px-1.5 py-0.5">Tools</span>}
                        {m.reasoning && <span className="rounded border border-line px-1.5 py-0.5">Reasoning</span>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen(open === "settings" ? null : "settings")}
            aria-haspopup="dialog"
            aria-expanded={open === "settings"}
            aria-label="System prompt dan temperature"
            title="System prompt dan temperature"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:border-ink/25 hover:text-ink"
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
          </button>

          {open === "settings" && (
            <div
              role="dialog"
              aria-label="Setelan percakapan"
              className="absolute right-0 top-12 z-30 w-[320px] max-w-[calc(100vw-1.5rem)] rounded-[14px] border border-line bg-surface p-3 shadow-lg"
            >
              <div>
                <label htmlFor="sysprompt" className="block text-[12.5px] font-medium text-ink">
                  System prompt
                </label>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
                  Kosongkan untuk mengirim pesan tanpa instruksi tambahan.
                </p>
                <textarea
                  id="sysprompt"
                  rows={3}
                  value={systemPrompt}
                  onChange={(e) => onSystemPromptChange(e.target.value)}
                  placeholder="Contoh: Jawab singkat dan langsung ke inti."
                  className="scroll-thin mt-2 w-full resize-y rounded-[10px] border border-line bg-bg px-2.5 py-2 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between">
                  <label htmlFor="temp" className="text-[12.5px] font-medium text-ink">
                    Temperature
                  </label>
                  <span className="font-mono text-[12px] text-muted">{temperature.toFixed(1)}</span>
                </div>
                <input
                  id="temp"
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => onTemperatureChange(Number(e.target.value))}
                  className="mt-2 w-full accent-accent"
                />
                <p className="mt-1 text-[11.5px] text-muted">Rendah lebih fokus, tinggi lebih kreatif.</p>
              </div>

              <p className="mt-3 border-t border-line pt-2 text-[11.5px] text-muted">
                {hasConversation
                  ? "Berlaku untuk percakapan ini."
                  : "Berlaku untuk percakapan baru yang kamu mulai."}
              </p>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setOpen(open === "theme" ? null : "theme")}
            aria-haspopup="listbox"
            aria-expanded={open === "theme"}
            aria-label="Ganti tema"
            title="Ganti tema"
            className="flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2.5 text-muted transition-colors hover:border-ink/25 hover:text-ink"
          >
            {THEMES.find((t) => t.id === theme)?.icon}
            <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
          </button>

          {open === "theme" && (
            <div
              role="listbox"
              aria-label="Pilih tema"
              className="absolute right-0 top-12 z-30 w-[228px] rounded-[14px] border border-line bg-surface p-1.5 shadow-lg"
            >
              {THEMES.map((t) => {
                const selected = t.id === theme;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onThemeChange(t.id);
                      setOpen(null);
                    }}
                    className={`flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left transition-colors ${
                      selected ? "bg-surface2" : "hover:bg-surface2"
                    }`}
                  >
                    <span className="text-muted" aria-hidden="true">
                      {t.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-ink">
                        {t.label}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted">{t.hint}</span>
                    </span>
                    {selected && (
                      <Check size={15} aria-hidden="true" className="shrink-0 text-accent" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
