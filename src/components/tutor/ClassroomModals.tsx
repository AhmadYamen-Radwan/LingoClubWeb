import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, BookOpen, Gamepad2, Play, Plus, Save, Send, Timer, X } from 'lucide-react';
import type {
  ClassroomPresenceUser,
  TutorGameKind,
  TutorGamePack,
  TutorLanguageMode,
  TutorLesson,
  TutorQuiz,
  TutorRoleplay,
} from '../../types/tutor';
import {
  TUTOR_GAME_KINDS,
  buildAutoLessonGamePack,
  buildVocabPairsFromLessons,
} from '../../utils/chamberGames';
import {
  BUILT_IN_ROLEPLAY_TEMPLATES,
  MAX_POLL_OPTIONS,
  isChamberManagerRole,
} from '../../utils/tutorChamber';
import { getTutorCopy } from './tutorCopy';

export const SaveBoardToLessonModal: React.FC<{
  lessons: TutorLesson[];
  isArabic: boolean;
  onSave: (lessonId: string) => void;
  onClose: () => void;
}> = ({ lessons, isArabic, onSave, onClose }) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 460 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.saveSnapshotToLesson}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {lessons.length === 0 ? (
          <p className="small muted">
            {isArabic
              ? 'أنشئ درساً أولاً من تبويب الدروس لحفظ السبورة فيه.'
              : 'Create a lesson in the Lessons tab first to attach this board snapshot.'}
          </p>
        ) : (
          <div className="stack-xs">
            {lessons.map((l) => (
              <button
                key={l.id}
                type="button"
                className="btn btn-outline"
                style={{ justifyContent: 'space-between', textAlign: 'start' }}
                onClick={() => onSave(l.id)}
              >
                <span dir="auto">{l.title}</span>
                <Save size={15} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export const LessonCardPickerModal: React.FC<{
  lessons: TutorLesson[];
  isArabic: boolean;
  onPick: (lesson: TutorLesson) => void;
  onClose: () => void;
}> = ({ lessons, isArabic, onPick, onClose }) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 460 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.lessonCard}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {lessons.length === 0 ? (
          <p className="small muted">{copy.noLessons}</p>
        ) : (
          <div className="stack-xs" style={{ maxHeight: 340, overflowY: 'auto' }}>
            {lessons.map((l) => (
              <button
                key={l.id}
                type="button"
                className="btn btn-outline"
                style={{ justifyContent: 'space-between', textAlign: 'start' }}
                onClick={() => onPick(l)}
              >
                <span dir="auto">{l.title}</span>
                <BookOpen size={15} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export const QuizPickerModal: React.FC<{
  quizzes: TutorQuiz[];
  raisedQueue: ClassroomPresenceUser[];
  presence: ClassroomPresenceUser[];
  isArabic: boolean;
  onStartTurnQuiz: (quiz: TutorQuiz, queue: Array<{ uid: string; displayName: string }>) => void;
  onPushQuiz: (quiz: TutorQuiz) => void;
  onClose: () => void;
}> = ({ quizzes, raisedQueue, presence, isArabic, onStartTurnQuiz, onPushQuiz, onClose }) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 480 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.pushQuiz}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {quizzes.length === 0 ? (
          <p className="small muted">{copy.noQuizzes}</p>
        ) : (
          <div className="stack-xs">
            {quizzes.map((q) => (
              <div
                key={q.id}
                className="tutor-picker-row"
              >
                <div className="tutor-picker-row-info">
                  <strong className="small" dir="auto">{q.title}</strong>
                  <span className="xs muted">
                    {q.language !== 'AR' ? <><bdi dir="ltr">{q.cefrLevel}</bdi> · </> : `${copy.langModes.AR} · `}
                    <bdi dir="ltr" className="mono tabular-nums">{q.questions.length}</bdi> {isArabic ? 'سؤال' : 'items'}
                  </span>
                </div>
                <div className="tutor-picker-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 38, padding: '4px 12px', fontSize: 12 }}
                    onClick={() => {
                      const studentsQueue =
                        raisedQueue.length > 0
                          ? raisedQueue.map((u) => ({ uid: u.uid, displayName: u.displayName }))
                          : presence
                              .filter((p) => !isChamberManagerRole(p.role))
                              .map((u) => ({ uid: u.uid, displayName: u.displayName }));
                      onStartTurnQuiz(q, studentsQueue);
                    }}
                  >
                    <Play size={13} />
                    <span>{copy.startTurnQuiz}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 38, padding: '4px 10px', fontSize: 12 }}
                    aria-label={copy.pushQuiz}
                    title={copy.pushQuiz}
                    onClick={() => onPushQuiz(q)}
                  >
                    <Send size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export const RoleplayPickerModal: React.FC<{
  roleplays: TutorRoleplay[];
  isArabic: boolean;
  onLaunch: (rp: Pick<TutorRoleplay, 'id' | 'title' | 'goal' | 'language' | 'roles' | 'lines' | 'plotTwists' | 'assignedStudents'>) => void;
  onClose: () => void;
}> = ({ roleplays, isArabic, onLaunch, onClose }) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 500 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.startLiveRoleplay}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="stack-xs">
          {[...roleplays, ...BUILT_IN_ROLEPLAY_TEMPLATES].map((rp) => (
            <button
              key={rp.id}
              type="button"
              className="btn btn-outline"
              style={{ justifyContent: 'space-between', textAlign: 'start', minHeight: 52 }}
              onClick={() => onLaunch(rp)}
            >
              <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                <strong className="small" dir="auto">{rp.title}</strong>
                <span className="xs muted">
                  {copy.langModes[rp.language]} · <bdi dir="ltr" className="mono tabular-nums">{rp.roles.length}</bdi>{' '}
                  {isArabic ? 'أدوار' : 'roles'}
                </span>
              </div>
              <Play size={15} />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const QuickPollModal: React.FC<{
  pollQuestion: string;
  pollOptions: string[];
  isArabic: boolean;
  onQuestionChange: (v: string) => void;
  onOptionsChange: React.Dispatch<React.SetStateAction<string[]>>;
  onLaunch: (questionRaw?: string, optionsRaw?: string[], maxSelections?: number) => void;
  onClose: () => void;
}> = ({
  pollQuestion,
  pollOptions,
  isArabic,
  onQuestionChange,
  onOptionsChange,
  onLaunch,
  onClose,
}) => {
  const copy = getTutorCopy(isArabic);
  const [maxSelections, setMaxSelections] = useState(1);
  const validOptionCount = Math.max(2, pollOptions.filter((o) => o.trim()).length || pollOptions.length);
  const effectiveMax = Math.min(maxSelections, Math.max(1, validOptionCount));
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 460 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.quickPoll}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, fontSize: 12 }}
            onClick={() =>
              onLaunch(
                isArabic ? 'هل فهمت الفكرة؟' : 'Did everyone understand?',
                isArabic ? ['نعم واضح', 'أحتاج مثالاً إضافياً'] : ['Got it!', 'Need another example'],
              )
            }
          >
            {isArabic ? 'هل فهمت؟' : 'Understood?'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, fontSize: 12 }}
            onClick={() =>
              onLaunch(
                isArabic ? 'جاهز للانتقال؟' : 'Ready to move on?',
                isArabic ? ['جاهز', 'دقيقة إضافية'] : ['Ready', 'Need a minute'],
              )
            }
          >
            {isArabic ? 'جاهز؟' : 'Ready?'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, fontSize: 12 }}
            onClick={() =>
              onLaunch(isArabic ? 'اختر الإجابة الصحيحة' : 'Pick the answer', ['A', 'B', 'C', 'D'])
            }
          >
            <bdi dir="ltr">A / B / C / D</bdi>
          </button>
        </div>
        <input
          dir="auto"
          className="field"
          maxLength={140}
          value={pollQuestion}
          onChange={(e) => onQuestionChange(e.target.value)}
          placeholder={copy.pollQuestionPlaceholder}
        />
        <div className="stack-xs">
          {pollOptions.map((opt, idx) => (
            <div key={idx} className="row" style={{ gap: 6 }}>
              <input
                dir="auto"
                className="field"
                maxLength={60}
                value={opt}
                onChange={(e) =>
                  onOptionsChange((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                }
                placeholder={copy.pollOptionPlaceholder(idx + 1)}
                style={{ flex: 1, minWidth: 0 }}
              />
              {pollOptions.length > 2 ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={copy.delete}
                  onClick={() => onOptionsChange((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
          ))}
          {pollOptions.length < MAX_POLL_OPTIONS ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ alignSelf: 'flex-start', minHeight: 36, fontSize: 12 }}
              onClick={() => onOptionsChange((prev) => [...prev, ''])}
            >
              <Plus size={14} />
              <span>{copy.addOption}</span>
            </button>
          ) : null}
        </div>
        <div className="stack-xs" style={{ gap: 6 }}>
          <span className="xs muted strong">
            {isArabic ? 'عدد الاختيارات المسموحة للطالب:' : 'Max choices per student:'}
          </span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label={isArabic ? 'الحد الأقصى للاختيارات' : 'Maximum choices'}>
            {Array.from({ length: Math.min(MAX_POLL_OPTIONS, Math.max(2, pollOptions.length)) }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                className={`chip ${effectiveMax === n ? 'selected' : ''}`}
                style={{ minHeight: 38, padding: '4px 12px' }}
                data-testid={`poll-max-choice-${n}`}
                onClick={() => setMaxSelections(n)}
              >
                {n === 1
                  ? isArabic ? 'اختيار واحد' : '1 choice'
                  : isArabic ? `حتى ${n}` : `Up to ${n}`}
              </button>
            ))}
          </div>
        </div>
        <div className="tutor-modal-footer">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            {copy.cancel}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onLaunch(undefined, undefined, effectiveMax)}>
            <BarChart3 size={15} />
            <span>{copy.launchPoll}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const ClassTimerModal: React.FC<{
  labelDraft: string;
  isArabic: boolean;
  onLabelChange: (v: string) => void;
  onStart: (durationSec: number, label: string) => void;
  onClose: () => void;
}> = ({ labelDraft, isArabic, onLabelChange, onStart, onClose }) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 420 }}>
        <div className="row-between">
          <h3 className="card-title" style={{ margin: 0 }}>{copy.classTimer}</h3>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <input
          dir="auto"
          className="field"
          maxLength={48}
          value={labelDraft}
          onChange={(e) => onLabelChange(e.target.value)}
          placeholder={copy.timerLabelPlaceholder}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {[30, 60, 120, 180, 300, 600].map((sec) => (
            <button
              key={sec}
              type="button"
              className="btn btn-outline"
              onClick={() => onStart(sec, labelDraft)}
            >
              <Timer size={14} />
              <bdi dir="ltr" className="mono">{sec < 60 ? `${sec}s` : `${sec / 60}m`}</bdi>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const GamePickerModal: React.FC<{
  chamberId: string;
  languageMode: TutorLanguageMode;
  lessons: TutorLesson[];
  games: TutorGamePack[];
  isArabic: boolean;
  onLaunch: (game: TutorGamePack, startNow: boolean) => void;
  onClose: () => void;
}> = ({ chamberId, languageMode, lessons, games, isArabic, onLaunch, onClose }) => {
  const copy = getTutorCopy(isArabic);
  const autoPairsCount = buildVocabPairsFromLessons(lessons, undefined, 12).length;

  const handleQuickLaunch = (kind: TutorGameKind) => {
    const pack = buildAutoLessonGamePack({
      chamberId,
      gameKind: kind,
      language: languageMode,
      lessons,
      title: copy.gameKinds[kind].title,
    });
    if (pack) onLaunch(pack, false);
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'} data-testid="live-game-picker-modal">
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 520 }}>
        <div className="row-between">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <Gamepad2 size={18} style={{ color: 'var(--primary)' }} />
            <h3 className="card-title" style={{ margin: 0 }}>{copy.liveGame}</h3>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="stack-xs">
          <strong className="xs muted">{copy.playFromLessons}</strong>
          <div className="grid-2" style={{ gap: 8 }}>
            {TUTOR_GAME_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="btn btn-outline"
                disabled={autoPairsCount < 2}
                style={{ justifyContent: 'space-between', textAlign: 'start', minHeight: 48 }}
                onClick={() => handleQuickLaunch(kind)}
              >
                <span className="xs strong">{copy.gameKinds[kind].title}</span>
                <Play size={14} />
              </button>
            ))}
          </div>
          {autoPairsCount < 2 ? (
            <span className="xs muted">{copy.needLessonVocab}</span>
          ) : null}
        </div>

        <div className="stack-xs">
          <strong className="xs muted">{copy.savedGamesHeading} ({games.length})</strong>
          {games.length === 0 ? (
            <p className="xs muted" style={{ margin: 0 }}>{copy.noGamesYet}</p>
          ) : (
            games.map((gm) => (
              <div
                key={gm.id}
                className="tutor-picker-row"
              >
                <div className="tutor-picker-row-info">
                  <strong className="small" dir="auto">{gm.title}</strong>
                  <span className="xs muted">
                    {copy.gameKinds[gm.gameKind].title} · {copy.pairsCount(gm.pairs.length)} ·{' '}
                    <bdi dir="ltr" className="mono tabular-nums">{gm.timeLimitSec}s</bdi>
                  </span>
                </div>
                <div className="tutor-picker-row-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 40, padding: '4px 10px', fontSize: 12 }}
                    onClick={() => onLaunch(gm, false)}
                  >
                    {isArabic ? 'صالة' : 'Lobby'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 40, padding: '4px 12px', fontSize: 12 }}
                    onClick={() => onLaunch(gm, true)}
                  >
                    <Play size={13} />
                    <span>{isArabic ? 'ابدأ فوراً' : 'Start'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

