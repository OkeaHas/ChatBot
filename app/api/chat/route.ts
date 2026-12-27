import { NextResponse, after } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import * as store from "@/src/server/chat-store";
import {
  aiConfigured,
  estimateTokens,
  resolveModelId,
  streamCompletion,
  type ChatTurn,
} from "@/src/server/router";
import { checkRateLimit } from "@/src/server/rate-limit";
import { getSettings } from "@/src/server/settings";
import { extractAndStoreMemories, memoryBlock } from "@/src/server/memory";
import { cleanSearchQuery, extractUrls, fetchPage, formatPageContext } from "@/src/server/pagefetch";
import { getProject } from "@/src/server/project-store";
import { formatRagContext, searchChunks } from "@/src/server/rag";
import { formatSearchContext, rewriteSearchQuery, webSearch } from "@/src/server/websearch";
import type { Attachment } from "@/lib/types";

interface ChatBody {
  conversationId?: string | number;
  content?: string;
  modelId?: string;
  systemPrompt?: string;
  temperature?: number;
  attachments?: Attachment[];
  regenerate?: boolean;
  webSearch?: boolean;
  memory?: boolean;
  rag?: boolean;
  projectId?: string | number;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const regenerate = Boolean(body.regenerate);
  const content = (body.content ?? "").trim();
  const settings = await getSettings();
  if (settings.maintenance) {
    return NextResponse.json(
      { error: "ChatDSC sedang maintenance. Coba lagi beberapa saat lagi." },
      { status: 503 },
    );
  }

  const attachments = Array.isArray(body.attachments)
    ? body.attachments.slice(0, Math.max(0, settings.batasLampiran))
    : [];

  const quota = await store.getQuota(user.id);
  if (quota.harian > 0 && quota.terpakai >= quota.harian) {
    return NextResponse.json(
      { error: "Kuota harian habis. Coba lagi besok atau hubungi admin." },
      { status: 429 },
    );
  }
  if (quota.bulanan > 0 && quota.terpakaiBulanan >= quota.bulanan) {
    return NextResponse.json(
      { error: "Kuota bulanan habis. Hubungi admin untuk menambah kuota." },
      { status: 429 },
    );
  }

  const rate = checkRateLimit(user.id, settings.batasPesanMenit);
  if (!rate.ok) {
    return NextResponse.json(
      { error: `Terlalu cepat mengirim pesan. Coba lagi dalam ${rate.retryAfter} detik.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfter) } },
    );
  }

  let convId = Number(body.conversationId ?? 0) || 0;
  let conv = convId ? await store.getConversation(user.id, convId) : null;
  if (convId && !conv) {
    return NextResponse.json({ error: "Percakapan tidak ditemukan." }, { status: 404 });
  }

  let promptText = content;
  let hasImages = attachments.length > 0;
  let parentMessageId: number | null = null;
  let contextAttachments: Attachment[] = attachments;

  if (regenerate) {
    if (!conv) return NextResponse.json({ error: "Percakapan tidak ditemukan." }, { status: 404 });
    const lastUser = await store.lastUserMessage(convId);
    if (!lastUser) {
      return NextResponse.json({ error: "Belum ada pesan untuk diulang." }, { status: 400 });
    }
    promptText = lastUser.content;
    hasImages = Boolean(lastUser.attachments?.length);
    contextAttachments = lastUser.attachments ?? [];
    parentMessageId = Number(lastUser.id);
    const after = await store.messagesAfter(convId, parentMessageId);
    for (const m of after) {
      if (m.role === "assistant") await store.deleteMessage(user.id, Number(m.id));
    }
  } else if (!promptText && attachments.length === 0) {
    return NextResponse.json({ error: "Pesan kosong." }, { status: 400 });
  }

  const requestedModel = (body.modelId ?? conv?.modelId ?? process.env.AI_DEFAULT_MODEL ?? "brainstroming")
    .toString()
    .slice(0, 128);
  const modelId = await resolveModelId(requestedModel).catch(() => requestedModel);
  const systemPrompt = (body.systemPrompt ?? conv?.systemPrompt ?? "").slice(0, 20000);
  const rawTemp = typeof body.temperature === "number" ? body.temperature : (conv?.temperature ?? 0.7);
  const temperature = Math.max(0, Math.min(2, rawTemp));

  const projectIdRaw = Number(body.projectId ?? 0) || 0;
  let projectId: number | null = null;
  if (projectIdRaw > 0) {
    const project = await getProject(user.id, projectIdRaw);
    if (project) projectId = project.id;
  }

  if (!conv) {
    const title = promptText
      ? promptText.replace(/\s+/g, " ").slice(0, 80)
      : `Lampiran: ${attachments[0]?.name ?? "file"}`;
    convId = await store.createConversation(user.id, { title, modelId, systemPrompt, temperature, projectId });
    conv = await store.getConversation(user.id, convId);
  } else {
    await store.updateConversation(user.id, convId, { modelId, systemPrompt, temperature });
  }

  const userId = user.id;
  const conversationId = convId;
  const started = Date.now();

  if (!regenerate) {
    const insertedId = await store.addMessage(conversationId, {
      role: "user",
      content: promptText,
      attachments: attachments.length > 0 ? attachments : null,
      parentId: parentMessageId,
    });
    parentMessageId = insertedId;
  }

  const history = await store.contextMessages(conversationId, 40);
  const turns: ChatTurn[] = [];

  const useWebSearch = Boolean(body.webSearch);
  const useMemory = Boolean(body.memory);
  const useRag = Boolean(body.rag);

  const systemParts: string[] = [];
  if (systemPrompt.trim()) systemParts.push(systemPrompt.trim());

  const fileAttachments = contextAttachments.filter((a) => typeof a.text === "string" && a.text.trim().length > 0);
  if (fileAttachments.length > 0) {
    systemParts.push(
      [
        "Lampiran file dari pengguna (isi file yang diunggah):",
        ...fileAttachments.map(
          (a) => `### ${a.name} (${a.mime || "file"}, ${a.size} byte)\n${(a.text ?? "").slice(0, 20_000)}`,
        ),
        "",
        "Jawab pertanyaan pengguna dengan mempertimbangkan isi lampiran di atas kalau relevan.",
      ].join("\n\n"),
    );
  }

  if (useMemory) {
    const mem = await memoryBlock(userId);
    if (mem) systemParts.push(mem);
  }

  let ragError: string | undefined;
  if (useRag) {
    const q = promptText || content;
    const { chunks, error } = await searchChunks(userId, q, 6);
    if (error) ragError = error;
    else if (chunks.length === 0) ragError = "Belum ada dokumen ter-embed yang cocok untuk pertanyaan ini.";
    else systemParts.push(formatRagContext(chunks));
  }

  let searchError: string | undefined;
  if (useWebSearch) {
    const question = promptText || content;
    // Kalau pesan berisi URL (mis. link YouTube), buka halamannya langsung.
    const urls = extractUrls(question);
    let openedPage = false;
    if (urls.length > 0) {
      const pages = await Promise.all(
        urls.map((u) => fetchPage(u).catch(() => null)),
      );
      const okPages = pages.filter((p): p is NonNullable<typeof p> => Boolean(p));
      if (okPages.length > 0) {
        systemParts.push(formatPageContext(okPages));
        openedPage = true;
      }
    }
    // Query pencarian dibersihkan dari URL; kalau halaman URL sudah terbuka, tidak perlu search lagi.
    let q = openedPage ? "" : cleanSearchQuery(question);
    if (q) {
      const prior = history.filter((m) => m.role === "user" || m.role === "assistant").slice(0, -1);
      if (prior.length > 0 && question.length <= 120) {
        const rewritten = await rewriteSearchQuery(modelId, prior, question);
        if (rewritten) q = rewritten;
      }
    }
    if (q) {
      const outcome = await webSearch(q, 5);
      if (outcome.results.length > 0) {
        systemParts.push(formatSearchContext(q, outcome.results));
      } else if (!openedPage) {
        searchError = outcome.error ?? "Tidak ada hasil pencarian.";
      }
    } else if (!openedPage) {
      searchError = "Tidak ada halaman yang bisa dibuka dari pesan ini.";
    }
  }

  if (systemParts.length > 0) {
    turns.push({ role: "system", content: systemParts.join("\n\n") });
  }
  for (const m of history) {
    if ((m.role === "user" || m.role === "assistant") && m.status !== "error") {
      turns.push({ role: m.role, content: m.content });
    }
  }

  const assistantId = await store.addMessage(conversationId, {
    role: "assistant",
    content: "",
    model: modelId,
    status: "streaming",
    parentId: parentMessageId,
  });

  const promptTokens = estimateTokens(turns.map((t) => t.content).join("\n"));
  const mock = !aiConfigured();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      send("meta", {
        conversationId: String(conversationId),
        messageId: String(assistantId),
        model: modelId,
        mock,
        ...(searchError ? { searchError } : {}),
        ...(ragError ? { ragError } : {}),
      });

      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort();
      request.signal.addEventListener("abort", onAbort);
      if (request.signal.aborted) ctrl.abort();

      let full = "";
      let status: "ok" | "stopped" | "error" = "ok";

      try {
        for await (const delta of streamCompletion({
          model: modelId,
          messages: turns,
          temperature,
          signal: ctrl.signal,
          mockPrompt: promptText,
          mockHasImages: hasImages,
        })) {
          full += delta;
          send("delta", { text: delta });
        }
      } catch (err) {
        if (ctrl.signal.aborted) {
          status = "stopped";
        } else {
          status = "error";
          send("error", {
            message: err instanceof Error ? err.message : "AI gagal menjawab.",
          });
        }
      }

      const completionTokens = estimateTokens(full);
      try {
        await store.updateMessage(assistantId, {
          content: full,
          status,
          promptTokens,
          completionTokens,
        });
        await store.addUsage({
          userId,
          conversationId,
          messageId: assistantId,
          model: modelId,
          promptTokens,
          completionTokens,
          ms: Date.now() - started,
          status,
        });
        await store.touchConversation(conversationId);
      } catch {
        // kegagalan mencatat ke DB tidak boleh memutus stream
      }

      if (status === "ok") send("done", { messageId: String(assistantId), promptTokens, completionTokens });
      else if (status === "stopped") send("stopped", { messageId: String(assistantId) });

      if (useMemory && status === "ok" && full.trim()) {
        try {
          after(() =>
            extractAndStoreMemories({
              userId,
              model: modelId,
              userText: promptText || content,
              assistantText: full,
              sourceMessageId: parentMessageId,
            }).catch(() => 0),
          );
        } catch {
          // kalau after() tidak tersedia di konteks ini, lewati ekstraksi memori
        }
      }

      request.signal.removeEventListener("abort", onAbort);
      closed = true;
      try {
        controller.close();
      } catch {
        // sudah ditutup
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
