"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, FolderPlus, Plus, Search, Trash2 } from "lucide-react";

export interface ProjectItem {
  id: number;
  nama: string;
  deskripsi: string;
  instruksi: string;
  chatCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
  projectId?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  onProjectsChange: (list: ProjectItem[]) => void;
  conversations: ChatSummary[];
  onNewChatInProject: (project: ProjectItem) => void;
  onOpenChat: (id: string) => void;
}

type SortKey = "baru" | "lama" | "nama";

export default function ProjectsDialog({
  open,
  onClose,
  projects,
  onProjectsChange,
  conversations,
  onNewChatInProject,
  onOpenChat,
}: Props) {
  if (!open) return null;
  return (
    <ProjectsDialogInner
      onClose={onClose}
      projects={projects}
      onProjectsChange={onProjectsChange}
      conversations={conversations}
      onNewChatInProject={onNewChatInProject}
      onOpenChat={onOpenChat}
    />
  );
}

function timeLabel(s: string): string {
  if (!s) return "";
  const d = new Date(s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

function ProjectsDialogInner({
  onClose,
  projects,
  onProjectsChange,
  conversations,
  onNewChatInProject,
  onOpenChat,
}: Omit<Props, "open">) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("baru");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const selected = useMemo(() => projects.find((p) => p.id === selectedId) ?? null, [projects, selectedId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? projects.filter((p) => p.nama.toLowerCase().includes(q)) : [...projects];
    if (sort === "nama") return list.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    if (sort === "lama") return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [projects, query, sort]);

  const projectChats = useMemo(() => {
    if (!selected) return [];
    return conversations
      .filter((c) => c.projectId === String(selected.id))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [selected, conversations]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      const data = (await res.json()) as { projects?: ProjectItem[] };
      if (res.ok && data.projects) onProjectsChange(data.projects);
    } catch {
      // biarkan daftar lama
    }
  }, [onProjectsChange]);

  async function createProject() {
    const nama = newName.trim();
    if (!nama) {
      setError("Nama proyek wajib diisi.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama }),
      });
      const data = (await res.json()) as { project?: ProjectItem; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? "Gagal membuat proyek.");
        return;
      }
      onProjectsChange([data.project, ...projects]);
      setCreating(false);
      setNewName("");
      setSelectedId(data.project.id);
    } catch {
      setError("Gagal membuat proyek.");
    } finally {
      setBusy(false);
    }
  }

  async function saveProject(patch: { nama?: string; instruksi?: string }) {
    if (!selected) return;
    const next = { ...selected, ...patch };
    onProjectsChange(projects.map((p) => (p.id === selected.id ? next : p)));
    try {
      await fetch(`/api/projects/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    } catch {
      void refresh();
    }
  }

  async function removeProject() {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${selected.id}`, { method: "DELETE" });
      if (res.ok) {
        onProjectsChange(projects.filter((p) => p.id !== selected.id));
        setSelectedId(null);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[8vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Projects"
        className="flex max-h-[82vh] w-full max-w-xl flex-col rounded-[16px] border border-line bg-surface p-4 shadow-xl"
      >
        {selected ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Kembali ke daftar proyek"
                className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:text-ink"
              >
                <ArrowLeft size={15} aria-hidden="true" />
              </button>
              <input
                value={selected.nama}
                onChange={(e) => saveProject({ nama: e.target.value })}
                aria-label="Nama proyek"
                className="h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-bg px-3 text-[15px] font-semibold text-ink focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-[10px] border border-line bg-surface2 px-3 text-[12px] text-ink transition-colors hover:border-ink/25"
              >
                Tutup
              </button>
            </div>

            <div className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto">
              <label className="block text-[12.5px] font-medium text-ink" htmlFor="project-instruksi">
                Instruksi proyek
              </label>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                Dipakai sebagai system prompt untuk percakapan baru di proyek ini.
              </p>
              <textarea
                id="project-instruksi"
                value={selected.instruksi}
                onChange={(e) => saveProject({ instruksi: e.target.value })}
                rows={4}
                placeholder="Contoh: Kamu asisten untuk proyek skripsi tentang ... Jawab ringkas, pakai bahasa Indonesia."
                className="scroll-thin mt-1.5 w-full resize-y rounded-[10px] border border-line bg-bg px-3 py-2 text-[13px] leading-relaxed text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />

              <div className="mt-4 flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-medium text-ink">
                  Percakapan di proyek ini ({projectChats.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onNewChatInProject(selected);
                    onClose();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-accent px-3 text-[12.5px] font-medium text-accentOn transition-opacity hover:opacity-90"
                >
                  <Plus size={14} aria-hidden="true" />
                  Percakapan baru
                </button>
              </div>

              {projectChats.length === 0 ? (
                <p className="py-5 text-center text-[12.5px] text-muted">
                  Belum ada percakapan di proyek ini.
                </p>
              ) : (
                <ul className="mt-2 flex flex-col gap-1">
                  {projectChats.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChat(c.id);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] text-ink transition-colors hover:bg-surface2"
                      >
                        <span className="truncate">{c.title}</span>
                        <span className="shrink-0 text-[11.5px] text-muted">
                          {new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short" }).format(c.updatedAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={removeProject}
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[12.5px] text-ink transition-colors hover:border-ink/25 disabled:opacity-50"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Hapus proyek
                </button>
                <p className="mt-1 text-[11.5px] text-muted">
                  Percakapan di dalamnya tidak ikut dihapus, hanya dilepas dari proyek.
                </p>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-ink">Projects</h2>
              <button
                type="button"
                onClick={onClose}
                className="ml-auto h-9 rounded-[10px] border border-line bg-surface2 px-3 text-[12px] text-ink transition-colors hover:border-ink/25"
              >
                Tutup
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[160px] flex-1">
                <Search
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari proyek"
                  aria-label="Cari proyek"
                  className="h-9 w-full rounded-[10px] border border-line bg-bg pl-8 pr-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                aria-label="Urutkan proyek"
                className="h-9 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink focus:border-accent focus:outline-none"
              >
                <option value="baru">Terbaru</option>
                <option value="lama">Terlama</option>
                <option value="nama">Nama A–Z</option>
              </select>
              <button
                type="button"
                onClick={() => setCreating((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-accent px-3 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90"
              >
                <FolderPlus size={15} aria-hidden="true" />
                New Project
              </button>
            </div>

            {creating && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !busy) void createProject();
                  }}
                  placeholder="Nama proyek"
                  aria-label="Nama proyek baru"
                  className="h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-bg px-2.5 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void createProject()}
                  disabled={busy}
                  className="h-9 rounded-[10px] border border-line bg-surface px-3 text-[12.5px] text-ink transition-colors hover:border-ink/25 disabled:opacity-50"
                >
                  {busy ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            )}
            {error && (
              <p className="mt-2 text-[12px] text-ink" role="alert">
                {error}
              </p>
            )}

            <div className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-muted">
                  {query.trim() ? "Tidak ada proyek yang cocok." : "Belum ada proyek. Tekan New Project."}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {filtered.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className="flex w-full items-start justify-between gap-2 rounded-[12px] border border-line bg-bg px-3 py-2.5 text-left transition-colors hover:border-accent/50 hover:bg-surface2"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium text-ink">{p.nama}</span>
                          <span className="mt-0.5 block text-[11.5px] text-muted">
                            {p.chatCount} percakapan · dibuat {timeLabel(p.createdAt)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
