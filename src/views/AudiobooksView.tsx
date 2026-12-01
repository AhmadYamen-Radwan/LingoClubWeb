import React, { useEffect, useMemo, useState } from 'react';
import { ActivityType, AudiobookItem, AudiobookParagraph } from '../types';
import { useApp } from '../context/AppContext';
import { CURATED_AUDIOBOOKS } from '../data/audiobooks';
import { ttsSpeaker } from '../services/speechMedia';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';
import { CEFR_LEVELS } from '../utils/constants';

export const AudiobooksView: React.FC = () => {
  const {
    profile,
    awardActivity,
    markAudiobookChapterDone,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const [cefrFilter, setCefrFilter] = useState<string>('ALL');
  const [bookId, setBookId] = useState(CURATED_AUDIOBOOKS[0]?.id || '');
  const [chapIdx, setChapIdx] = useState(0);
  const [rate, setRate] = useState(1.0);
  const [showArabic, setShowArabic] = useState(true);
  const [activeParaIdx, setActiveParaIdx] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const completedChapterIds = useMemo(
    () => profile.completedAudiobookChapters || [],
    [profile.completedAudiobookChapters]
  );

  const filteredBooks = useMemo(() => {
    if (cefrFilter === 'ALL') return CURATED_AUDIOBOOKS;
    return CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === cefrFilter);
  }, [cefrFilter]);

  const totalChaptersCount = useMemo(
    () => CURATED_AUDIOBOOKS.reduce((sum, b) => sum + b.chapters.length, 0),
    []
  );

  const book: AudiobookItem =
    filteredBooks.find((b) => b.id === bookId) ||
    filteredBooks[0] ||
    CURATED_AUDIOBOOKS[0];

  const safeChapIdx = Math.min(chapIdx, Math.max(0, (book?.chapters.length || 1) - 1));
  const chapter = book?.chapters[safeChapIdx];

  useEffect(() => {
    return () => {
      ttsSpeaker.stop();
    };
  }, []);

  const paragraphs: AudiobookParagraph[] = (chapter?.paragraphs || []).map((p, idx) =>
    typeof p === 'string'
      ? { id: `p_${idx}`, english: p, arabic: '' }
      : p
  );

  const selectBook = (nextId: string) => {
    ttsSpeaker.stop();
    setIsPlaying(false);
    setActiveParaIdx(null);
    setBookId(nextId);
    setChapIdx(0);
    sfx.playClick();
  };

  const selectChapter = (nextIdx: number) => {
    ttsSpeaker.stop();
    setIsPlaying(false);
    setActiveParaIdx(null);
    setChapIdx(nextIdx);
    sfx.playClick();
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      ttsSpeaker.stop();
      setIsPlaying(false);
      setActiveParaIdx(null);
      return;
    }
    if (paragraphs.length === 0) return;
    sfx.playClick();
    setIsPlaying(true);
    ttsSpeaker.speakParagraphs(
      paragraphs.map((p) => p.english),
      {
        startIndex: activeParaIdx ?? 0,
        rate,
        lang: 'en-US',
        onParagraphStart: (idx) => setActiveParaIdx(idx),
        onComplete: () => {
          setIsPlaying(false);
          setActiveParaIdx(null);
        },
      }
    );
  };

  const handleFinishChapter = async () => {
    const chapKey = chapter?.id || `${book.id}_ch_${safeChapIdx}`;
    if (completedChapterIds.includes(chapKey)) {
      sfx.playClick();
      toast('Chapter already completed — re-reading does not duplicate XP.', 'info');
      return;
    }
    sfx.playFanfare();
    triggerConfetti();
    await markAudiobookChapterDone(chapKey);
    await awardActivity({
      activityType: ActivityType.AUDIOBOOK,
      title: `${book.title} · ${chapter?.title || 'Chapter'}`,
      cefrLevel: book.cefrLevel,
      score: 120,
      xpDelta: 55,
      audiobooksFinishedDelta: 1,
      wordsPracticed: paragraphs.length * 12,
    });
    toast('Chapter finished! +55 XP', 'info');
  };

  return (
    <div className="stack-lg" data-testid="audiobooks-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.audiobooksTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.audiobooksSubtitle(CURATED_AUDIOBOOKS.length, totalChaptersCount)}
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => navigate('home')}
        >
          {uiStrings.nav.backHomeBtn}
        </button>
      </div>

      {/* Filter & Story Picker */}
      <section className="card stack-sm" aria-label="Story library controls">
        <div className="row-between row-wrap">
          <div className="row-wrap">
            {(['ALL', ...CEFR_LEVELS] as string[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`chip ${cefrFilter === lvl ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setCefrFilter(lvl);
                  const nextList =
                    lvl === 'ALL'
                      ? CURATED_AUDIOBOOKS
                      : CURATED_AUDIOBOOKS.filter((b) => b.cefrLevel === lvl);
                  if (nextList.length > 0 && !nextList.some((b) => b.id === bookId)) {
                    selectBook(nextList[0].id);
                  }
                }}
              >
                {lvl === 'ALL' ? uiStrings.views.allWithCount(CURATED_AUDIOBOOKS.length) : lvl}
              </button>
            ))}
          </div>

          <div className="select-row" style={{ width: 'auto', minWidth: 230 }}>
            <label htmlFor="audiobook-story-select" className="sr-only">
              Choose story
            </label>
            <select
              id="audiobook-story-select"
              className="field field-compact"
              style={{ minWidth: 220 }}
              value={book.id}
              onChange={(e) => selectBook(e.target.value)}
            >
              {filteredBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.cefrLevel}] {b.title} ({b.chapters.length} ch)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          {filteredBooks.map((b) => {
            const doneCount = b.chapters.filter((ch, i) =>
              completedChapterIds.includes(ch.id || `${b.id}_ch_${i}`)
            ).length;
            const active = book.id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                className={`card tactile-card stack-xs ${active ? 'card-soft-primary' : ''}`}
                style={{
                  textAlign: 'left',
                  padding: 13,
                  borderColor: active ? 'var(--primary)' : 'var(--outline-soft)',
                }}
                onClick={() => selectBook(b.id)}
              >
                <div className="row-between" style={{ width: '100%' }}>
                  <strong className="small">{b.title}</strong>
                  <CefrBadge level={b.cefrLevel} />
                </div>
                <span className="xs muted">
                  {b.genre} · {b.chapters.length} chapters
                  {doneCount > 0 ? ` · ${doneCount}/${b.chapters.length} completed` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Player Card */}
      <section className="card card-soft-primary stack-sm">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              {book.title}
            </h2>
            <span className="xs muted">
              {book.subtitle || book.genre} · Narrated by {book.narrator || 'Lingo Studio'}
            </span>
          </div>
          <div className="row">
            <CefrBadge level={book.cefrLevel} />
            <div className={`eq-bars ${isPlaying ? 'active' : ''}`} aria-hidden="true">
              <div className="eq-bar" />
              <div className="eq-bar" />
              <div className="eq-bar" />
              <div className="eq-bar" />
            </div>
          </div>
        </div>

        {/* Chapters */}
        <div className="row-wrap">
          {book.chapters.map((ch, idx) => {
            const chapKey = ch.id || `${book.id}_ch_${idx}`;
            const done = completedChapterIds.includes(chapKey);
            return (
              <button
                key={ch.id || idx}
                type="button"
                className={`chip ${idx === safeChapIdx ? 'selected' : ''}`}
                onClick={() => selectChapter(idx)}
              >
                {done ? '✓ ' : ''}Ch {idx + 1}: {ch.title}
              </button>
            );
          })}
        </div>

        {/* Playback Controls */}
        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={handleTogglePlay}>
              {isPlaying ? '⏹ Stop Reading' : '▶ Listen Chapter'}
            </button>
            <button
              type="button"
              className={`chip ${showArabic ? 'selected' : ''}`}
              onClick={() => setShowArabic((v) => !v)}
            >
              {showArabic ? 'Arabic On' : 'Arabic Off'}
            </button>
          </div>
          <div className="row">
            {[0.8, 1.0, 1.2].map((spd) => (
              <button
                key={spd}
                type="button"
                className={`chip ${rate === spd ? 'selected' : ''}`}
                onClick={() => setRate(spd)}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter Paragraphs */}
      {chapter ? (
        <div className="stack-sm">
          <div className="row-between row-wrap">
            <span className="small" style={{ fontWeight: 800 }}>
              Chapter {safeChapIdx + 1} of {book.chapters.length}: {chapter.title}
            </span>
            <span className="xs muted tabular-nums">
              ~{chapter.durationMin || 3} min read · {paragraphs.length} sections
            </span>
          </div>

          {paragraphs.map((para, idx) => (
            <div
              key={para.id || idx}
              className={`card stack-xs ${activeParaIdx === idx ? 'card-soft-mint' : ''}`}
            >
              <div className="row-between">
                <span className="xs muted mono">
                  Paragraph {idx + 1}
                  {para.keyVocabulary && para.keyVocabulary.length > 0
                    ? ` · Key words: ${para.keyVocabulary.join(', ')}`
                    : ''}
                </span>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={`Read paragraph ${idx + 1}`}
                  onClick={() => {
                    setActiveParaIdx(idx);
                    ttsSpeaker.speak(para.english, {
                      rate,
                      onEnd: () => setActiveParaIdx(null),
                    });
                  }}
                >
                  🔊
                </button>
              </div>
              <TranslatableText text={para.english} className="ltr-text" />
              {showArabic && para.arabic ? (
                <p
                  className="small muted arabic-text"
                  dir="rtl"
                  style={{
                    margin: '4px 0 0',
                    paddingTop: 8,
                    borderTop: '1px solid var(--outline-soft)',
                  }}
                >
                  {para.arabic}
                </p>
              ) : null}
            </div>
          ))}

          {chapter.reflectionPrompt ? (
            <div className="card card-soft-amber stack-xs">
              <span className="xs muted" style={{ fontWeight: 800 }}>
                CLUB DISCUSSION PROMPT
              </span>
              <p className="small" style={{ margin: 0 }}>
                {chapter.reflectionPrompt}
              </p>
            </div>
          ) : null}

          <div className="row-between row-wrap">
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={safeChapIdx === 0}
                onClick={() => selectChapter(Math.max(0, safeChapIdx - 1))}
              >
                ← Previous Chapter
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={safeChapIdx >= book.chapters.length - 1}
                onClick={() => selectChapter(Math.min(book.chapters.length - 1, safeChapIdx + 1))}
              >
                Next Chapter →
              </button>
            </div>
            {(() => {
              const chapKey = chapter?.id || `${book.id}_ch_${safeChapIdx}`;
              const alreadyDone = completedChapterIds.includes(chapKey);
              return (
                <button
                  type="button"
                  className={`btn ${alreadyDone ? 'btn-mint' : 'btn-primary'}`}
                  onClick={() => void handleFinishChapter()}
                >
                  {alreadyDone ? '✓ Chapter Completed' : '✓ Complete Chapter (+55 XP)'}
                </button>
              );
            })()}
          </div>
        </div>
      ) : null}
    </div>
  );
};
