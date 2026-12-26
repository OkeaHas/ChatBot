"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Composer from "./composer";
import CommandPalette from "./command-palette";
import Header from "./header";
import MessageList from "./message-list";
import Sidebar from "./sidebar";
import { DEFAULT_MODEL_ID } from "@/lib/models";
import { deleteAttachmentBlob, saveAttachmentBlob } from "@/lib/attachments-db";
import { loadPrefs, savePrefs } from "@/lib/storage";
import {
  apiJson,
  toConversation,
  toMessage,
  type ApiConvDTO,
  type ApiMsgDTO,
  type ApiUser,
  type MeResponse,
  type ModelsResponse,
} from "@/lib/api";
import type { Attachment, ChatMessage, Conversation, ModelInfo, Theme } from "@/lib/types";

const SUGGESTIONS = [
  "Tulis fungsi debounce di TypeScript",
  "Jelaskan cara kerja streaming SSE di Next.js",
  "Rundown seminar 3 jam untuk 60 peserta",
  "Bedakan props dan state di React",
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readImageSize(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({});
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

interface ChatStreamBody {
  conversationId?: string;
  content?: string;
  modelId?: string;
  systemPrompt?: string;
  temperature?: number;
  attachments?: Attachment[];
  regenerate?: boolean;
  webSearch?: boolean;
  memory?: boolean;
  rag?: boolean;
}

export default function ChatShell() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const [input, setInput] = useState("");
  const [ready, setReady] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [user, setUser] = useState<ApiUser | null>(null);
  const [quota, setQuota] = useState<{
    harian: number;
    terpakai: number;
    bulanan: number;
    terpakaiBulanan: number;
  } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);

  const [theme, setTheme] = useState<Theme>("light");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [defaultModelId, setDefaultModelId] = useState(DEFAULT_MODEL_ID);
  const [draftSys, setDraftSys] = useState("");
  const [draftTemp, setDraftTemp] = useState(0.7);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [webSearch, setWebSearch] = useState(false);
  const [memory, setMemory] = useState(false);
  const [rag, setRag] = useState(false);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const settingsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setActive = useCallback((conv: Conversation | null) => {
    activeIdRef.current = conv?.id ?? null;
    setActiveConv(conv);
  }, []);

  // muat data awal setelah hidrasi
  useEffect(() => {
    let cancelled = false;
    async function load() {
      let loadedModels: ModelInfo[] = [];
      try {
        const me = await apiJson<MeResponse>("/api/auth/me");
        if (cancelled) return;
        setUser(me.user);
        setQuota(me.quota);
        setAiConfigured(me.aiConfigured);
        const bannerParts: string[] = [];
        if (me.maintenance) bannerParts.push("Mode maintenance: pengiriman pesan dinonaktifkan sementara.");
        if (me.notice) bannerParts.push(me.notice);
        setBanner(bannerParts.length > 0 ? bannerParts.join(" ") : null);

        const [modelRes, convRes] = await Promise.all([
          apiJson<ModelsResponse>("/api/models").catch(() => ({ models: [], aiConfigured: me.aiConfigured })),
          apiJson<{ conversations: ApiConvDTO[] }>("/api/conversations").catch(() => ({ conversations: [] })),
        ]);
        if (cancelled) return;
        loadedModels = modelRes.models;
        setModels(modelRes.models);
        setConversations(convRes.conversations.map(toConversation));
      } catch {
        // 401 sudah diarahkan ke /login oleh apiJson
      }
      if (cancelled) return;

      const prefs = loadPrefs();
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(prefs.theme ?? (prefersDark ? "dark" : "light"));
      const savedModel = prefs.lastModelId;
      const savedStillValid =
        Boolean(savedModel) && (loadedModels.length === 0 || loadedModels.some((m) => m.id === savedModel));
      setDefaultModelId(savedStillValid ? savedModel! : (loadedModels[0]?.id ?? DEFAULT_MODEL_ID));
      setCollapsed(Boolean(prefs.sidebarCollapsed));
      setWebSearch(Boolean(prefs.webSearch));
      setMemory(Boolean(prefs.memory));
      setRag(Boolean(prefs.rag));
      setReady(true);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle("dark", theme === "dark");
    el.classList.toggle("glass", theme === "glass");
  }, [theme]);

  useEffect(() => {
    if (!ready) return;
    savePrefs({ theme, lastModelId: defaultModelId, sidebarCollapsed: collapsed, webSearch, memory, rag });
  }, [ready, theme, defaultModelId, collapsed, webSearch, memory, rag]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const res = await apiJson<{ conversations: ApiConvDTO[] }>("/api/conversations");
      setConversations(res.conversations.map(toConversation));
    } catch {
      // biarkan daftar lama
    }
  }, []);

  const syncAfterChat = useCallback(
    async (convId: string | null, keepActive: boolean) => {
      await refreshList();
      try {
        const me = await apiJson<MeResponse>("/api/auth/me");
        setQuota(me.quota);
      } catch {
        // abaikan
      }
      if (keepActive && convId && activeIdRef.current === convId) {
        try {
          const detail = await apiJson<{ conversation: ApiConvDTO; messages: ApiMsgDTO[] }>(
            `/api/conversations/${convId}`,
          );
          setActive(toConversation(detail.conversation));
          setMessages(detail.messages.map(toMessage));
        } catch {
          // tetap pakai state streaming
        }
      }
    },
    [refreshList, setActive],
  );

  const runChat = useCallback(
    async (body: ChatStreamBody, tempAssistantId: string, convIdHint: string | null) => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setStreaming(true);
      setChatError(null);
      let convId = convIdHint;

      const patchAssistant = (patch: Partial<ChatMessage>) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempAssistantId ? { ...m, ...patch } : m)),
        );
      };

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (res.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (!res.ok || !res.body) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Permintaan gagal (HTTP ${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) >= 0) {
            const raw = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);

            let event = "message";
            let dataStr = "";
            for (const line of raw.split("\n")) {
              if (line.startsWith("event:")) event = line.slice(6).trim();
              else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;

            let data: Record<string, unknown>;
            try {
              data = JSON.parse(dataStr) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (event === "meta") {
              if (typeof data.searchError === "string" && data.searchError) {
                setSearchNotice(data.searchError);
              } else if (typeof data.ragError === "string" && data.ragError) {
                setSearchNotice(data.ragError);
              }
              if (data.conversationId) {
                const realId = String(data.conversationId);
                convId = realId;
                // Percakapan baru: stub "pending" -> id asli, supaya pesan berikutnya
                // masuk ke percakapan yang sama (tidak bikin percakapan kedua).
                if (activeIdRef.current === null) {
                  activeIdRef.current = realId;
                  setActiveConv((prev) =>
                    prev && prev.id === "pending" ? { ...prev, id: realId } : prev,
                  );
                }
              }
            } else if (event === "delta") {
              const txt = String(data.text ?? "");
              if (txt) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === tempAssistantId ? { ...m, content: m.content + txt } : m,
                  ),
                );
              }
            } else if (event === "done") {
              patchAssistant({ status: "done" });
            } else if (event === "stopped") {
              patchAssistant({ status: "stopped" });
            } else if (event === "error") {
              setChatError(String(data.message ?? "AI gagal menjawab."));
              patchAssistant({ status: "error" });
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          patchAssistant({ status: "stopped" });
        } else {
          setChatError(err instanceof Error ? err.message : "Gagal mengirim pesan.");
          patchAssistant({ status: "error" });
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
        void syncAfterChat(convId, true);
      }
    },
    [syncAfterChat],
  );

  const newChat = useCallback(() => {
    stopStreaming();
    setActive(null);
    setMessages([]);
    setInput("");
    setPendingAttachments([]);
    setAttachmentNotice(null);
    setChatError(null);
    setMobileSidebarOpen(false);
    setFocusToken((t) => t + 1);
  }, [setActive, stopStreaming]);

  const selectConversation = useCallback(
    async (id: string) => {
      if (id === activeIdRef.current) {
        setMobileSidebarOpen(false);
        return;
      }
      stopStreaming();
      setMobileSidebarOpen(false);
      setChatError(null);
      try {
        const detail = await apiJson<{ conversation: ApiConvDTO; messages: ApiMsgDTO[] }>(
          `/api/conversations/${id}`,
        );
        setActive(toConversation(detail.conversation));
        setMessages(detail.messages.map(toMessage));
      } catch (err) {
        setChatError(err instanceof Error ? err.message : "Gagal memuat percakapan.");
      }
    },
    [setActive, stopStreaming],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      if (activeIdRef.current === id) stopStreaming();
      try {
        await apiJson(`/api/conversations/${id}`, { method: "DELETE" });
      } catch {
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeIdRef.current === id) {
        setActive(null);
        setMessages([]);
      }
    },
    [setActive, stopStreaming],
  );

  const togglePin = useCallback(async (id: string) => {
    const target = conversations.find((c) => c.id === id);
    if (!target) return;
    const next = !target.pinned;
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, pinned: next } : c)));
    setActiveConv((cur) => (cur && cur.id === id ? { ...cur, pinned: next } : cur));
    try {
      await apiJson(`/api/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ pinned: next }),
      });
    } catch {
      await refreshList();
    }
  }, [conversations, refreshList]);

  const renameConversation = useCallback(async (id: string, title: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    setActiveConv((cur) => (cur && cur.id === id ? { ...cur, title } : cur));
    try {
      await apiJson(`/api/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      });
    } catch {
      await refreshList();
    }
  }, [refreshList]);

  const addFiles = useCallback(async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) {
      setAttachmentNotice("Hanya gambar yang bisa dilampirkan untuk sekarang.");
      return;
    }
    const accepted = images.filter((f) => f.size <= MAX_IMAGE_BYTES);
    const tooBig = images.filter((f) => f.size > MAX_IMAGE_BYTES);
    if (accepted.length === 0) {
      setAttachmentNotice(
        `Gambar lebih dari 5 MB tidak bisa dilampirkan: ${tooBig.map((f) => f.name).join(", ")}.`,
      );
      return;
    }
    const notes: string[] = [];
    if (tooBig.length > 0) {
      notes.push(`Dilewati karena lebih dari 5 MB: ${tooBig.map((f) => f.name).join(", ")}.`);
    }
    if (images.length < files.length) notes.push("File selain gambar dilewati.");
    setAttachmentNotice(notes.length > 0 ? notes.join(" ") : null);

    const added: Attachment[] = [];
    for (const f of accepted) {
      const id = uid();
      try {
        await saveAttachmentBlob(id, f);
        const dims = await readImageSize(f);
        added.push({
          id,
          name: f.name,
          mime: f.type || "image/*",
          size: f.size,
          source: "upload",
          width: dims.width,
          height: dims.height,
        });
      } catch {
        setAttachmentNotice("Gagal menyimpan gambar di browser (IndexedDB).");
      }
    }
    if (added.length > 0) setPendingAttachments((prev) => [...prev, ...added]);
  }, []);

  const removeAttachment = useCallback((id: string) => {
    void deleteAttachmentBlob(id).catch(() => {});
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const addGithubAttachment = useCallback((url: string, name: string) => {
    setPendingAttachments((prev) => [
      ...prev,
      { id: uid(), name, mime: "image/*", size: 0, source: "github", url },
    ]);
    setAttachmentNotice(null);
  }, []);

  const sendMessage = useCallback(() => {
    const text = input.trim();
    if ((!text && pendingAttachments.length === 0) || streaming) return;

    const now = Date.now();
    const currentModelId = activeConv?.modelId || defaultModelId;
    const modelLabel = models.find((m) => m.id === currentModelId)?.label ?? currentModelId;
    const atts = pendingAttachments.length > 0 ? [...pendingAttachments] : undefined;

    const userMsg: ChatMessage = {
      id: `tmp-u-${uid()}`,
      role: "user",
      content: text,
      createdAt: now,
      status: "done",
      attachments: atts,
    };
    const tempAssistantId = `tmp-a-${uid()}`;
    const assistantMsg: ChatMessage = {
      id: tempAssistantId,
      role: "assistant",
      content: "",
      model: modelLabel,
      createdAt: now,
      status: "streaming",
    };

    setChatError(null);
    setSearchNotice(null);
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    if (!activeConv) {
      // stub supaya header & sidebar langsung tahu judulnya; id asli datang dari event meta
      const title = text ? text.replace(/\s+/g, " ").slice(0, 80) : `Gambar: ${atts?.[0]?.name ?? "lampiran"}`;
      const stub: Conversation = {
        id: "pending",
        title,
        messages: [],
        modelId: defaultModelId,
        systemPrompt: draftSys,
        temperature: draftTemp,
        pinned: false,
        createdAt: now,
        updatedAt: now,
      };
      activeIdRef.current = null;
      setActiveConv(stub);
    }

    setInput("");
    setPendingAttachments([]);
    setAttachmentNotice(null);
    setFocusToken((t) => t + 1);

    const body: ChatStreamBody = {
      conversationId: activeConv?.id,
      content: text,
      modelId: currentModelId,
      attachments: atts,
      webSearch,
      memory,
      rag,
      ...(activeConv ? {} : { systemPrompt: draftSys, temperature: draftTemp }),
    };

    void runChat(body, tempAssistantId, activeConv?.id ?? null);
  }, [
    input,
    pendingAttachments,
    streaming,
    activeConv,
    defaultModelId,
    draftSys,
    draftTemp,
    models,
    runChat,
    webSearch,
    memory,
    rag,
  ]);

  const regenerate = useCallback(() => {
    if (!activeConv || streaming || activeConv.id === "pending") return;
    const lastUserIndex = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIndex < 0) return;

    const cutIndex = messages.length - lastUserIndex - 1;
    const tempAssistantId = `tmp-a-${uid()}`;
    const assistantMsg: ChatMessage = {
      id: tempAssistantId,
      role: "assistant",
      content: "",
      model: models.find((m) => m.id === activeConv.modelId)?.label ?? activeConv.modelId,
      createdAt: Date.now(),
      status: "streaming",
    };
    setChatError(null);
    setMessages([...messages.slice(0, cutIndex + 1), assistantMsg]);
    void runChat({ conversationId: activeConv.id, regenerate: true }, tempAssistantId, activeConv.id);
  }, [activeConv, streaming, messages, models, runChat]);

  const setModel = useCallback(
    (id: string) => {
      if (activeConv && activeConv.id !== "pending") {
        setActive({ ...activeConv, modelId: id });
        void apiJson(`/api/conversations/${activeConv.id}`, {
          method: "PATCH",
          body: JSON.stringify({ modelId: id }),
        }).catch(() => {});
      } else {
        setDefaultModelId(id);
      }
    },
    [activeConv, setActive],
  );

  const persistSettings = useCallback(
    (convId: string, patch: { systemPrompt?: string; temperature?: number }) => {
      if (settingsTimer.current) clearTimeout(settingsTimer.current);
      settingsTimer.current = setTimeout(() => {
        void apiJson(`/api/conversations/${convId}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        }).catch(() => {});
      }, 500);
    },
    [],
  );

  const setSystemPrompt = useCallback(
    (v: string) => {
      if (activeConv && activeConv.id !== "pending") {
        setActive({ ...activeConv, systemPrompt: v });
        persistSettings(activeConv.id, { systemPrompt: v });
      } else {
        setDraftSys(v);
      }
    },
    [activeConv, setActive, persistSettings],
  );

  const setTemperature = useCallback(
    (n: number) => {
      if (activeConv && activeConv.id !== "pending") {
        setActive({ ...activeConv, temperature: n });
        persistSettings(activeConv.id, { temperature: n });
      } else {
        setDraftTemp(n);
      }
    },
    [activeConv, setActive, persistSettings],
  );

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // tetap arahkan ke login
    }
    window.location.replace("/login");
  }, []);

  // shortcut keyboard
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        newChat();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newChat]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileSidebarOpen]);

  const quotaText = useMemo(() => {
    if (!quota) return undefined;
    const parts: string[] = [];
    if (quota.harian > 0) {
      parts.push(
        `hari ini ${quota.terpakai.toLocaleString("id-ID")} / ${quota.harian.toLocaleString("id-ID")}`,
      );
    }
    if (quota.bulanan > 0) {
      parts.push(
        `bulan ini ${quota.terpakaiBulanan.toLocaleString("id-ID")} / ${quota.bulanan.toLocaleString("id-ID")}`,
      );
    }
    return parts.length > 0 ? `Kuota token — ${parts.join(" · ")}` : undefined;
  }, [quota]);

  if (!ready) {
    return (
      <main className="grid h-full place-items-center px-6 text-center">
        <p className="text-[13.5px] text-muted">Menyiapkan DSChat...</p>
      </main>
    );
  }

  const headerTitle = activeConv ? activeConv.title : "Percakapan baru";
  const currentModelId = activeConv?.modelId || defaultModelId;
  const currentSystemPrompt = activeConv ? activeConv.systemPrompt : draftSys;
  const currentTemperature = activeConv ? activeConv.temperature : draftTemp;

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden">
      <div className="hidden h-full lg:flex">
        <Sidebar
          conversations={conversations}
          activeId={activeConv?.id ?? null}
          collapsed={collapsed}
          mobile={false}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          onNewChat={newChat}
          onSelect={selectConversation}
          onDelete={deleteConversation}
          onTogglePin={togglePin}
          onRename={renameConversation}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          user={user}
          quotaText={quotaText}
          onLogout={logout}
        />
      </div>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Tutup daftar percakapan"
            className="absolute inset-0 bg-black/45"
            onClick={() => {
              setMobileSidebarOpen(false);
              menuButtonRef.current?.focus();
            }}
          />
          <div className="relative z-10 h-full">
            <Sidebar
              conversations={conversations}
              activeId={activeConv?.id ?? null}
              collapsed={false}
              mobile
              onToggleCollapse={() => setCollapsed((v) => !v)}
              onNewChat={newChat}
              onSelect={selectConversation}
              onDelete={deleteConversation}
              onTogglePin={togglePin}
              onRename={renameConversation}
              onCloseMobile={() => {
                setMobileSidebarOpen(false);
                menuButtonRef.current?.focus();
              }}
              user={user}
              quotaText={quotaText}
              onLogout={logout}
            />
          </div>
        </div>
      )}

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header
          title={headerTitle}
          modelId={currentModelId}
          models={models}
          onModelChange={setModel}
          systemPrompt={currentSystemPrompt}
          temperature={currentTemperature}
          onSystemPromptChange={setSystemPrompt}
          onTemperatureChange={setTemperature}
          theme={theme}
          onThemeChange={setTheme}
          onOpenSidebar={() => setMobileSidebarOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
          hasConversation={Boolean(activeConv)}
          menuButtonRef={menuButtonRef}
        />

        {banner && (
          <div
            role="status"
            className="border-b border-line bg-surface2 px-3 py-2 text-[12.5px] leading-relaxed text-ink sm:px-4"
          >
            {banner}
          </div>
        )}

        {activeConv ? (
          <>
            {chatError && (
              <div className="mx-auto w-full max-w-3xl px-3 pt-3 sm:px-5">
                <p
                  className="rounded-[12px] border border-line bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-ink"
                  role="alert"
                >
                  {chatError}
                </p>
              </div>
            )}
            <MessageList messages={messages} onRegenerate={regenerate} streaming={streaming} />
          </>
        ) : (
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-4 py-10 sm:px-5">
              <h2 className="text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">
                Halo{user?.nama ? `, ${user.nama}` : ""}, mau kerjakan apa?
              </h2>
              <p className="mt-2 max-w-xl text-[14.5px] leading-relaxed text-muted">
                DSChat memakai model dari 9router. Pilih model di kanan atas, atau langsung tulis
                pesan di bawah.
              </p>
              <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setInput(s);
                      setFocusToken((t) => t + 1);
                    }}
                    className="rounded-[14px] border border-line bg-surface px-3.5 py-3 text-left text-[13.5px] leading-relaxed text-ink transition-colors hover:border-accent/60 hover:bg-surface2"
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-[12px] text-muted">
                {aiConfigured
                  ? "Tersambung ke gateway AI. Riwayat tersimpan di database DSChat."
                  : "Mode demo: AI gateway belum dikonfigurasi, balasan masih simulasi."}
              </p>
            </div>
          </div>
        )}

        <Composer
          value={input}
          onChange={setInput}
          onSubmit={sendMessage}
          onStop={stopStreaming}
          streaming={streaming}
          focusToken={focusToken}
          placeholder={activeConv ? "Lanjutkan percakapan" : "Tulis pesan ke DSChat"}
          attachments={pendingAttachments}
          onAddFiles={addFiles}
          onRemoveAttachment={removeAttachment}
          onAddGithub={addGithubAttachment}
          notice={searchNotice ?? attachmentNotice}
          demo={!aiConfigured}
          webSearch={webSearch}
          onToggleWebSearch={() => setWebSearch((v) => !v)}
          memory={memory}
          onToggleMemory={() => setMemory((v) => !v)}
          rag={rag}
          onToggleRag={() => setRag((v) => !v)}
        />
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        conversations={conversations}
        onSelectConversation={selectConversation}
        onNewChat={newChat}
        theme={theme}
        onThemeChange={setTheme}
      />
    </div>
  );
}
