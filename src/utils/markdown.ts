const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Validates Markdown link targets and blocks dangerous URI schemes such as
 * javascript:, data:, and vbscript:. Returns null when unsafe.
 */
export function sanitizeMarkdownHref(rawHref: unknown): string | null {
  if (typeof rawHref !== 'string') return null;
  // Strip ASCII control chars and whitespace tricks before parsing scheme
  const cleaned = rawHref.replace(/[\u0000-\u001F\u007F\s]+/g, '').trim();
  const displayTrimmed = rawHref.trim();
  if (!cleaned || !displayTrimmed) return null;

  // Relative same-page anchors or root-relative paths are safe
  if (displayTrimmed.startsWith('#') || (displayTrimmed.startsWith('/') && !displayTrimmed.startsWith('//'))) {
    return displayTrimmed;
  }

  try {
    const parsed = new URL(cleaned);
    if (!SAFE_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return displayTrimmed;
  } catch {
    return null;
  }
}

/**
 * Normalizes partially streamed Markdown ONLY for visual display so incomplete
 * code fences, inline code spans, or display math delimiters render cleanly
 * while preserving the raw string untouched in application state.
 */
export function normalizeStreamingMarkdown(raw: string, isStreaming = false): string {
  if (!raw || !isStreaming) return raw;

  const lines = raw.split('\n');
  let activeFenceMarker: string | null = null;

  for (const line of lines) {
    const trimmed = line.trimStart();
    const fenceMatch = /^(```+|~~~+)/.exec(trimmed);
    if (!fenceMatch) continue;
    const marker = fenceMatch[1];
    if (!activeFenceMarker) {
      activeFenceMarker = marker;
    } else if (trimmed.startsWith(activeFenceMarker[0].repeat(activeFenceMarker.length))) {
      activeFenceMarker = null;
    }
  }

  let output = raw;
  if (activeFenceMarker) {
    output += `\n${activeFenceMarker}`;
    return output;
  }

  // Close an unclosed display math block ($$) outside fenced code
  const dollarFenceCount = (output.match(/(^|\n)\s*\$\$/g) || []).length;
  if (dollarFenceCount % 2 === 1) {
    output += '\n$$';
  }

  // Close an odd number of inline backticks on the trailing line
  const lastLine = output.split('\n').pop() ?? '';
  const backtickCount = (lastLine.match(/`/g) || []).length;
  if (backtickCount % 2 === 1) {
    output += '`';
  }

  return output;
}

export function extractCodeLanguage(className?: string): string | null {
  if (!className) return null;
  const match = /(?:^|\s)language-([a-zA-Z0-9_+-]+)/.exec(className);
  return match ? match[1].toLowerCase() : null;
}

export function extractTextFromReactNode(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromReactNode).join('');
  }
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    return extractTextFromReactNode(props?.children);
  }
  return '';
}
