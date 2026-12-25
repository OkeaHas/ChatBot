"use client";

import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { loadAttachmentBlob } from "@/lib/attachments-db";
import type { Attachment } from "@/lib/types";

interface Props {
  att: Attachment;
  className?: string;
}

export default function AttachmentImage({ att, className = "" }: Props) {
  const [src, setSrc] = useState<string | null>(
    att.source === "github" ? (att.url ?? null) : null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (att.source !== "upload") return;
    let objectUrl: string | null = null;
    let cancelled = false;

    loadAttachmentBlob(att.id)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [att.id, att.source]);

  if (failed) {
    return (
      <span className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-[10px] border border-line bg-surface2 px-1 text-center text-[10px] leading-tight text-muted">
        <ImageOff size={16} aria-hidden="true" />
        {att.name.slice(0, 18)}
      </span>
    );
  }

  if (!src) {
    return (
      <span
        aria-hidden="true"
        className="block animate-pulse rounded-[10px] border border-line bg-surface2"
        style={{ width: att.width ?? 160, height: att.height ?? 80 }}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={att.name}
      width={att.width ?? 320}
      height={att.height ?? 240}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
