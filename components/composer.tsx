"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  FileText,
  GitBranch,
  Globe,
  Plus,
  Square,
  Upload,
  X,
} from "lucide-react";
import AttachmentImage from "./attachment-image";
import DocumentsDialog from "./documents-dialog";
import GithubDialog from "./github-dialog";
import type { Attachment } from "@/lib/types";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  streaming: boolean;
  focusToken: number;
  placeholder?: string;
  attachments: Attachment[];
  onAddFiles: (files: File[]) => void;
  onRemoveAttachment: (id: string) => void;
  notice?: string | null;
  demo?: boolean;
  webSearch: boolean;
  onToggleWebSearch: () => void;
  memory: boolean;
  onToggleMemory: () => void;
  rag: boolean;
  onToggleRag: () => void;
}

function ToggleChip({
  active,
  onClick,
  label,
  title,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  title: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`inline-flex h-9 items-center gap-2 rounded-[10px] border px-3 text-[12.5px] transition-colors ${
        active
          ? "border-accent/70 bg-accent/12 font-medium text-ink"
          : "border-line bg-surface text-muted hover:border-ink/25 hover:text-ink"
      }`}
    >
      <span className={active ? "shrink-0 text-accent" : "shrink-0"} aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
      <span
        className={`grid shrink-0 place-items-center transition-opacity ${active ? "opacity-100" : "opacity-0"}`}
        aria-hidden="true"
      >
        <Check size={14} strokeWidth={2.5} className="text-accent" />
      </span>
    </button>
  );
}

export default function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  streaming,
  focusToken,
  placeholder = "Tulis pesan ke ChatDSC",
  attachments,
  onAddFiles,
  onRemoveAttachment,
  notice,
  demo = false,
  webSearch,
  onToggleWebSearch,
  memory,
  onToggleMemory,
  rag,
  onToggleRag,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [githubOpen, setGithubOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  useEffect(() => {
    if (focusToken > 0) ref.current?.focus();
  }, [focusToken]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointer(e: PointerEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!streaming && canSend) onSubmit();
    }
  }

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !streaming;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-4 pt-2 sm:px-5">
      {attachments.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Lampiran yang akan dikirim">
          {attachments.map((a) => (
            <li key={a.id} className="relative">
              {a.kind === "file" || (a.mime && !a.mime.startsWith("image/")) ? (
                <span className="flex h-20 max-w-[220px] items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[12.5px] text-ink">
                  <FileText size={16} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="truncate" title={a.name}>
                    {a.name}
                  </span>
                </span>
              ) : (
                <AttachmentImage att={a} className="h-20 w-20 rounded-[10px] object-cover" />
              )}
              <button
                type="button"
                onClick={() => onRemoveAttachment(a.id)}
                aria-label={`Hapus lampiran ${a.name}`}
                title="Hapus lampiran"
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-colors hover:border-ink/30"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="glass-surface rounded-[16px] border border-line bg-surface p-2 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
        <div className="flex items-end gap-2">
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Tambah lampiran"
              title="Tambah lampiran"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface text-muted transition-colors hover:border-ink/25 hover:text-ink"
            >
              <Plus size={18} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Tambah lampiran"
                className="absolute bottom-12 left-0 z-30 w-[220px] rounded-[14px] border border-line bg-surface p-1.5 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    fileRef.current?.click();
                  }}
                  className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] text-ink transition-colors hover:bg-surface2"
                >
                  <Upload size={15} aria-hidden="true" className="text-muted" />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setGithubOpen(true);
                  }}
                  className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] text-ink transition-colors hover:bg-surface2"
                >
                  <GitBranch size={15} aria-hidden="true" className="text-muted" />
                  <span>Add From GitHub</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setDocsOpen(true);
                  }}
                  className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] text-ink transition-colors hover:bg-surface2"
                >
                  <BookOpen size={15} aria-hidden="true" className="text-muted" />
                  <span>Dokumen</span>
                </button>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) onAddFiles(files);
                e.target.value = "";
              }}
            />
          </div>

          <label htmlFor="composer" className="sr-only">
            Pesan
          </label>
          <textarea
            id="composer"
            ref={ref}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            className="scroll-thin max-h-[220px] min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed text-ink placeholder:text-muted focus:outline-none focus-visible:outline-none"
          />

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Hentikan balasan"
              title="Hentikan balasan"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface2 text-ink transition-colors hover:border-ink/30"
            >
              <Square size={16} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => canSend && onSubmit()}
              disabled={!canSend}
              aria-label="Kirim pesan"
              title="Kirim pesan"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accentOn transition-opacity hover:opacity-90 disabled:opacity-35"
            >
              <ArrowUp size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 px-1" role="group" aria-label="Opsi jawaban">
        <ToggleChip
          active={webSearch}
          onClick={onToggleWebSearch}
          label="Web search"
          title={webSearch ? "Web search aktif" : "Aktifkan web search"}
          icon={<Globe size={15} strokeWidth={1.75} />}
        />
        <ToggleChip
          active={memory}
          onClick={onToggleMemory}
          label="Memory"
          title={memory ? "Memory aktif" : "Aktifkan memory"}
          icon={<Brain size={15} strokeWidth={1.75} />}
        />
        <ToggleChip
          active={rag}
          onClick={onToggleRag}
          label="Dokumen"
          title={rag ? "Dokumen RAG aktif" : "Aktifkan dokumen RAG"}
          icon={<BookOpen size={15} strokeWidth={1.75} />}
        />
      </div>

      <DocumentsDialog open={docsOpen} onClose={() => setDocsOpen(false)} />

      {(localNotice ?? notice) && (
        <p className="mt-2 px-1 text-[12px] text-ink" role="status">
          {localNotice ?? notice}
        </p>
      )}

      <p className="mt-2 px-1 text-[12px] text-muted">
        Enter untuk kirim, Shift+Enter baris baru.
        {demo ? " Mode demo: AI gateway belum dikonfigurasi, balasan masih simulasi." : ""}
      </p>

      <GithubDialog
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        onDone={(message) => {
          setLocalNotice(message);
          setGithubOpen(false);
        }}
      />
    </div>
  );
}
