import type { ReactNode } from "react";

/**
 * Minimal markdown for chat bubbles: **bold**, `code`, fenced code blocks,
 * [text](https://…) links, bare https:// links and line breaks. No HTML is injected.
 */
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+)/g;

const LINK_CLASS = "text-lime underline decoration-lime/40 underline-offset-2 hover:decoration-lime";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let index = 0;
  const pattern = new RegExp(INLINE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      out.push(
        <strong key={key} className="font-semibold text-[#f2f2f4]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      out.push(
        <code
          key={key}
          className="rounded bg-[#1d1d25] px-1 py-[1px] font-mono text-[0.88em] text-[#e8e8ee]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      if (link && link[1] && link[2]) {
        out.push(
          <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            {link[1]}
          </a>,
        );
      } else {
        out.push(token);
      }
    } else {
      const href = token.replace(/[.,;:!?)\]]+$/, "");
      const trail = token.slice(href.length);
      out.push(
        <a key={key} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {href}
        </a>,
      );
      if (trail) out.push(trail);
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function CodeBlock({ lines, children }: { lines: string[]; children?: ReactNode }) {
  return (
    <pre className="overflow-x-auto rounded-lg border border-line bg-[#0e0e12] px-3 py-2 font-mono text-[12px] leading-relaxed text-[#e8e8ee]">
      <code>{children ?? lines.join("\n")}</code>
    </pre>
  );
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const key = `p-${blocks.length}`;
    blocks.push(
      <p key={key} className="whitespace-pre-wrap break-words">
        {paragraph.map((line, idx) => (
          <span key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(line, `${key}-${idx}`)}
          </span>
        ))}
      </p>,
    );
    paragraph = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (code === null) {
        flushParagraph();
        code = [];
      } else {
        blocks.push(<CodeBlock key={`c-${blocks.length}`} lines={code} />);
        code = null;
      }
      continue;
    }
    if (code !== null) {
      code.push(line);
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      continue;
    }
    paragraph.push(line);
  }

  if (code !== null) blocks.push(<CodeBlock key={`c-${blocks.length}`} lines={code} />);
  flushParagraph();

  return <div className="space-y-2">{blocks}</div>;
}
