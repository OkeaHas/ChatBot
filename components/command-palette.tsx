"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Droplet, MessageSquarePlus, Moon, Search, Sun } from "lucide-react";
import type { Conversation, Theme } from "@/lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  theme: Theme;
  onThemeChange: (t: Theme) => void;
}

const THEME_ACTIONS: { id: Theme; label: string; icon: React.ReactNode }[] = [
  { id: "light", label: "Tema: Terang", icon: <Sun size={15} aria-hidden="true" /> },
  { id: "dark", label: "Tema: Gelap", icon: <Moon size={15} aria-hidden="true" /> },
  { id: "glass", label: "Tema: Liquid Glass", icon: <Droplet size={15} aria-hidden="true" /> },
];

export default function CommandPalette(props: Props) {
  if (!props.open) return null;
  return <PaletteDialog {...props} />;
}

interface Item {
  key: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
}

function PaletteDialog({
  onClose,
  conversations,
  onSelectConversation,
  onNewChat,
  theme,
  onThemeChange,
}: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(raf);
      prev?.focus?.();
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const actions: Item[] = [
      {
        key: "action:new",
        label: "Percakapan baru",
        hint: "Mulai thread kosong",
        icon: <MessageSquarePlus size={15} aria-hidden="true" />,
        run: () => {
          onNewChat();
          onClose();
        },
      },
      ...THEME_ACTIONS.map((t) => ({
        key: `action:theme:${t.id}`,
        label: t.label,
        hint: t.id === theme ? "aktif" : "Ganti tampilan",
        icon: t.icon,
        run: () => {
          onThemeChange(t.id);
          onClose();
        },
      })),
    ];

    const convItems: Item[] = [...conversations]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((c) => ({
        key: `conv:${c.id}`,
        label: c.title,
        hint: `${c.messageCount ?? c.messages.length} pesan`,
        icon: <Search size={15} aria-hidden="true" />,
        run: () => {
          onSelectConversation(c.id);
          onClose();
        },
      }));

    const all = [...actions, ...convItems];
    if (!q) return all;
    return all.filter((it) => it.label.toLowerCase().includes(q));
  }, [query, conversations, theme, onNewChat, onClose, onThemeChange, onSelectConversation]);

  const safeIndex = items.length === 0 ? 0 : Math.min(index, items.length - 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[12vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pencarian dan perintah"
        className="w-full max-w-lg overflow-hidden rounded-[16px] border border-line bg-surface shadow-xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex(items.length ? (safeIndex + 1) % items.length : 0);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex(items.length ? (safeIndex - 1 + items.length) % items.length : 0);
          } else if (e.key === "Enter") {
            e.preventDefault();
            items[safeIndex]?.run();
          }
        }}
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={16} aria-hidden="true" className="text-muted" />
          <label htmlFor="palette-input" className="sr-only">
            Cari percakapan atau jalankan perintah
          </label>
          <input
            id="palette-input"
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder="Cari percakapan atau perintah"
            className="h-12 flex-1 bg-transparent text-[14px] text-ink placeholder:text-muted focus:outline-none"
          />
          <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-[10.5px] text-muted">
            Esc
          </kbd>
        </div>

        <ul
          className="scroll-thin max-h-[320px] overflow-y-auto p-1.5"
          role="listbox"
          aria-label="Hasil"
        >
          {items.length === 0 ? (
            <li className="px-3 py-6 text-[13px] leading-relaxed text-muted">
              Tidak ada yang cocok dengan &quot;{query.trim()}&quot;. Coba kata lain.
            </li>
          ) : (
            items.map((it, i) => (
              <li key={it.key}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === safeIndex}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => it.run()}
                  className={`flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] transition-colors ${
                    i === safeIndex ? "bg-surface2 text-ink" : "text-ink/85 hover:bg-surface2"
                  }`}
                >
                  <span className="text-muted" aria-hidden="true">
                    {it.icon}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  <span className="shrink-0 text-[11.5px] text-muted">{it.hint}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
