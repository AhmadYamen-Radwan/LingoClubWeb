import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Plus, Trash2, X } from 'lucide-react';
import type {
  TutorContentStatus,
  TutorGameKind,
  TutorGamePack,
  TutorGamePair,
  TutorLanguageMode,
  TutorLesson,
} from '../../types/tutor';
import {
  DEFAULT_GAME_TIME_SEC,
  MAX_GAME_PAIRS,
  MAX_GAME_TIME_SEC,
  MIN_GAME_PAIRS,
  MIN_GAME_TIME_SEC,
  TUTOR_GAME_KINDS,
  buildVocabPairsFromLessons,
  clampGameTimeLimit,
  sanitizeGamePairs,
} from '../../utils/chamberGames';
import { saveChamberGame } from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

export const ChamberGameBuilderModal: React.FC<{
  chamberId: string;
  authorUid: string;
  defaultLanguage: TutorLanguageMode;
  lessons: TutorLesson[];
  editingGame: TutorGamePack | null;
  isArabic: boolean;
  onClose: () => void;
  onSaved: (gameId: string, published: boolean) => void;
}> = ({
  chamberId,
  authorUid,
  defaultLanguage,
  lessons,
  editingGame,
  isArabic,
  onClose,
  onSaved,
}) => {
  const copy = getTutorCopy(isArabic);
  const [title, setTitle] = useState(editingGame?.title || '');
  const [gameKind, setGameKind] = useState<TutorGameKind>(editingGame?.gameKind || 'VOCAB_MATCH');
  const [language, setLanguage] = useState<TutorLanguageMode>(editingGame?.language || defaultLanguage);
  const [linkedLessonId, setLinkedLessonId] = useState(editingGame?.linkedLessonId || '');
  const [timeLimitSec, setTimeLimitSec] = useState<number>(
    editingGame?.timeLimitSec ?? DEFAULT_GAME_TIME_SEC,
  );
  const [pairs, setPairs] = useState<TutorGamePair[]>(
    editingGame?.pairs?.length
      ? editingGame.pairs.map((p) => ({ term: p.term, clue: p.clue, example: p.example || '' }))
      : [
          { term: '', clue: '', example: '' },
          { term: '', clue: '', example: '' },
        ],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const lessonsWithVocab = lessons.filter((l) => (l.vocab || []).some((v) => v.term && v.meaningAr));

  const handleImportLessonVocab = (lessonId: string) => {
    if (!lessonId) return;
    const imported = buildVocabPairsFromLessons(lessons, lessonId, MAX_GAME_PAIRS);
    if (imported.length === 0) {
      setError(
        isArabic
          ? 'هذا الدرس لا يحتوي على مفردات بعد.'
          : 'This lesson has no vocabulary items yet.',
      );
      return;
    }
    setLinkedLessonId(lessonId);
    setPairs(imported.map((p) => ({ term: p.term, clue: p.clue, example: p.example || '' })));
    setError('');
  };

  const updatePair = (idx: number, field: keyof TutorGamePair, value: string) => {
    setPairs((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const addPairRow = () => {
    if (pairs.length >= MAX_GAME_PAIRS) return;
    setPairs((prev) => [...prev, { term: '', clue: '', example: '' }]);
  };

  const removePairRow = (idx: number) => {
    if (pairs.length <= 2) return;
    setPairs((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (status: TutorContentStatus) => {
    const cleanTitle = title.trim();
    const cleanPairs = sanitizeGamePairs(pairs);
    if (cleanTitle.length < 2) {
      setError(
        isArabic
          ? 'أدخل عنواناً للعبة (حرفين على الأقل).'
          : 'Enter a game title (at least 2 characters).',
      );
      return;
    }
    if (cleanPairs.length < MIN_GAME_PAIRS) {
      setError(
        isArabic
          ? 'أضف زوجين صالحين على الأقل (الكلمة + المعنى/التلميح).'
          : 'Add at least 2 valid word & clue pairs.',
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const id = await saveChamberGame({
        chamberId,
        authorUid,
        gameId: editingGame?.id,
        title: cleanTitle,
        gameKind,
        language,
        linkedLessonId,
        pairs: cleanPairs,
        timeLimitSec: clampGameTimeLimit(timeLimitSec),
        status,
      });
      onSaved(id, status === 'PUBLISHED');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isArabic
          ? 'تعذّر حفظ اللعبة.'
          : 'Could not save game.',
      );
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-builder-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="chamber-game-builder-modal"
    >
      <div className="modal-card stack-md" style={{ maxWidth: 620, width: '100%', maxHeight: '90dvh', overflowY: 'auto' }}>
        <div className="row-between">
          <h2 id="game-builder-title" className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {editingGame ? copy.editGame : copy.createGame}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose} disabled={busy}>
            <X size={18} />
          </button>
        </div>

        <div className="stack-sm">
          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'عنوان اللعبة' : 'Game Title'}</span>
            <input
              type="text"
              className="field"
              data-testid="game-builder-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder={isArabic ? 'أدخل عنوان اللعبة' : 'Enter a game title'}
            />
          </label>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'نوع اللعبة' : 'Game Mode'}</span>
              <select
                className="field"
                data-testid="game-builder-kind-select"
                value={gameKind}
                onChange={(e) => setGameKind(e.target.value as TutorGameKind)}
              >
                {TUTOR_GAME_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {copy.gameKinds[kind].title}
                  </option>
                ))}
              </select>
            </label>

            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'اللغة' : 'Language'}</span>
              <select
                className="field"
                value={language}
                onChange={(e) => setLanguage(e.target.value as TutorLanguageMode)}
              >
                <option value="BILINGUAL">{copy.langModes.BILINGUAL}</option>
                <option value="EN">{copy.langModes.EN}</option>
                <option value="AR">{copy.langModes.AR}</option>
              </select>
            </label>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{copy.timeLimitLabel}</span>
              <input
                type="number"
                className="field tabular-nums"
                min={MIN_GAME_TIME_SEC}
                max={MAX_GAME_TIME_SEC}
                step={10}
                value={timeLimitSec}
                onChange={(e) => setTimeLimitSec(Number(e.target.value) || DEFAULT_GAME_TIME_SEC)}
              />
            </label>

            <label className="stack-xs">
              <span className="small strong">
                {isArabic ? 'ربط بدرس (اختياري)' : 'Link Lesson (optional)'}
              </span>
              <select
                className="field"
                value={linkedLessonId}
                onChange={(e) => setLinkedLessonId(e.target.value)}
              >
                <option value="">{isArabic ? 'بدون ربط' : 'No linked lesson'}</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {lessonsWithVocab.length > 0 ? (
            <div className="surface-soft row-between" style={{ padding: '10px 12px', borderRadius: 12, gap: 8, flexWrap: 'wrap' }}>
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <BookOpen size={15} style={{ color: 'var(--primary)' }} />
                <span className="xs strong">{copy.importFromLesson}</span>
              </div>
              <select
                className="field"
                style={{ width: 'auto', minWidth: 180, minHeight: 38 }}
                defaultValue=""
                aria-label={copy.importFromLesson}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) handleImportLessonVocab(val);
                  e.currentTarget.value = '';
                }}
              >
                <option value="">{isArabic ? 'اختر درساً للاستيراد...' : 'Choose a lesson...'}</option>
                {lessonsWithVocab.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} ({l.vocab.length})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="stack-xs">
            <div className="row-between" style={{ alignItems: 'center' }}>
              <span className="small strong">
                {isArabic ? 'المفردات والتلميحات' : 'Word & Clue Pairs'} ({pairs.length}/{MAX_GAME_PAIRS})
              </span>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 36 }}
                disabled={pairs.length >= MAX_GAME_PAIRS}
                onClick={addPairRow}
              >
                <Plus size={14} />
                <span>{isArabic ? 'إضافة صف' : 'Add Pair'}</span>
              </button>
            </div>

            <div className="stack-xs" style={{ gap: 8 }}>
              {pairs.map((pair, idx) => (
                <div key={idx} className="tutor-game-pair-row">
                  <div className="grid-2" style={{ gap: 8, flex: 1 }}>
                    <input
                      type="text"
                      className="field"
                      dir="auto"
                      value={pair.term}
                      maxLength={80}
                      onChange={(e) => updatePair(idx, 'term', e.target.value)}
                      placeholder={isArabic ? 'الكلمة أو المصطلح' : 'Term / word'}
                      aria-label={`${isArabic ? 'الكلمة' : 'Term'} ${idx + 1}`}
                    />
                    <input
                      type="text"
                      className="field"
                      dir="auto"
                      value={pair.clue}
                      maxLength={160}
                      onChange={(e) => updatePair(idx, 'clue', e.target.value)}
                      placeholder={isArabic ? 'المعنى أو التلميح' : 'Meaning / clue'}
                      aria-label={`${isArabic ? 'المعنى' : 'Clue'} ${idx + 1}`}
                    />
                  </div>
                  <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="field"
                      dir="auto"
                      value={pair.example || ''}
                      maxLength={220}
                      onChange={(e) => updatePair(idx, 'example', e.target.value)}
                      placeholder={
                        isArabic
                          ? 'جملة مثال (اختياري، رائعة للكلمة المفقودة)'
                          : 'Example sentence (optional, powers Missing Word)'
                      }
                      aria-label={`${isArabic ? 'مثال' : 'Example'} ${idx + 1}`}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={isArabic ? 'حذف الصف' : 'Remove pair'}
                      disabled={pairs.length <= 2}
                      onClick={() => removePairRow(idx)}
                      style={{ color: pairs.length > 2 ? 'var(--secondary)' : undefined }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {error ? (
            <p className="small" style={{ color: 'var(--secondary)', margin: 0 }} role="alert">
              {error}
            </p>
          ) : null}

          <div className="row-end" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
              {copy.cancel}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() => void handleSave('DRAFT')}
            >
              {copy.draft}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="game-builder-publish-btn"
              disabled={busy}
              onClick={() => void handleSave('PUBLISHED')}
            >
              {busy ? (isArabic ? 'جارٍ الحفظ...' : 'Saving...') : copy.publish}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
