interface TextSegment {
  isCode: boolean;
  text: string;
}

/**
 * Splits Markdown into code (fenced blocks and inline spans) vs normal prose segments
 * so escape normalization and HTML cleanup never corrupt code examples.
 */
function splitMarkdownCodeSegments(input: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const atLineStart = cursor === 0 || input[cursor - 1] === "\n";

    // Match fenced code blocks (``` or ~~~), including unclosed trailing blocks while streaming
    if (atLineStart) {
      const rest = input.slice(cursor);
      const fenceMatch = rest.match(/^(```|~~~)/);
      if (fenceMatch) {
        const fence = fenceMatch[1];
        const firstNewline = rest.indexOf("\n");
        if (firstNewline === -1) {
          segments.push({ isCode: true, text: rest });
          break;
        }
        const closePattern = new RegExp(`\\n${fence}[^\\n]*(\\n|$)`);
        const afterOpening = rest.slice(firstNewline);
        const closeMatch = closePattern.exec(afterOpening);
        if (closeMatch) {
          const endOffset = firstNewline + closeMatch.index + closeMatch[0].length;
          segments.push({ isCode: true, text: rest.slice(0, endOffset) });
          cursor += endOffset;
          continue;
        }
        segments.push({ isCode: true, text: rest });
        break;
      }
    }

    // Match inline code spans (`...` or ``...``)
    if (input[cursor] === "`") {
      let tickCount = 0;
      while (input[cursor + tickCount] === "`") {
        tickCount += 1;
      }
      const closer = "`".repeat(tickCount);
      const closeIndex = input.indexOf(closer, cursor + tickCount);
      if (closeIndex !== -1) {
        const end = closeIndex + tickCount;
        segments.push({ isCode: true, text: input.slice(cursor, end) });
        cursor = end;
        continue;
      }
      // Unclosed inline backtick during streaming: treat remainder as code so we don't mutate inside it
      segments.push({ isCode: true, text: input.slice(cursor) });
      break;
    }

    // Advance plain prose until next backtick or line-start fence
    let next = cursor + 1;
    while (next < input.length) {
      if (input[next] === "`") {
        break;
      }
      if (input[next - 1] === "\n" && input.slice(next, next + 3) === "~~~") {
        break;
      }
      next += 1;
    }
    segments.push({ isCode: false, text: input.slice(cursor, next) });
    cursor = next;
  }

  return segments;
}

const ACTION_CARD_HTML_ATTR_PATTERN =
  "(?:action[-_ ]?card|SCHEDULE_REVISION|OPEN_PLUTO_NOTE|OPEN_KABIR_PACK|START_QUIZ|ASK_UZI_RULE)";

function sanitizeProseSegment(prose: string): string {
  let cleaned = prose;

  // Drop dangerous script/style blocks completely
  cleaned = cleaned.replace(
    /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ""
  );

  // Drop fake/embedded Action Card HTML containers and raw HTML buttons echoed by LLMs
  cleaned = cleaned.replace(
    new RegExp(
      `<(div|section|article|aside|action-card)\\b[^>]*${ACTION_CARD_HTML_ATTR_PATTERN}[^>]*>[\\s\\S]*?<\\/\\1>`,
      "gi"
    ),
    ""
  );
  cleaned = cleaned.replace(/<action-card\b[^>]*\/>/gi, "");
  cleaned = cleaned.replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi, "");

  // Convert line-break HTML tags to Markdown line breaks and unwrap generic non-executable wrapper tags
  // without discarding legitimate assistant explanation text inside them.
  cleaned = cleaned.replace(/<br\s*\/?>/gi, "\n");
  cleaned = cleaned.replace(/<\/?(div|section|article|aside|p|span|card)\b[^>]*>/gi, "");

  // Normalize unnecessarily escaped Markdown emphasis/headings emitted by models (e.g. \*\*text\*\*, \# Heading)
  // while keeping intentional escaped asterisks like `2 \* 3` untouched.
  cleaned = cleaned.replace(/^(\s*)\\(#{1,6})(?=\s)/gm, "$1$2");
  cleaned = cleaned.replace(/\\\*\\\*\\\*([^\n]+?)\\\*\\\*\\\*/g, "***$1***");
  cleaned = cleaned.replace(/\\\*\\\*([^\n]+?)\\\*\\\*/g, "**$1**");
  cleaned = cleaned.replace(/\\_\\_([^\n]+?)\\_\\_/g, "__$1__");
  cleaned = cleaned.replace(/\\\*([^\s*\n][^\n]*?[^\s*\n])\\\*/g, "*$1*");

  // Collapse excessive blank lines left behind after stripping Action Card HTML containers
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n");

  return cleaned;
}

/**
 * Normalizes model-generated assistant Markdown safely prior to rendering with `react-markdown`:
 * - Unescapes spurious Markdown formatting escapes (`\*\*bold\*\*`, `\#`) outside code blocks.
 * - Removes embedded Action Card HTML / `<button>` / `<script>` markup without hiding prose.
 * - Preserves code blocks, inline code, and legitimate spacing.
 */
export function preprocessAssistantMarkdown(raw: string): string {
  if (!raw) {
    return "";
  }
  const normalizedLineEndings = raw.replace(/\r\n/g, "\n");
  const segments = splitMarkdownCodeSegments(normalizedLineEndings);
  return segments
    .map((segment) =>
      segment.isCode ? segment.text : sanitizeProseSegment(segment.text)
    )
    .join("")
    .trim();
}
