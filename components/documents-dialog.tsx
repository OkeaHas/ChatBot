"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, RefreshCw, Trash2, Upload } from "lucide-react";

interface Doc {
  id: number;
  nama: string;
  mime: string;
  ukuran: number;
  jumlahChunk: number;
  terEmbed: number;
  status: string;
  error: string | null;
  createdAt: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(d: Doc): string {
  if (d.status === "ok") return `${d.terEmbed}/${d.jumlahChunk} chunk siap`;
  if (d.status === "processing") return `Memproses ${d.terEmbed}/${d.jumlahChunk} chunk`;
  if (d.status === "partial") return `${d.terEmbed}/${d.jumlahChunk} chunk`;
  return d.error ? `Gagal: ${d.error}` : "Gagal";
}

export default function DocumentsDialog({ open, onClose }: Props) {
  if (!open) return null;
  return <DocumentsDialogInner onClose={onClose} />;
}

function DocumentsDialogInner({ onClose }: { onClose: () => void }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [embedReady, setEmbedReady] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (silent = false) => {
    try {
      const res = await fetch("/api/documents", { cache: "no-store" });
      const data = (await res.json()) as { documents?: Doc[]; embedConfigured?: boolean; error?: string };
      if (!res.ok) {
        if (!silent) setError(data.error ?? "Gagal memuat dokumen.");
        return;
      }
      setDocs(data.documents ?? []);
      setEmbedReady(Boolean(data.embedConfigured));
    } catch {
      if (!silent) setError("Gagal memuat dokumen.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      try {
        const res = await fetch("/api/documents", { cache: "no-store" });
        const data = (await res.json()) as { documents?: Doc[]; embedConfigured?: boolean; error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Gagal memuat dokumen.");
          return;
        }
        setDocs(data.documents ?? []);
        setEmbedReady(Boolean(data.embedConfigured));
      } catch {
        if (!cancelled) setError("Gagal memuat dokumen.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const pending = docs.some((d) => d.status === "processing");
    if (!pending) return;
    const timer = setInterval(() => void refresh(true), 4000);
    return () => clearInterval(timer);
  }, [docs, refresh]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setUploading(true);
    setError(null);
    for (const file of files) {
      const form = new FormData();
      form.append("file", file);
      try {
        const res = await fetch("/api/documents", { method: "POST", body: form });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error ?? `Gagal upload ${file.name}.`);
          break;
        }
      } catch {
        setError(`Gagal upload ${file.name}.`);
        break;
      }
    }
    setUploading(false);
    await refresh();
  }

  async function remove(id: number) {
    setBusyId(id);
    try {
      await fetch(`/api/documents?id=${id}`, { method: "DELETE" });
      setDocs((prev) => prev.filter((d) => d.id !== id));
    } finally {
      setBusyId(null);
    }
  }

  async function reembed(id: number) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/documents/${id}/embed`, { method: "POST" });
      if (res.ok) {
        setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, status: "processing", error: null } : d)));
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[10vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Dokumen untuk RAG"
        className="flex max-h-[78vh] w-full max-w-lg flex-col rounded-[16px] border border-line bg-surface p-4 shadow-xl"
      >
        <div className="flex items-center gap-2">
          <BookOpen size={17} aria-hidden="true" className="text-muted" />
          <h2 className="text-[15px] font-semibold text-ink">Dokumen RAG</h2>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto h-8 rounded-[10px] border border-line bg-surface2 px-2.5 text-[12px] text-ink transition-colors hover:border-ink/25"
          >
            Tutup
          </button>
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Upload dokumen teks atau kode (txt, md, csv, json, pdf, docx, cpp, java, py, dan lain-lain). Teks dipecah jadi chunk lalu di-embed supaya
          bisa dikutip saat chat dengan toggle <span className="font-medium text-ink">Dokumen</span> aktif.
        </p>

        <div className="mt-3 flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".txt,.md,.markdown,.csv,.json,.pdf,.docx,.c,.h,.cc,.cpp,.cxx,.hpp,.java,.py,.js,.ts,.tsx,.jsx,.go,.rs,.cs,.php,.rb,.swift,.kt,.dart,.sql,.sh,.yml,.yaml,.toml,.xml,.html,.css,.vue,.svelte,text/plain,application/pdf"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void upload(files);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading || !embedReady}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] bg-accent px-3 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Upload size={15} aria-hidden="true" />
            {uploading ? "Mengunggah..." : "Pilih dokumen"}
          </button>
          <span className="text-[12px] text-muted">Maks 10 MB per file</span>
        </div>

        {!embedReady && (
          <p className="mt-2 text-[12px] leading-relaxed text-ink" role="alert">
            Embedding belum dikonfigurasi di server (EMBED_BASE_URL / EMBED_API_KEY).
          </p>
        )}
        {error && (
          <p className="mt-2 text-[12px] leading-relaxed text-ink" role="alert">
            {error}
          </p>
        )}

        <div className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-[12.5px] text-muted">Memuat...</p>
          ) : docs.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-muted">Belum ada dokumen.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {docs.map((d) => (
                <li
                  key={d.id}
                  className="flex items-start gap-2 rounded-[12px] border border-line bg-bg px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink" title={d.nama}>
                      {d.nama}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {formatSize(d.ukuran)} · {statusLabel(d)}
                    </p>
                    {d.error && d.status === "error" && (
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink">{d.error}</p>
                    )}
                  </div>
                  {(d.status === "error" || d.status === "partial") && (
                    <button
                      type="button"
                      onClick={() => reembed(d.id)}
                      disabled={busyId === d.id}
                      title="Lanjutkan embedding"
                      aria-label={`Lanjutkan embedding ${d.nama}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-line bg-surface text-muted transition-colors hover:text-ink disabled:opacity-40"
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(d.id)}
                    disabled={busyId === d.id}
                    title="Hapus dokumen"
                    aria-label={`Hapus dokumen ${d.nama}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-line bg-surface text-muted transition-colors hover:text-ink disabled:opacity-40"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
