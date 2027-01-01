import React, { useMemo, useState } from 'react';
import {
  Copy,
  Gamepad2,
  Medal,
  Pencil,
  Play,
  Plus,
  Puzzle,
  Radio,
  Shuffle,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  TutorGameKind,
  TutorGamePack,
  TutorGameScore,
  TutorLanguageMode,
  TutorLesson,
} from '../../types/tutor';
import {
  TUTOR_GAME_KINDS,
  buildAutoLessonGamePack,
  buildVocabPairsFromLessons,
  computeChamberGameLeaderboard,
} from '../../utils/chamberGames';
import { deleteChamberGame, saveChamberGame } from '../../services/tutorChamberService';
import { ConfirmDeleteModal } from './ChamberModals';
import { ChamberGameBuilderModal } from './ChamberGameBuilderModal';
import { ChamberGamePlayer } from './ChamberGamePlayer';
import { getTutorCopy } from './tutorCopy';

const GAME_KIND_ICONS: Record<TutorGameKind, React.FC<{ size?: number }>> = {
  VOCAB_MATCH: Puzzle,
  WORD_SCRAMBLE: Shuffle,
  SPEED_BLITZ: Zap,
  MISSING_WORD: Gamepad2,
};

export const ChamberGamesTab: React.FC<{
  chamberId: string;
  currentUid: string;
  displayName: string;
  languageMode: TutorLanguageMode;
  isManager: boolean;
  isArabic: boolean;
  lessons: TutorLesson[];
  games: TutorGamePack[];
  gameScores: TutorGameScore[];
  onStartLiveWithGame?: (game: TutorGamePack) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  currentUid,
  displayName,
  languageMode,
  isManager,
  isArabic,
  lessons,
  games,
  gameScores,
  onStartLiveWithGame,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const [selectedLessonFilter, setSelectedLessonFilter] = useState<string>('');
  const [activeGame, setActiveGame] = useState<TutorGamePack | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<TutorGamePack | null>(null);
  const [gameToDelete, setGameToDelete] = useState<TutorGamePack | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [boardFilter, setBoardFilter] = useState<'ALL' | TutorGameKind>('ALL');

  const lessonsWithVocab = useMemo(
    () => lessons.filter((l) => (l.vocab || []).some((v) => v.term && v.meaningAr)),
    [lessons],
  );

  const instantPairs = useMemo(
    () => buildVocabPairsFromLessons(lessons, selectedLessonFilter || undefined, 16),
    [lessons, selectedLessonFilter],
  );

  const lessonTitleById = useMemo(
    () => new Map(lessons.map((l) => [l.id, l.title])),
    [lessons],
  );

  const leaderboard = useMemo(
    () =>
      computeChamberGameLeaderboard(
        gameScores,
        boardFilter === 'ALL' ? undefined : { gameKind: boardFilter },
      ),
    [gameScores, boardFilter],
  );

  const handleLaunchInstant = (kind: TutorGameKind) => {
    const lessonTitle = selectedLessonFilter ? lessonTitleById.get(selectedLessonFilter) : '';
    const title = lessonTitle
      ? `${copy.gameKinds[kind].title} · ${lessonTitle}`.slice(0, 80)
      : `${copy.gameKinds[kind].title}`;
    const pack = buildAutoLessonGamePack({
      chamberId,
      gameKind: kind,
      language: languageMode,
      lessons,
      lessonId: selectedLessonFilter || undefined,
      title,
    });
    if (!pack) {
      toast(copy.needLessonVocab, 'info');
      return;
    }
    setActiveGame(pack);
  };

  const handleDuplicate = async (gm: TutorGamePack) => {
    try {
      await saveChamberGame({
        chamberId,
        authorUid: currentUid,
        title: `${gm.title} (${isArabic ? 'نسخة' : 'Copy'})`.slice(0, 80),
        gameKind: gm.gameKind,
        language: gm.language,
        linkedLessonId: gm.linkedLessonId,
        pairs: gm.pairs,
        timeLimitSec: gm.timeLimitSec,
        status: 'DRAFT',
      });
      toast(isArabic ? 'تم نسخ اللعبة كمسودة.' : 'Game duplicated as draft.', 'badge');
    } catch {
      toast(isArabic ? 'تعذّر نسخ اللعبة.' : 'Could not duplicate game.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!gameToDelete) return;
    setDeleting(true);
    try {
      await deleteChamberGame(chamberId, gameToDelete.id);
      toast(isArabic ? 'تم حذف اللعبة.' : 'Game removed.', 'info');
      setGameToDelete(null);
    } catch {
      toast(isArabic ? 'تعذّر حذف اللعبة.' : 'Could not remove game.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (activeGame) {
    return (
      <ChamberGamePlayer
        chamberId={chamberId}
        game={activeGame}
        studentUid={currentUid}
        studentName={displayName}
        isArabic={isArabic}
        onExit={() => setActiveGame(null)}
        onScoreSaved={() => {}}
        toast={toast}
      />
    );
  }

  return (
    <div className="stack-md" data-testid="chamber-games-tab">
      {/* Header card */}
      <div className="card stack-sm tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <Gamepad2 size={18} style={{ color: 'var(--primary)' }} />
              <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.games}</h3>
            </div>
            <span className="xs muted">{copy.gamesSubtitle}</span>
          </div>
          {isManager ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="open-game-builder-btn"
              onClick={() => {
                setEditingGame(null);
                setBuilderOpen(true);
              }}
            >
              <Plus size={16} />
              <span>{copy.createGame}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Instant Play from Lesson Vocab */}
      <section className="card stack-sm">
        <div className="row-between" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <strong className="small">{copy.playFromLessons}</strong>
          {lessonsWithVocab.length > 0 ? (
            <select
              className="field"
              aria-label={copy.playFromLessons}
              style={{ width: 'auto', minWidth: 180, minHeight: 38 }}
              value={selectedLessonFilter}
              onChange={(e) => setSelectedLessonFilter(e.target.value)}
            >
              <option value="">{copy.allLessonsOption} ({instantPairs.length})</option>
              {lessonsWithVocab.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({l.vocab.length})
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="tutor-game-mode-grid">
          {TUTOR_GAME_KINDS.map((kind) => {
            const Icon = GAME_KIND_ICONS[kind];
            const disabled = instantPairs.length < 2;
            return (
              <button
                key={kind}
                type="button"
                className={`tutor-game-mode-card is-${kind.toLowerCase()}`}
                data-testid={`instant-game-card-${kind}`}
                disabled={disabled}
                onClick={() => handleLaunchInstant(kind)}
              >
                <div className="tutor-game-mode-icon">
                  <Icon size={20} />
                </div>
                <strong className="small">{copy.gameKinds[kind].title}</strong>
                <span className="xs muted">{copy.gameKinds[kind].desc}</span>
              </button>
            );
          })}
        </div>

        {instantPairs.length < 2 ? (
          <p className="xs muted" style={{ margin: 0 }}>{copy.needLessonVocab}</p>
        ) : null}
      </section>

      {/* Saved Custom Chamber Games */}
      <section className="stack-sm">
        <div className="row-between" style={{ alignItems: 'center' }}>
          <h4 className="card-title" style={{ margin: 0 }}>
            {copy.savedGamesHeading} ({games.length})
          </h4>
        </div>

        {games.length === 0 ? (
          <div className="card tutor-empty-card" style={{ padding: 26 }} data-testid="games-empty-state">
            <Gamepad2 size={32} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <div className="stack-xs" style={{ gap: 4, maxWidth: 420 }}>
              <strong className="small">{isArabic ? 'لا توجد ألعاب مخصصة بعد' : 'No custom games yet'}</strong>
              <p className="xs muted" style={{ margin: 0, lineHeight: 1.6 }}>
                {isManager
                  ? (isArabic
                      ? 'يمكنك اللعب فوراً باستخدام مفردات الدروس بالأعلى، أو إنشاء لعبة مخصصة وربطها بدرس لإدراجها تلقائياً في البث المباشر.'
                      : 'Launch instant games from lesson vocabulary above, or create a custom game linked to a lesson for live playlists.')
                  : copy.noGamesYet}
              </p>
            </div>
            {isManager ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingGame(null);
                  setBuilderOpen(true);
                }}
              >
                <Plus size={15} />
                <span>{copy.createGame}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid-2" style={{ gap: 12 }}>
            {games.map((gm) => {
              const Icon = GAME_KIND_ICONS[gm.gameKind];
              const linkedTitle = gm.linkedLessonId ? lessonTitleById.get(gm.linkedLessonId) : undefined;
              return (
                <div key={gm.id} className="card tutor-hub-card">
                  <div className="stack-xs" style={{ gap: 6 }}>
                    <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                      <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
                        <span className={`tutor-game-badge-icon is-${gm.gameKind.toLowerCase()}`}>
                          <Icon size={16} />
                        </span>
                        <strong className="small" dir="auto" style={{ overflowWrap: 'anywhere' }}>
                          {gm.title}
                        </strong>
                      </div>
                      {gm.status === 'DRAFT' ? (
                        <span className="badge-pill" style={{ background: 'var(--accent-soft)', color: 'var(--on-accent-soft)' }}>
                          {copy.draft}
                        </span>
                      ) : null}
                    </div>

                    <div className="tutor-meta-chips">
                      <span className="tutor-meta-chip">
                        {copy.gameKinds[gm.gameKind].title}
                      </span>
                      <span className="tutor-meta-chip">
                        {copy.pairsCount(gm.pairs.length)}
                      </span>
                      <span className="tutor-meta-chip mono tabular-nums">
                        <bdi dir="ltr">{gm.timeLimitSec}s</bdi>
                      </span>
                      {linkedTitle ? (
                        <span className="tutor-meta-chip" dir="auto">
                          {linkedTitle}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="tutor-card-footer">
                    <button
                      type="button"
                      className="btn btn-primary"
                      data-testid={`play-saved-game-${gm.id}`}
                      onClick={() => setActiveGame(gm)}
                    >
                      <Play size={14} />
                      <span>{copy.playGame}</span>
                    </button>

                    {isManager && onStartLiveWithGame ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        data-testid={`launch-live-game-${gm.id}`}
                        onClick={() => onStartLiveWithGame(gm)}
                      >
                        <Radio size={14} />
                        <span>{copy.launchLiveGame}</span>
                      </button>
                    ) : null}

                    {isManager ? (
                      <div className="row" style={{ gap: 4, marginInlineStart: 'auto' }}>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.edit}
                          onClick={() => {
                            setEditingGame(gm);
                            setBuilderOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={isArabic ? 'نسخ' : 'Duplicate'}
                          onClick={() => void handleDuplicate(gm)}
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.delete}
                          style={{ color: 'var(--secondary)' }}
                          onClick={() => setGameToDelete(gm)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Chamber Leaderboard */}
      <section className="card stack-sm" data-testid="chamber-game-leaderboard">
        <div className="row-between" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <Trophy size={18} style={{ color: 'var(--accent)' }} />
            <h4 className="card-title" style={{ margin: 0 }}>{copy.leaderboardHeading}</h4>
          </div>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`tutor-tab-pill${boardFilter === 'ALL' ? ' is-active' : ''}`}
              style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.76rem' }}
              onClick={() => setBoardFilter('ALL')}
            >
              {isArabic ? 'الكل' : 'All'}
            </button>
            {TUTOR_GAME_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={`tutor-tab-pill${boardFilter === kind ? ' is-active' : ''}`}
                style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={() => setBoardFilter(kind)}
              >
                {copy.gameKinds[kind].title}
              </button>
            ))}
          </div>
        </div>

        {leaderboard.length === 0 ? (
          <p className="small muted" style={{ margin: 0, textAlign: 'center', padding: 14 }}>
            {copy.noGameScores}
          </p>
        ) : (
          <div className="stack-xs" style={{ gap: 6 }}>
            {leaderboard.slice(0, 10).map((row, idx) => {
              const isMe = row.studentUid === currentUid;
              const rankClass = idx === 0 ? ' is-gold' : idx === 1 ? ' is-silver' : idx === 2 ? ' is-bronze' : '';
              return (
                <div
                  key={row.studentUid}
                  className={`tutor-leader-row${isMe ? ' is-me' : ''}`}
                >
                  <div className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
                    <span className={`tutor-rank-pill${rankClass}`}>
                      {idx < 3 ? <Medal size={13} /> : null}
                      <bdi dir="ltr" className="mono tabular-nums">#{idx + 1}</bdi>
                    </span>
                    <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                      <strong className="small" dir="auto" style={{ overflowWrap: 'anywhere' }}>
                        {row.studentName}
                      </strong>
                      <span className="xs muted">
                        {row.gamesPlayed} {isArabic ? 'جولات' : row.gamesPlayed === 1 ? 'round' : 'rounds'} ·{' '}
                        <bdi dir="ltr">{row.avgAccuracyPct}%</bdi> · 🔥 <bdi dir="ltr">{row.bestStreak}</bdi>
                      </span>
                    </div>
                  </div>
                  <strong className="mono tabular-nums" style={{ color: 'var(--primary)', fontSize: '1.05rem' }}>
                    <bdi dir="ltr">{row.totalPoints}</bdi>
                  </strong>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {builderOpen ? (
        <ChamberGameBuilderModal
          chamberId={chamberId}
          authorUid={currentUid}
          defaultLanguage={languageMode}
          lessons={lessons}
          editingGame={editingGame}
          isArabic={isArabic}
          onClose={() => {
            setBuilderOpen(false);
            setEditingGame(null);
          }}
          onSaved={(_id, published) => {
            setBuilderOpen(false);
            setEditingGame(null);
            toast(
              published
                ? isArabic ? 'تم نشر اللعبة داخل القاعة!' : 'Game published to chamber!'
                : isArabic ? 'تم حفظ اللعبة كمسودة.' : 'Game saved as draft.',
              'badge',
            );
          }}
        />
      ) : null}

      {gameToDelete ? (
        <ConfirmDeleteModal
          isArabic={isArabic}
          title={copy.deleteGameTitle}
          description={copy.deleteGameDesc(gameToDelete.title)}
          confirmLabel={copy.deleteGameConfirm}
          busy={deleting}
          testId="confirm-delete-game-modal"
          onCancel={() => setGameToDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}
    </div>
  );
};
