// Ekstrak teks dari file yang diupload untuk RAG (txt/md/csv/json, pdf, docx).

export const MAX_DOC_BYTES = 10 * 1024 * 1024;

export interface ExtractedDoc {
  text: string;
  mime: string;
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function normalize(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractTextFromFile(file: File): Promise<ExtractedDoc> {
  if (file.size > MAX_DOC_BYTES) throw new Error("Ukuran dokumen maksimal 10 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = extOf(file.name);
  const mime = file.type || "";

  const isText =
    mime.startsWith("text/") ||
    ["txt", "md", "markdown", "csv", "json", "log", "tsv", "yml", "yaml", "xml", "html", "htm", "rtf"].includes(ext);

  if (isText) {
    const text = normalize(buf.toString("utf8"));
    if (!text) throw new Error("File teks kosong.");
    return { text, mime: mime || "text/plain" };
  }

  if (ext === "pdf" || mime === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    const joined = normalize(Array.isArray(text) ? text.join("\n\n") : String(text ?? ""));
    if (!joined) throw new Error("PDF tidak berisi teks yang bisa diekstrak (mungkin hasil scan).");
    return { text: joined, mime: "application/pdf" };
  }

  if (ext === "docx" || mime.includes("wordprocessingml")) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: buf });
    const text = normalize(result.value ?? "");
    if (!text) throw new Error("DOCX kosong.");
    return { text, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  }

  throw new Error(`Format .${ext || "?"} belum didukung. Pakai txt, md, csv, json, pdf, atau docx.`);
}
