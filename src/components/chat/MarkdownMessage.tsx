"use client";

import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { preprocessAssistantMarkdown } from "@/lib/chat/markdown";

interface MarkdownMessageProps {
  content: string;
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="mt-3 mb-1.5 text-base font-bold text-slate-900 first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-3 mb-1.5 text-[15px] font-bold text-slate-900 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-2.5 mb-1 text-sm font-semibold text-slate-900 first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-2 mb-1 text-xs font-semibold uppercase tracking-wide text-slate-700 first:mt-0">
      {children}
    </h4>
  ),
  h5: ({ children }) => (
    <h5 className="mt-2 mb-1 text-xs font-semibold text-slate-700 first:mt-0">
      {children}
    </h5>
  ),
  h6: ({ children }) => (
    <h6 className="mt-2 mb-1 text-xs font-medium text-slate-600 first:mt-0">
      {children}
    </h6>
  ),
  p: ({ children }) => (
    <p className="my-1.5 leading-relaxed first:mt-0 last:mb-0">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-slate-900">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="my-1.5 ml-5 list-disc space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-1.5 ml-5 list-decimal space-y-1">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-indigo-300 bg-indigo-50/40 py-1 pl-3 text-slate-700 italic">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code
      className={[
        "rounded bg-slate-200/75 px-1 py-0.5 font-mono text-[12px] text-slate-900",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100 [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit">
      {children}
    </pre>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
    >
      {children}
    </a>
  ),
  hr: () => <hr className="my-3 border-slate-200" />,
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="min-w-full border-collapse border border-slate-200 text-xs">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-slate-100 text-left font-semibold text-slate-800">
      {children}
    </thead>
  ),
  th: ({ children }) => (
    <th className="border border-slate-200 px-2.5 py-1.5">{children}</th>
  ),
  td: ({ children }) => (
    <td className="border border-slate-200 px-2.5 py-1.5">{children}</td>
  ),
};

/**
 * Safely renders assistant Markdown using `react-markdown` with `skipHtml` (no `rehype-raw`
 * or `dangerouslySetInnerHTML`) so model-generated HTML never executes or leaks Action Card markup.
 */
export function MarkdownMessage({ content }: MarkdownMessageProps) {
  const prepared = preprocessAssistantMarkdown(content);
  if (!prepared) {
    return null;
  }

  return (
    <div className="text-sm leading-relaxed text-slate-800 break-words">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={MARKDOWN_COMPONENTS}
      >
        {prepared}
      </Markdown>
    </div>
  );
}
