"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  FolderKanban,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Conversation } from "@/lib/types";

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  collapsed: boolean;
  mobile: boolean;
  onToggleCollapse: () => void;
  onNewChat: () => void;
  onOpenProjects: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onCloseMobile: () => void;
  user?: { nama: string; email: string; role?: "admin" | "member" } | null;
  quotaText?: string;
  onLogout?: () => void;
}

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function groupConversations(list: Conversation[]) {
  const today = startOfToday();
  const weekAgo = today - 6 * 24 * 60 * 60 * 1000;
  const pinned = list.filter((c) => c.pinned);
  const rest = list.filter((c) => !c.pinned);
  return [
    { label: "Disematkan", items: pinned },
    { label: "Hari ini", items: rest.filter((c) => c.updatedAt >= today) },
    { label: "7 hari terakhir", items: rest.filter((c) => c.updatedAt < today && c.updatedAt >= weekAgo) },
    { label: "Lebih lama", items: rest.filter((c) => c.updatedAt < weekAgo) },
  ].filter((g) => g.items.length > 0);
}

export default function Sidebar({
  conversations,
  activeId,
  collapsed,
  mobile,
  onToggleCollapse,
  onNewChat,
  onOpenProjects,
  onSelect,
  onDelete,
  onTogglePin,
  onRename,
  onCloseMobile,
  user,
  quotaText,
  onLogout,
}: Props) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(
    () => [...conversations].sort((a, b) => b.updatedAt - a.updatedAt),
    [conversations],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((c) => c.title.toLowerCase().includes(q));
  }, [sorted, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  function startRename(c: Conversation) {
    setEditingId(c.id);
    setDraftTitle(c.title);
    requestAnimationFrame(() => inputRef.current?.select());
  }

  function commitRename(id: string) {
    const next = draftTitle.trim();
    if (next) onRename(id, next.slice(0, 80));
    setEditingId(null);
  }

  if (collapsed && !mobile) {
    return (
      <aside className="flex h-full w-[60px] shrink-0 flex-col items-center gap-2 border-r border-line bg-surface py-3">
        <Image
          src="/logo-dsc.png"
          alt="Logo Developer Student Club"
          width={32}
          height={32}
          className="h-8 w-8 shrink-0 rounded-[8px] object-contain"
        />
        <button
          type="button"
          onClick={onNewChat}
          aria-label="Percakapan baru"
          title="Percakapan baru"
          className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-accent text-accentOn transition-opacity hover:opacity-90"
        >
          <Plus size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onOpenProjects}
          aria-label="Projects"
          title="Projects"
          className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:border-ink/25 hover:text-ink"
        >
          <FolderKanban size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Lebarkan sidebar"
          aria-expanded={false}
          title="Lebarkan sidebar"
          className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
        >
          <PanelLeftOpen size={18} aria-hidden="true" />
        </button>
        <div className="mt-1 flex flex-1 flex-col gap-1 overflow-y-auto scroll-thin px-1">
          {sorted.slice(0, 14).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              aria-label={c.title}
              title={c.title}
              aria-current={c.id === activeId ? "true" : undefined}
              className={`grid h-10 w-10 place-items-center rounded-[10px] text-[13px] font-medium transition-colors ${
                c.id === activeId
                  ? "bg-surface2 text-ink ring-1 ring-accent"
                  : "text-muted hover:bg-surface2 hover:text-ink"
              }`}
            >
              {c.title.slice(0, 1).toUpperCase() || "?"}
            </button>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="flex h-full w-[272px] shrink-0 flex-col border-r border-line bg-surface"
      aria-label="Daftar percakapan"
    >
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/logo-dsc.png"
            alt="Logo Developer Student Club"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 rounded-[8px] object-contain"
          />
          <span className="font-display truncate text-[16px] font-bold tracking-tight">ChatDSC</span>
        </div>
        {mobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup daftar percakapan"
            className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
          >
            <X size={18} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Kecilkan sidebar"
            aria-expanded={true}
            title="Kecilkan sidebar"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink"
          >
            <PanelLeftClose size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={onNewChat}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-accent text-[14px] font-medium text-accentOn transition-opacity hover:opacity-90"
        >
          <Plus size={17} aria-hidden="true" />
          Percakapan baru
        </button>
        <button
          type="button"
          onClick={onOpenProjects}
          className="mt-2 flex h-10 w-full items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13.5px] text-ink transition-colors hover:bg-surface2"
        >
          <FolderKanban size={16} aria-hidden="true" className="text-muted" />
          Projects
        </button>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <label htmlFor="sidebar-search" className="sr-only">
            Cari percakapan
          </label>
          <input
            id="sidebar-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari percakapan"
            className="h-10 w-full rounded-[10px] border border-line bg-bg pl-9 pr-3 text-[13.5px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <nav className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.length === 0 ? (
          <div className="px-2 py-6 text-[13px] leading-relaxed text-muted">
            {query.trim()
              ? "Tidak ada percakapan yang cocok. Coba kata kunci lain."
              : "Belum ada percakapan. Tulis pesan pertama untuk memulai."}
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="mb-3">
              <h2 className="px-2.5 pb-1 pt-2 text-[11.5px] font-medium text-muted">{g.label}</h2>
              <ul className="flex flex-col gap-0.5">
                {g.items.map((c) => {
                  const active = c.id === activeId;
                  const editing = editingId === c.id;
                  return (
                    <li key={c.id} className="group flex items-center gap-0.5">
                      {editing ? (
                        <input
                          ref={inputRef}
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => commitRename(c.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(c.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          aria-label="Ubah judul percakapan"
                          className="h-10 min-w-0 flex-1 rounded-[10px] border border-accent bg-bg px-2.5 text-[13.5px] text-ink focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelect(c.id)}
                          aria-current={active ? "page" : undefined}
                          title={c.title}
                          className={`flex h-11 min-w-0 flex-1 items-center gap-2 rounded-[10px] px-2.5 text-left text-[13.5px] transition-colors md:h-10 ${
                            active
                              ? "bg-surface2 font-medium text-ink"
                              : "text-ink/85 hover:bg-surface2 hover:text-ink"
                          }`}
                        >
                          {active && (
                            <span className="h-4 w-[3px] shrink-0 rounded-full bg-accent" aria-hidden="true" />
                          )}
                          <span className="truncate">{c.title}</span>
                        </button>
                      )}

                      {!editing && (
                        <div className="flex items-center opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => onTogglePin(c.id)}
                            aria-label={c.pinned ? `Lepas sematan ${c.title}` : `Sematkan ${c.title}`}
                            title={c.pinned ? "Lepas sematan" : "Sematkan"}
                            className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink md:h-8 md:w-8"
                          >
                            {c.pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => startRename(c)}
                            aria-label={`Ubah judul ${c.title}`}
                            title="Ubah judul"
                            className="hidden h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink md:flex md:h-8 md:w-8"
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(c.id)}
                            aria-label={`Hapus percakapan ${c.title}`}
                            title="Hapus percakapan"
                            className="flex h-11 w-11 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-surface2 hover:text-ink md:h-8 md:w-8"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </nav>

      <div className="border-t border-line px-4 py-3">
        {user && (
          <p className="truncate text-[12.5px] font-medium text-ink" title={user.email}>
            {user.nama || user.email}
          </p>
        )}
        <p className="truncate text-[11.5px] text-muted" title={user?.email}>
          {user?.email ?? "Belum login"}
        </p>
        {quotaText && <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{quotaText}</p>}
        {user?.role === "admin" && (
          <Link
            href="/admin"
            onClick={onCloseMobile}
            className="mt-2 flex h-9 w-full items-center justify-center rounded-[10px] border border-line bg-surface text-[12.5px] text-ink transition-colors hover:border-ink/25"
          >
            Panel admin
          </Link>
        )}
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="mt-2 h-9 w-full rounded-[10px] border border-line bg-surface2 text-[12.5px] text-ink transition-colors hover:border-ink/25"
          >
            Keluar
          </button>
        )}
      </div>
    </aside>
  );
}
