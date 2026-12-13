import React, { useRef, useState } from 'react';
import { RichTextFormatKind, applyFormatToSelection } from '../utils/richText';

interface RichTextFieldProps {
  id: string;
  label?: React.ReactNode;
  value: string;
  onChange: (nextValue: string) => void;
  multiline?: boolean;
  rows?: number;
  dir?: 'auto' | 'ltr' | 'rtl';
  className?: string;
  placeholder?: string;
  toolbarMode?: 'always' | 'focus' | 'compact';
  allowBlank?: boolean;
  testId?: string;
}

const FORMAT_BUTTONS: Array<{
  kind: RichTextFormatKind;
  label: string;
  title: string;
  className?: string;
}> = [
  { kind: 'bold', label: 'B', title: 'Bold (Ctrl/Cmd+B)', className: 'rt-btn-bold' },
  { kind: 'italic', label: 'I', title: 'Italic (Ctrl/Cmd+I)', className: 'rt-btn-italic' },
  { kind: 'underline', label: 'U', title: 'Underline (Ctrl/Cmd+U)', className: 'rt-btn-underline' },
  { kind: 'strike', label: 'S', title: 'Strikethrough', className: 'rt-btn-strike' },
  { kind: 'highlight', label: 'HL', title: 'Highlight marker', className: 'rt-btn-hl' },
  { kind: 'code', label: '</>', title: 'Inline code', className: 'rt-btn-code' },
];

const COLOR_BUTTONS: Array<{
  kind: 'indigo' | 'mint' | 'amber' | 'coral';
  label: string;
  title: string;
  swatch: string;
}> = [
  { kind: 'indigo', label: 'Indigo', title: 'Indigo emphasis', swatch: '#563AE4' },
  { kind: 'mint', label: 'Mint', title: 'Emerald mint emphasis', swatch: '#059669' },
  { kind: 'amber', label: 'Amber', title: 'Warm amber emphasis', swatch: '#D97706' },
  { kind: 'coral', label: 'Coral', title: 'Coral red emphasis', swatch: '#E11D48' },
];

export const RichTextField: React.FC<RichTextFieldProps> = ({
  id,
  label,
  value,
  onChange,
  multiline = false,
  rows = 3,
  dir = 'auto',
  className = '',
  placeholder,
  toolbarMode = 'always',
  allowBlank = true,
  testId,
}) => {
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [manualToggle, setManualToggle] = useState(false);

  const showToolbar = toolbarMode === 'always' || focused || manualToggle;
  const compact = toolbarMode === 'compact' || toolbarMode === 'focus';

  const applyFormat = (kind: RichTextFormatKind) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const res = applyFormatToSelection(value, start, end, kind);
    onChange(res.nextValue);
    requestAnimationFrame(() => {
      const target = inputRef.current;
      if (!target) return;
      target.focus();
      try {
        target.setSelectionRange(res.selectionStart, res.selectionEnd);
      } catch {
        // Ignore selection errors on unsupported input types
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyFormat('bold');
    } else if (key === 'i') {
      e.preventDefault();
      applyFormat('italic');
    } else if (key === 'u') {
      e.preventDefault();
      applyFormat('underline');
    }
  };

  return (
    <div
      className="rt-field-wrap"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      {label || toolbarMode !== 'always' ? (
        <div className="row-between" style={{ gap: 8 }}>
          {label ? (
            <label htmlFor={id} className="field-label" style={{ margin: 0 }}>
              {label}
            </label>
          ) : (
            <span />
          )}
          {toolbarMode !== 'always' ? (
            <button
              type="button"
              className={`rt-toggle-pill ${showToolbar ? 'is-open' : ''}`}
              aria-label={`Toggle text formatting toolbar for ${id}`}
              aria-expanded={showToolbar}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setManualToggle((prev) => !prev);
                inputRef.current?.focus();
              }}
            >
              Aa Format
            </button>
          ) : null}
        </div>
      ) : null}

      {showToolbar ? (
        <div
          className={`rt-toolbar ${compact ? 'is-compact' : ''}`}
          role="toolbar"
          aria-label="Text formatting tools"
          data-testid={testId ? `${testId}-toolbar` : undefined}
        >
          <div className="rt-toolbar-group">
            {FORMAT_BUTTONS.map((btn) => (
              <button
                key={btn.kind}
                type="button"
                className={`rt-tool-btn ${btn.className || ''}`}
                title={btn.title}
                aria-label={btn.title}
                data-testid={testId ? `${testId}-fmt-${btn.kind}` : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat(btn.kind)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <span className="rt-toolbar-sep" aria-hidden="true" />

          <div className="rt-toolbar-group">
            {COLOR_BUTTONS.map((clr) => (
              <button
                key={clr.kind}
                type="button"
                className="rt-tool-btn rt-color-btn"
                title={clr.title}
                aria-label={clr.title}
                data-testid={testId ? `${testId}-fmt-${clr.kind}` : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat(clr.kind)}
              >
                <span className="rt-swatch" style={{ background: clr.swatch }} aria-hidden="true" />
                {!compact ? <span className="rt-color-label">{clr.label}</span> : null}
              </button>
            ))}
          </div>

          <span className="rt-toolbar-sep" aria-hidden="true" />

          <div className="rt-toolbar-group">
            {allowBlank ? (
              <button
                type="button"
                className="rt-tool-btn"
                title="Insert fill-in-the-blank"
                aria-label="Insert fill-in-the-blank"
                data-testid={testId ? `${testId}-fmt-blank` : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyFormat('blank')}
              >
                ____ Blank
              </button>
            ) : null}
            <button
              type="button"
              className="rt-tool-btn rt-tool-clear"
              title="Clear formatting markers"
              aria-label="Clear formatting"
              data-testid={testId ? `${testId}-fmt-clear` : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormat('clear')}
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}

      {multiline ? (
        <textarea
          ref={(el) => {
            inputRef.current = el;
          }}
          id={id}
          data-testid={testId}
          dir={dir}
          rows={rows}
          className={`field rt-input ${className}`.trim()}
          value={value}
          onFocus={() => setFocused(true)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />
      ) : (
        <input
          ref={(el) => {
            inputRef.current = el;
          }}
          id={id}
          data-testid={testId}
          type="text"
          dir={dir}
          className={`field rt-input ${className}`.trim()}
          value={value}
          onFocus={() => setFocused(true)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />
      )}
    </div>
  );
};
