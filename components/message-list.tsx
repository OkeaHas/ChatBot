"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, FileText, RotateCcw } from "lucide-react";
import { copyText } from "@/lib/clipboard";
import MarkdownMessage from "./markdown";
import AttachmentImage from "./attachment-image";
import type { ChatMessage } from "@/lib/types";

interface Props {
  messages: ChatMessage[];
  onRegenerate: () => void;
  streaming: boolean;
}

function timeLabel(ts: number) {
  return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(ts);
}

function CopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyText(content);
        setCopied(ok);
        if (ok) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1600);
        }
      }}
      className="flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-[12px] text-muted transition-colors hover:bg-surface2 hover:text-ink sm:min-h-0 sm:px-1.5"
      aria-label={copied ? "Balasan tersalin" : "Salin balasan"}
    >
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      {copied ? "Tersalin" : "Salin"}
    </button>
  );
}

export default function MessageList({ messages, onRegenerate, streaming }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);

  const last = messages[messages.length - 1];
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !nearBottom.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, last?.content]);

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="scroll-thin min-h-0 flex-1 overflow-y-auto"
      role="log"
      aria-label="Percakapan"
      aria-live="polite"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-3 py-6 sm:px-5">
        {messages.map((m) => {
          if (m.role === "user") {
            return (
              <div key={m.id} className="flex flex-col items-end gap-1.5">
                {m.attachments && m.attachments.length > 0 && (
                  <ul className="flex max-w-[88%] flex-wrap justify-end gap-2" aria-label="Lampiran pesan">
                    {m.attachments.map((a) => (
                      <li key={a.id}>
                        {a.kind === "file" || (a.mime && !a.mime.startsWith("image/")) ? (
                          <span className="flex items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-2 text-[12.5px] text-ink">
                            <FileText size={15} aria-hidden="true" className="shrink-0 text-muted" />
                            <span className="max-w-[220px] truncate" title={a.name}>
                              {a.name}
                            </span>
                          </span>
                        ) : (
                          <AttachmentImage
                            att={a}
                            className="h-auto max-h-64 w-auto max-w-[280px] rounded-[12px] border border-line"
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {m.content && (
                  <div className="max-w-[88%] whitespace-pre-wrap rounded-[16px] bg-surface2 px-4 py-2.5 text-[15px] leading-relaxed text-ink">
                    {m.content}
                  </div>
                )}
              </div>
            );
          }

          const isStreaming = m.status === "streaming";
          return (
            <article
              key={m.id}
              className="rounded-[16px] border border-line bg-surface px-4 py-3"
              aria-label="Balasan asisten"
            >
              <header className="mb-2 flex items-center justify-between gap-3">
                <span className="text-[12px] text-muted">
                  ChatDSC{m.model ? ` / ${m.model}` : ""} · {timeLabel(m.createdAt)}
                </span>
                <div className="flex items-center gap-1">
                  {m.content.length > 0 && <CopyButton content={m.content} />}
                  {!streaming && m.id === lastAssistantId && m.content.length > 0 && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-[12px] text-muted transition-colors hover:bg-surface2 hover:text-ink sm:min-h-0 sm:px-1.5"
                      aria-label="Buat ulang balasan"
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      Ulangi
                    </button>
                  )}
                </div>
              </header>

              {m.content.length > 0 ? (
                <MarkdownMessage content={m.content} />
              ) : isStreaming ? (
                <p className="text-[15px] text-muted">Menyusun balasan...</p>
              ) : null}

              {isStreaming && m.content.length > 0 && (
                <span
                  className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-accent"
                  aria-hidden="true"
                />
              )}

              {m.status === "stopped" && (
                <p className="mt-2 text-[12px] text-muted">Dihentikan sebelum selesai.</p>
              )}
              {m.status === "error" && (
                <p className="mt-2 text-[12px] text-muted">
                  Balasan gagal dimuat. Coba tekan Ulangi.
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
