"use client";

import { useEffect, useRef, useState } from "react";
import { GitBranch, Link2 } from "lucide-react";

interface Props {
  open: boolean;
  onClose: () => void;
  onAdd: (url: string, name: string) => void;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i;

export function normalizeGithubImageUrl(
  input: string,
): { ok: true; url: string; name: string } | { ok: false; message: string } {
  const raw = input.trim();
  if (!raw) return { ok: false, message: "Tempel link gambar dari GitHub dulu." };

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, message: "Link tidak valid. Contoh: https://github.com/user/repo/blob/main/gambar.png" };
  }

  const host = parsed.hostname.toLowerCase();
  let finalUrl = parsed.toString();

  if (host === "github.com" || host === "www.github.com") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    // /owner/repo/blob/<ref>/<path> atau /owner/repo/raw/<ref>/<path>
    const kindIndex = parts.findIndex((p, i) => i === 2 && (p === "blob" || p === "raw"));
    if (kindIndex !== 2 || parts.length < 5) {
      return {
        ok: false,
        message: "Link harus ke satu file gambar (github.com/user/repo/blob/branch/file.png), bukan ke halaman repo.",
      };
    }
    const [owner, repo, , ref, ...rest] = parts;
    finalUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${rest.join("/")}`;
  } else if (host !== "raw.githubusercontent.com") {
    return {
      ok: false,
      message: "Cuma menerima link github.com atau raw.githubusercontent.com.",
    };
  }

  if (!IMAGE_EXT.test(new URL(finalUrl).pathname)) {
    return {
      ok: false,
      message: "File harus gambar: png, jpg, jpeg, webp, gif, avif, atau svg.",
    };
  }

  const name = decodeURIComponent(new URL(finalUrl).pathname.split("/").pop() || "gambar");
  return { ok: true, url: finalUrl, name };
}

export default function GithubDialog({ open, onClose, onAdd }: Props) {
  if (!open) return null;
  return <GithubDialogInner onClose={onClose} onAdd={onAdd} />;
}

function GithubDialogInner({ onClose, onAdd }: Omit<Props, "open">) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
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

  function submit() {
    const res = normalizeGithubImageUrl(value);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onAdd(res.url, res.name);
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
        aria-label="Tambah gambar dari GitHub"
        className="w-full max-w-md rounded-[16px] border border-line bg-surface p-4 shadow-xl"
      >
        <div className="flex items-center gap-2">
          <GitBranch size={17} aria-hidden="true" className="text-muted" />
          <h2 className="text-[15px] font-semibold text-ink">Tambah gambar dari GitHub</h2>
        </div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Tempel link file gambar. Link <span className="font-mono text-[11.5px]">github.com/.../blob/...</span>{" "}
          otomatis diubah ke raw.
        </p>

        <label htmlFor="github-url" className="mt-3 block text-[12.5px] font-medium text-ink">
          Link gambar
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
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="https://github.com/user/repo/blob/main/foto.png"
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
            onClick={submit}
            className="h-10 rounded-[10px] bg-accent px-3.5 text-[13px] font-medium text-accentOn transition-opacity hover:opacity-90"
          >
            Tambahkan
          </button>
        </div>
      </div>
    </div>
  );
}
