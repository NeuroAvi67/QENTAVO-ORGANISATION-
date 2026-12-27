import React, { useMemo, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import { Check, Copy, ExternalLink } from 'lucide-react';
import {
  extractCodeLanguage,
  extractTextFromReactNode,
  normalizeStreamingMarkdown,
  sanitizeMarkdownHref,
} from '../utils/markdown';

interface MarkdownMessageProps {
  content: string;
  variant?: 'assistant' | 'user';
  streaming?: boolean;
  className?: string;
}

function CodeBlock({
  language,
  rawCode,
  children,
}: {
  language: string | null;
  rawCode: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopyCode() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(rawCode.replace(/\n$/, ''));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <div className="q-md-codeblock my-3 overflow-hidden rounded-xl border border-slate-700/70 bg-[#050914]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/75 px-3.5 py-2 text-xs">
        <span className="font-mono-tabular font-medium text-slate-300">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          aria-label={copied ? 'Copied code block' : 'Copy code block'}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-3.5 text-[13px] leading-relaxed">
        <pre className="m-0 font-mono-tabular text-slate-100">{children}</pre>
      </div>
    </div>
  );
}

function createMarkdownComponents(variant: 'assistant' | 'user'): Components {
  const isUser = variant === 'user';

  return {
    h1: ({ children }) => (
      <h1
        className={`font-display mt-4 mb-2 first:mt-0 font-semibold tracking-tight text-white ${
          isUser ? 'text-base' : 'text-xl sm:text-2xl border-b border-slate-800/70 pb-1.5'
        }`}
      >
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2
        className={`font-display mt-4 mb-2 first:mt-0 font-semibold tracking-tight text-slate-100 ${
          isUser ? 'text-sm' : 'text-lg sm:text-xl'
        }`}
      >
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3
        className={`font-display mt-3.5 mb-1.5 first:mt-0 font-semibold text-slate-100 ${
          isUser ? 'text-sm' : 'text-base'
        }`}
      >
        {children}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="mt-3 mb-1 first:mt-0 text-sm font-semibold text-slate-200">{children}</h4>
    ),
    p: ({ children }) => (
      <p className="my-2 first:mt-0 last:mb-0 leading-relaxed break-words">{children}</p>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold text-white">{children}</strong>
    ),
    em: ({ children }) => <em className="italic text-slate-200">{children}</em>,
    del: ({ children }) => <del className="line-through text-slate-400">{children}</del>,
    ul: ({ children }) => (
      <ul className="my-2.5 first:mt-0 last:mb-0 list-disc space-y-1.5 pl-5 marker:text-blue-400">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-2.5 first:mt-0 last:mb-0 list-decimal space-y-1.5 pl-5 marker:text-blue-300 marker:font-mono-tabular">
        {children}
      </ol>
    ),
    li: ({ children, className }) => {
      const isTask = typeof className === 'string' && className.includes('task-list-item');
      return (
        <li
          className={`leading-relaxed pl-0.5 ${
            isTask ? 'list-none -ml-5 flex items-start gap-2' : ''
          }`}
        >
          {children}
        </li>
      );
    },
    input: ({ type, checked, ...rest }) => {
      if (type === 'checkbox') {
        return (
          <input
            type="checkbox"
            checked={Boolean(checked)}
            readOnly
            disabled
            aria-label={checked ? 'Completed item' : 'Pending item'}
            className="mt-1 h-4 w-4 shrink-0 rounded border-slate-600 bg-slate-900 text-blue-500 accent-blue-500"
          />
        );
      }
      return <input type={type} {...rest} />;
    },
    blockquote: ({ children }) => (
      <blockquote className="my-3 rounded-xl border border-blue-500/25 bg-blue-950/20 px-4 py-3 text-slate-200">
        {children}
      </blockquote>
    ),
    hr: () => <hr className="my-4 border-t border-slate-800/80" />,
    a: ({ href, children }) => {
      const safeHref = sanitizeMarkdownHref(href);
      if (!safeHref) {
        return <span className="text-slate-300 underline decoration-dotted">{children}</span>;
      }
      const isExternal = safeHref.startsWith('http://') || safeHref.startsWith('https://');
      return (
        <a
          href={safeHref}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
          className="inline-flex items-center gap-1 font-medium text-blue-300 underline decoration-blue-400/50 underline-offset-2 transition-colors hover:text-blue-200 hover:decoration-blue-300"
        >
          <span>{children}</span>
          {isExternal && <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />}
        </a>
      );
    },
    table: ({ children }) => (
      <div className="my-3 w-full overflow-x-auto rounded-xl border border-slate-800/90 bg-[#060b16]">
        <table className="w-full min-w-[420px] border-collapse text-left text-xs sm:text-sm tabular-nums">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className="border-b border-slate-800 bg-slate-900/85 text-slate-200">
        {children}
      </thead>
    ),
    tbody: ({ children }) => (
      <tbody className="divide-y divide-slate-800/70">{children}</tbody>
    ),
    tr: ({ children }) => (
      <tr className="transition-colors hover:bg-slate-800/25">{children}</tr>
    ),
    th: ({ children, style, ...props }) => (
      <th
        style={style}
        className="px-3.5 py-2.5 font-semibold whitespace-nowrap text-slate-100"
        {...props}
      >
        {children}
      </th>
    ),
    td: ({ children, style, ...props }) => (
      <td style={style} className="px-3.5 py-2.5 align-top text-slate-300" {...props}>
        {children}
      </td>
    ),
    pre: ({ children }) => {
      const childArray = React.Children.toArray(children);
      const firstChild = childArray[0];
      const codeClassName =
        React.isValidElement<{ className?: string }>(firstChild)
          ? firstChild.props.className
          : undefined;
      const language = extractCodeLanguage(codeClassName);
      const rawCode = extractTextFromReactNode(children);
      return (
        <CodeBlock language={language} rawCode={rawCode}>
          {children}
        </CodeBlock>
      );
    },
    code: ({ className, children, ...props }) => {
      const isBlockCode = Boolean(
        className && (className.includes('language-') || className.includes('hljs'))
      );
      if (isBlockCode) {
        return (
          <code className={`${className ?? ''} font-mono-tabular`} {...props}>
            {children}
          </code>
        );
      }
      return (
        <code
          className="rounded-md border border-slate-700/70 bg-slate-900/90 px-1.5 py-0.5 font-mono-tabular text-[0.85em] text-blue-200"
          {...props}
        >
          {children}
        </code>
      );
    },
  };
}

export function MarkdownMessage({
  content,
  variant = 'assistant',
  streaming = false,
  className = '',
}: MarkdownMessageProps) {
  const normalized = useMemo(
    () => normalizeStreamingMarkdown(content, streaming),
    [content, streaming]
  );

  const components = useMemo(() => createMarkdownComponents(variant), [variant]);

  const baseTone =
    variant === 'user'
      ? 'text-xs sm:text-sm text-slate-300'
      : 'text-sm text-slate-100';

  return (
    <div className={`q-markdown min-w-0 break-words ${baseTone} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={components}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
