import React, { useMemo } from 'react';
import { RichTextToken, parseRichText } from '../utils/richText';

function renderTokens(tokens: RichTextToken[], keyPrefix: string): React.ReactNode[] {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (tok.type) {
      case 'text':
        return <React.Fragment key={key}>{tok.value}</React.Fragment>;
      case 'linebreak':
        return <br key={key} />;
      case 'blank':
        return (
          <span key={key} className="rt-blank" aria-label="blank">
            {tok.value}
          </span>
        );
      case 'bold':
        return (
          <strong key={key} className="rt-bold">
            {renderTokens(tok.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="rt-italic">
            {renderTokens(tok.children, key)}
          </em>
        );
      case 'underline':
        return (
          <span key={key} className="rt-underline">
            {renderTokens(tok.children, key)}
          </span>
        );
      case 'strike':
        return (
          <del key={key} className="rt-strike">
            {renderTokens(tok.children, key)}
          </del>
        );
      case 'highlight':
        return (
          <mark key={key} className="rt-highlight">
            {renderTokens(tok.children, key)}
          </mark>
        );
      case 'code':
        return (
          <code key={key} className="rt-code">
            {tok.value}
          </code>
        );
      case 'color':
        return (
          <span key={key} className={`rt-color-${tok.color}`}>
            {renderTokens(tok.children, key)}
          </span>
        );
    }
  });
}

export const FormattedText: React.FC<{
  text?: string | null;
  fallback?: string;
}> = ({ text, fallback = '' }) => {
  const effective = String(text ?? '') || fallback;
  const tokens = useMemo(() => parseRichText(effective), [effective]);
  return <>{renderTokens(tokens, 'rt')}</>;
};
