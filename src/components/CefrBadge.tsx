import React from 'react';
import { CefrLevel } from '../types';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

export const CefrBadge: React.FC<{ level?: CefrLevel | string }> = ({ level = 'B1' }) => {
  const clean = String(level || 'B1').toUpperCase();
  const cls =
    clean === 'A1'
      ? 'cefr-A1'
      : clean === 'A2'
        ? 'cefr-A2'
        : clean === 'B2'
          ? 'cefr-B2'
          : clean === 'C1'
            ? 'cefr-C1'
            : clean === 'C2'
              ? 'cefr-C2'
              : 'cefr-B1';
  return <span className={`badge-pill ${cls}`}>{clean}</span>;
};

export const AppHeroBanner: React.FC<{
  imageSrc: string;
  alt: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  headingLevel?: 'h1' | 'h2';
}> = ({ imageSrc, alt, eyebrow, title, subtitle, action, headingLevel = 'h1' }) => {
  const titleArabic = hasArabicChars(title);
  const subArabic = subtitle ? hasArabicChars(subtitle) : false;
  const HeadingTag = headingLevel;
  return (
    <section className="hero-banner" aria-label={title}>
      <div className="hero-banner-media">
        <img src={imageSrc} alt={alt} />
        <div className="hero-banner-overlay stack-xs">
          {eyebrow ? (
            <span
              dir={resolveTextDirection(eyebrow)}
              className={`xs ${hasArabicChars(eyebrow) ? 'arabic-text' : ''}`}
              style={{ textTransform: 'uppercase', letterSpacing: hasArabicChars(eyebrow) ? 0 : '0.08em', opacity: 0.92, fontWeight: 700 }}
            >
              {eyebrow}
            </span>
          ) : null}
          <HeadingTag
            dir={resolveTextDirection(title)}
            className={`section-title ${titleArabic ? 'arabic-text' : ''}`}
            style={{ color: '#FFFFFF', margin: 0 }}
          >
            {title}
          </HeadingTag>
          {subtitle ? (
            <p
              dir={resolveTextDirection(subtitle)}
              className={`small ${subArabic ? 'arabic-text' : ''}`}
              style={{ color: 'rgba(255,255,255,0.9)', margin: 0 }}
            >
              {subtitle}
            </p>
          ) : null}
          {action ? <div style={{ paddingTop: 6 }}>{action}</div> : null}
        </div>
      </div>
    </section>
  );
};
