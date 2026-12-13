export type RichTextFormatKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'highlight'
  | 'code'
  | 'indigo'
  | 'mint'
  | 'amber'
  | 'coral'
  | 'blank'
  | 'clear';

export type RichTextColor = 'indigo' | 'mint' | 'amber' | 'coral';

export type RichTextToken =
  | { type: 'text'; value: string }
  | { type: 'linebreak' }
  | { type: 'blank'; value: string }
  | { type: 'bold'; children: RichTextToken[] }
  | { type: 'italic'; children: RichTextToken[] }
  | { type: 'underline'; children: RichTextToken[] }
  | { type: 'strike'; children: RichTextToken[] }
  | { type: 'highlight'; children: RichTextToken[] }
  | { type: 'code'; value: string }
  | { type: 'color'; color: RichTextColor; children: RichTextToken[] };

const COLOR_TAG_RE = /^\[(indigo|mint|amber|coral)\]([\s\S]*?)\[\/\1\]/;

const INLINE_MARKER_RULES: Array<{
  kind: 'bold' | 'underline' | 'strike' | 'highlight' | 'italic' | 'code';
  open: string;
  close: string;
}> = [
  { kind: 'bold', open: '**', close: '**' },
  { kind: 'underline', open: '__', close: '__' },
  { kind: 'strike', open: '~~', close: '~~' },
  { kind: 'highlight', open: '==', close: '==' },
  { kind: 'code', open: '`', close: '`' },
  { kind: 'italic', open: '*', close: '*' },
];

function findClosingIndex(src: string, closeToken: string, startSearch: number): number {
  let idx = src.indexOf(closeToken, startSearch);
  while (idx !== -1) {
    // Avoid matching empty `****` or matching `**` as closing single `*`
    if (idx > startSearch) {
      if (closeToken === '*' && src[idx + 1] === '*') {
        // Skip `**` when looking for single `*` unless followed immediately by single `*`
        const nextSingle = src.indexOf('*', idx + 2);
        idx = nextSingle;
        continue;
      }
      return idx;
    }
    idx = src.indexOf(closeToken, idx + closeToken.length);
  }
  return -1;
}

function parseLineTokens(input: string, depth = 0): RichTextToken[] {
  if (!input) return [];
  if (depth > 6) return [{ type: 'text', value: input }];

  const tokens: RichTextToken[] = [];
  let buffer = '';
  let i = 0;

  const flushBuffer = () => {
    if (buffer) {
      tokens.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < input.length) {
    // 1. Fill-in-the-blank runs (3+ consecutive underscores, e.g., ____)
    if (input[i] === '_' && input.slice(i, i + 3) === '___') {
      let end = i + 3;
      while (end < input.length && input[end] === '_') end += 1;
      flushBuffer();
      tokens.push({ type: 'blank', value: input.slice(i, end) });
      i = end;
      continue;
    }

    // 2. Named color tags: [indigo]...[/indigo], [mint]...[/mint], [amber]...[/amber], [coral]...[/coral]
    if (input[i] === '[') {
      const colorMatch = COLOR_TAG_RE.exec(input.slice(i));
      if (colorMatch) {
        const fullMatch = colorMatch[0];
        const color = colorMatch[1] as RichTextColor;
        const inner = colorMatch[2];
        if (inner.length > 0) {
          flushBuffer();
          tokens.push({
            type: 'color',
            color,
            children: parseLineTokens(inner, depth + 1),
          });
          i += fullMatch.length;
          continue;
        }
      }
    }

    // 3. Inline markers: **bold**, __underline__, ~~strike~~, ==highlight==, `code`, *italic*
    let matchedRule = false;
    for (const rule of INLINE_MARKER_RULES) {
      if (!input.startsWith(rule.open, i)) continue;
      // Do not treat `***` as bold+empty; ensure single `*` does not match `**`
      if (rule.kind === 'italic' && input.startsWith('**', i)) continue;

      const contentStart = i + rule.open.length;
      const closeIdx = findClosingIndex(input, rule.close, contentStart);
      if (closeIdx > contentStart) {
        const inner = input.slice(contentStart, closeIdx);
        // Require inner content not to be purely whitespace
        if (inner.trim().length > 0) {
          flushBuffer();
          if (rule.kind === 'code') {
            tokens.push({ type: 'code', value: inner });
          } else {
            tokens.push({
              type: rule.kind,
              children: parseLineTokens(inner, depth + 1),
            });
          }
          i = closeIdx + rule.close.length;
          matchedRule = true;
          break;
        }
      }
    }

    if (matchedRule) continue;

    buffer += input[i];
    i += 1;
  }

  flushBuffer();
  return tokens;
}

export function parseRichText(raw: unknown): RichTextToken[] {
  const normalized = String(raw ?? '').replace(/\r\n/g, '\n');
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const out: RichTextToken[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      out.push({ type: 'linebreak' });
    }
    if (line.length > 0) {
      out.push(...parseLineTokens(line, 0));
    }
  });
  return out;
}

export function stripRichTextFormatting(raw: unknown): string {
  const tokens = parseRichText(raw);
  const parts: string[] = [];
  const walk = (list: RichTextToken[]) => {
    for (const tok of list) {
      if (tok.type === 'text' || tok.type === 'code') {
        parts.push(tok.value);
      } else if (tok.type === 'blank') {
        parts.push('blank');
      } else if (tok.type === 'linebreak') {
        parts.push(' ');
      } else {
        walk(tok.children);
      }
    }
  };
  walk(tokens);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export function stripRichTextMarkersRaw(raw: unknown): string {
  let text = String(raw ?? '');
  text = text.replace(/\[(indigo|mint|amber|coral)\]([\s\S]*?)\[\/\1\]/g, '$2');
  text = text.replace(/\*\*([\s\S]*?)\*\*/g, '$1');
  text = text.replace(/__([\s\S]*?)__/g, '$1');
  text = text.replace(/~~([\s\S]*?)~~/g, '$1');
  text = text.replace(/==([\s\S]*?)==/g, '$1');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/\*([^*\n]+)\*/g, '$1');
  return text;
}

const WRAPPER_MAP: Record<
  Exclude<RichTextFormatKind, 'blank' | 'clear'>,
  { open: string; close: string; placeholder: string }
> = {
  bold: { open: '**', close: '**', placeholder: 'bold text' },
  italic: { open: '*', close: '*', placeholder: 'italic text' },
  underline: { open: '__', close: '__', placeholder: 'underlined text' },
  strike: { open: '~~', close: '~~', placeholder: 'struck text' },
  highlight: { open: '==', close: '==', placeholder: 'highlighted' },
  code: { open: '`', close: '`', placeholder: 'code' },
  indigo: { open: '[indigo]', close: '[/indigo]', placeholder: 'accent' },
  mint: { open: '[mint]', close: '[/mint]', placeholder: 'accent' },
  amber: { open: '[amber]', close: '[/amber]', placeholder: 'accent' },
  coral: { open: '[coral]', close: '[/coral]', placeholder: 'accent' },
};

export interface ApplyFormatResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

export function applyFormatToSelection(
  value: string,
  start: number,
  end: number,
  kind: RichTextFormatKind
): ApplyFormatResult {
  const safeValue = String(value ?? '');
  const selStart = Math.max(0, Math.min(start, safeValue.length));
  const selEnd = Math.max(selStart, Math.min(end, safeValue.length));
  const selected = safeValue.slice(selStart, selEnd);
  const before = safeValue.slice(0, selStart);
  const after = safeValue.slice(selEnd);

  if (kind === 'blank') {
    const token = '____';
    const nextValue = `${before}${token}${after}`;
    const cursor = selStart + token.length;
    return { nextValue, selectionStart: cursor, selectionEnd: cursor };
  }

  if (kind === 'clear') {
    if (selected.length > 0) {
      const cleaned = stripRichTextMarkersRaw(selected);
      const nextValue = `${before}${cleaned}${after}`;
      return {
        nextValue,
        selectionStart: selStart,
        selectionEnd: selStart + cleaned.length,
      };
    }
    const cleanedAll = stripRichTextMarkersRaw(safeValue);
    return {
      nextValue: cleanedAll,
      selectionStart: cleanedAll.length,
      selectionEnd: cleanedAll.length,
    };
  }

  const spec = WRAPPER_MAP[kind];
  if (!spec) {
    return { nextValue: safeValue, selectionStart: selStart, selectionEnd: selEnd };
  }

  // Toggle off if the selection itself already includes the exact wrapper
  if (
    selected.startsWith(spec.open) &&
    selected.endsWith(spec.close) &&
    selected.length > spec.open.length + spec.close.length
  ) {
    const unwrapped = selected.slice(spec.open.length, selected.length - spec.close.length);
    const nextValue = `${before}${unwrapped}${after}`;
    return {
      nextValue,
      selectionStart: selStart,
      selectionEnd: selStart + unwrapped.length,
    };
  }

  // Toggle off if the surrounding text directly wraps the selected range
  if (selected.length > 0 && before.endsWith(spec.open) && after.startsWith(spec.close)) {
    const trimmedBefore = before.slice(0, before.length - spec.open.length);
    const trimmedAfter = after.slice(spec.close.length);
    const nextValue = `${trimmedBefore}${selected}${trimmedAfter}`;
    const newStart = trimmedBefore.length;
    return {
      nextValue,
      selectionStart: newStart,
      selectionEnd: newStart + selected.length,
    };
  }

  // Preserve leading/trailing whitespace outside formatting markers for crisp syntax
  if (selected.length > 0) {
    const leadMatch = /^\s*/.exec(selected)?.[0] || '';
    const trailMatch = /\s*$/.exec(selected)?.[0] || '';
    const core = selected.slice(leadMatch.length, selected.length - trailMatch.length);
    if (core.length > 0) {
      const wrapped = `${leadMatch}${spec.open}${core}${spec.close}${trailMatch}`;
      const nextValue = `${before}${wrapped}${after}`;
      const innerStart = selStart + leadMatch.length + spec.open.length;
      return {
        nextValue,
        selectionStart: innerStart,
        selectionEnd: innerStart + core.length,
      };
    }
  }

  const innerText = selected || spec.placeholder;
  const wrapped = `${spec.open}${innerText}${spec.close}`;
  const nextValue = `${before}${wrapped}${after}`;
  const innerStart = selStart + spec.open.length;
  return {
    nextValue,
    selectionStart: innerStart,
    selectionEnd: innerStart + innerText.length,
  };
}
