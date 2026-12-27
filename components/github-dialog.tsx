"use client";

import { useEffect, useRef, useState } from "react";
import { GitBranch, Link2 } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function GithubDialog({ open, onClose, onDone }: Props) {
  if (!open) return null;
  return <GithubDialogInner onClose={onClose} onDone={onDone} />;
}

function GithubDialogInner({ onClose, onDone }: Omit<Props, "open">) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  async function submit() {
    const raw = value.trim();
    if (!raw) {
      setError("Tempel URL repositori GitHub dulu.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/github/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw }),
      });
      const data = (await res.json()) as {
        document?: { nama: string; jumlahChunk: number; files: number; branch: string };
        error?: string;
      };
      if (!res.ok || !data.document) {
        setError(data.error ?? "Gagal membaca repo GitHub.");
        return;
      }
      onDone(
        `${data.document.nama} diimpor ke Dokumen (${data.document.files} file, ${data.document.jumlahChunk} chunk).`,
      );
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-[16vh]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add From GitHub"
        className="w-full max-w-md rounded-[16px] border border-line bg-surface p-4 shadow-xl"
      >
        <div className="flex items-center gap-2">
          <GitBranch size={17} aria-hidden="true" className="text-muted" />
          <h2 className="text-[15px] font-semibold text-ink">Add From GitHub</h2>
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Tempel link repo GitHub <span className="font-medium text-ink">publik</span>. Isi file teksnya
          dibaca dan masuk ke Dokumen supaya bisa dikutip saat chat.
        </p>

        <label htmlFor="github-url" className="mt-3 block text-[12.5px] font-medium text-ink">
          URL repositori
        </label>
        <div className="mt-1 flex items-center gap-2 rounded-[10px] border border-line bg-bg px-2.5 focus-within:border-accent">
          <Link2 size={15} aria-hidden="true" className="shrink-0 text-muted" />
          <input
            id="github-url"
            ref={inputRef}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="https://github.com/owner/repo"
            className="h-11 min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-muted focus:outline-none"
          />
        </div>

        {error && (
          <p className="mt-2 text-[12px] leading-relaxed text-ink" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-[10px] border border-line bg-surface2 px-3.5 text-[13px] text-ink transition-colors hover:border-ink/25"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={loading}
            className="h-10 rounded-[10px] bg-accent px-3.5 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Membaca repo..." : "Impor"}
          </button>
        </div>
      </div>
    </div>
  );
}
