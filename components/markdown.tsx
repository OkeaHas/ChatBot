"use client";

import { memo, isValidElement, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import CodeBlock from "./code-block";

// Model sering menulis \( \) / \[ \] — samakan ke delimiter $ / $$ yang dikenali remark-math.
// Blok kode dan inline code tidak disentuh.
function normalizeMath(input: string): string {
  const parts = input.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, body: string) => `\n$$\n${body.trim()}\n$$\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_, body: string) => `$${body.trim()}$`);
    })
    .join("");
}

function extractCode(node: ReactNode): { code: string; lang: string } {
  if (!isValidElement(node)) return { code: "", lang: "" };
  const props = node.props as { className?: string; children?: ReactNode };
  const match = /language-([\w+-]+)/.exec(props.className ?? "");
  const raw = props.children;
  let code = "";
  if (typeof raw === "string") code = raw;
  else if (Array.isArray(raw)) code = raw.map((c) => String(c)).join("");
  else if (raw != null) code = String(raw);
  return { code: code.replace(/\n$/, ""), lang: match?.[1] ?? "" };
}

const components: Components = {
  pre({ children }) {
    const { code, lang } = extractCode(children);
    return <CodeBlock code={code} lang={lang} />;
  },
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  },
};

function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className="prose-chat">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {normalizeMath(content)}
      </Markdown>
    </div>
  );
}

// Konten pesan lama tidak berubah saat streaming pesan baru → lewati render ulang.
export default memo(MarkdownMessage);
