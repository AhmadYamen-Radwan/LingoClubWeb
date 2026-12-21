import React from 'react';
import type { DifficultyLevel, QuizPack } from '../../types';
import { DIFFICULTY_CONFIG, DIFFICULTY_LEVELS } from '../../utils/constants';
import { formatRoomErrorMessage } from '../../utils/roomAccess';
import { SyriaLiberationFlag } from '../SyriaLiberationFlag';
import { QuizJoinPanel } from './QuizJoinPanel';
import { QuizPackCard } from './QuizPackCard';
import type { UiStrings } from '../../utils/i18n';
import type { QuizRoom } from '../../types';

export type QuizLibraryTab = 'EN' | 'AR' | 'CUSTOM';
export type QuizTypeFilter = 'ALL' | 'STORYLINE' | 'SLIDES' | 'TYPE' | 'POLL' | 'ILLUSTRATED';

export interface QuizHubControlsProps {
  isArabic: boolean;
  uiStrings: UiStrings;
  tab: QuizLibraryTab;
  searchQuery: string;
  typeFilter: QuizTypeFilter;
  difficulty: DifficultyLevel;
  englishCount: number;
  arabicCount: number;
  customQuizzes: QuizPack[];
  rawPacks: QuizPack[];
  activePacks: QuizPack[];
  joinPin: string;
  joinNick: string;
  joinColor: string;
  joining: boolean;
  cloudQuizRooms: QuizRoom[];
  permissionError: { roomCode: string; message: string } | null;
  cloudPromptAction: { kind: 'HOST' | 'JOIN' | 'BRIDGE'; pack?: QuizPack } | null;
  signingInCloud: boolean;
  csvInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenStudio: (pack: QuizPack | null) => void;
  onSetTab: (tab: QuizLibraryTab) => void;
  onSetSearchQuery: (q: string) => void;
  onSetTypeFilter: (f: QuizTypeFilter) => void;
  onSetDifficulty: (d: DifficultyLevel) => void;
  onSetJoinPin: (val: string) => void;
  onSetJoinNick: (val: string) => void;
  onSetJoinColor: (val: string) => void;
  onSetJoining: (val: boolean) => void;
  onSetPermissionError: (err: { roomCode: string; message: string } | null) => void;
  onSetCloudPromptAction: (action: { kind: 'HOST' | 'JOIN' | 'BRIDGE'; pack?: QuizPack } | null) => void;
  onSetSigningInCloud: (busy: boolean) => void;
  onHandleJoinForm: (e: React.FormEvent) => void;
  onOpenRequestAccess: () => void;
  onJoinOpenRoom: (args: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    preferredMode?: 'LOCAL' | 'CLOUD';
  }) => Promise<unknown>;
  onSignInWithGoogle: (stayOnPage: boolean) => Promise<unknown>;
  onHostQuiz: (pack: QuizPack, mode: 'LOCAL' | 'CLOUD') => Promise<unknown>;
  onHandleCsvUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onStartSolo: (pack: QuizPack) => void;
  onConvertToFlashcards: (pack: QuizPack) => void;
  onExportCsv: (pack: QuizPack) => void;
  onDeleteCustomQuiz: (id: string) => void;
  onPlayClick: () => void;
  onPlaySuccess: () => void;
  onToast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

const DIFFICULTY_AR: Record<DifficultyLevel, string> = {
  EASY: 'سهل',
  MEDIUM: 'متوسط',
  HARD: 'صعب',
};

export const QuizHubControls: React.FC<QuizHubControlsProps> = ({
  isArabic,
  uiStrings,
  tab,
  searchQuery,
  typeFilter,
  difficulty,
  englishCount,
  arabicCount,
  customQuizzes,
  rawPacks,
  activePacks,
  joinPin,
  joinNick,
  joinColor,
  joining,
  cloudQuizRooms,
  permissionError,
  cloudPromptAction,
  signingInCloud,
  csvInputRef,
  onOpenStudio,
  onSetTab,
  onSetSearchQuery,
  onSetTypeFilter,
  onSetDifficulty,
  onSetJoinPin,
  onSetJoinNick,
  onSetJoinColor,
  onSetJoining,
  onSetPermissionError,
  onSetCloudPromptAction,
  onSetSigningInCloud,
  onHandleJoinForm,
  onOpenRequestAccess,
  onJoinOpenRoom,
  onSignInWithGoogle,
  onHostQuiz,
  onHandleCsvUpload,
  onStartSolo,
  onConvertToFlashcards,
  onExportCsv,
  onDeleteCustomQuiz,
  onPlayClick,
  onPlaySuccess,
  onToast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <>
      <div className="quiz-quick-studio-bar card row-between row-wrap" data-testid="quiz-quick-studio-bar" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            data-testid="quiz-quick-new-btn"
            onClick={() => {
              onPlayClick();
              onOpenStudio(null);
            }}
          >
            {tr('✨ + New Quiz', '✨ إنشاء اختبار جديد')}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            data-testid="quiz-quick-custom-tab-btn"
            onClick={() => {
              onPlayClick();
              onSetTab('CUSTOM');
              document.getElementById('quiz-library-search')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          >
            {isArabic ? `📚 اختباراتي المحفوظة (${customQuizzes.length})` : `📚 My Quizzes (${customQuizzes.length})`}
          </button>
          {customQuizzes.length > 0 ? (
            <button
              type="button"
              className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="quiz-quick-edit-latest-btn"
              onClick={() => {
                onPlayClick();
                onOpenStudio(customQuizzes[0]);
              }}
            >
              {isArabic
                ? '✏️ تعديل آخر اختبار'
                : `✏️ Edit “${customQuizzes[0].title.slice(0, 22)}${customQuizzes[0].title.length > 22 ? '…' : ''}”`}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          data-testid="quiz-quick-import-csv-btn"
          onClick={() => csvInputRef.current?.click()}
        >
          {uiStrings.views.quizImportCsvBtn}
        </button>
      </div>

      {cloudPromptAction ? (
        <div className="cloud-bridge-banner" data-testid="quiz-hub-cloud-signin-banner" dir={isArabic ? 'rtl' : 'ltr'}>
          <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr(
              '☁️ Sign in with Google to host or connect Cloud Cross-Device Quiz Rooms.',
              '☁️ سجّل الدخول بحساب Google لاستضافة الغرف السحابية أو الاتصال بها.'
            )}
          </span>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={signingInCloud}
              onClick={async () => {
                onSetSigningInCloud(true);
                try {
                  await onSignInWithGoogle(true);
                  if (cloudPromptAction.kind === 'HOST' && cloudPromptAction.pack) {
                    await onHostQuiz(cloudPromptAction.pack, 'CLOUD');
                  } else if (cloudPromptAction.kind === 'JOIN' && joinPin.trim().length === 6) {
                    await onJoinOpenRoom({
                      roomCode: joinPin,
                      nickname: joinNick,
                      avatarColor: joinColor,
                      preferredMode: 'CLOUD',
                    });
                  }
                  onSetCloudPromptAction(null);
                } catch (err) {
                  onToast(formatRoomErrorMessage(err, tr('Google Sign-In did not complete.', 'لم يكتمل تسجيل الدخول بحساب Google.')), 'error');
                } finally {
                  onSetSigningInCloud(false);
                }
              }}
            >
              {signingInCloud ? tr('Signing in...', 'جارٍ تسجيل الدخول...') : tr('Sign in with Google & Continue', 'سجّل الدخول بحساب Google')}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetCloudPromptAction(null)}
            >
              {tr('Dismiss', 'إغلاق')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid-2">
        <QuizJoinPanel
          joinPin={joinPin}
          setJoinPin={onSetJoinPin}
          joinNick={joinNick}
          setJoinNick={onSetJoinNick}
          joinColor={joinColor}
          setJoinColor={onSetJoinColor}
          joining={joining}
          setJoining={onSetJoining}
          isArabic={isArabic}
          uiStrings={uiStrings}
          cloudQuizRooms={cloudQuizRooms}
          permissionError={permissionError}
          setPermissionError={onSetPermissionError}
          onSubmit={onHandleJoinForm}
          onOpenRequestAccess={onOpenRequestAccess}
          onJoinOpenRoom={async (params) => {
            await onJoinOpenRoom(params);
          }}
          onClearCloudPrompt={() => onSetCloudPromptAction(null)}
          onPlaySuccess={onPlaySuccess}
          onToast={(msg, kind) => onToast(msg, kind)}
        />

        <div className="card stack-sm" dir={isArabic ? 'rtl' : 'ltr'}>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('Difficulty, Studio & Kahoot CSV', 'مستوى الصعوبة والاستوديو وCSV')}
          </h2>
          <div className="row-wrap">
            {DIFFICULTY_LEVELS.map((d) => (
              <button
                key={d}
                type="button"
                className={`chip ${difficulty === d ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  onPlayClick();
                  onSetDifficulty(d);
                }}
              >
                {isArabic
                  ? `${DIFFICULTY_AR[d]} (${DIFFICULTY_CONFIG[d].timeLimitSec}ث)`
                  : `${DIFFICULTY_CONFIG[d].label} (${DIFFICULTY_CONFIG[d].timeLimitSec}s)`}
              </button>
            ))}
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="open-quiz-builder-btn"
              onClick={() => {
                onPlayClick();
                onOpenStudio(null);
              }}
            >
              {uiStrings.views.quizCreateSlidesBtn}
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={onHandleCsvUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => csvInputRef.current?.click()}
            >
              {uiStrings.views.quizImportCsvBtn}
            </button>
          </div>
        </div>
      </div>

      <div className="row-wrap" role="tablist" aria-label={tr('Quiz library category', 'تصنيف مكتبة الاختبارات')} dir={isArabic ? 'rtl' : 'ltr'}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'EN'}
          className={`chip ${tab === 'EN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onSetTab('EN')}
        >
          {tr(`🇬🇧 English Quizzes (${englishCount})`, `🇬🇧 اختبارات إنجليزية (${englishCount})`)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'AR'}
          className={`chip ${tab === 'AR' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onSetTab('AR')}
        >
          <SyriaLiberationFlag size="xs" />{' '}
          {tr(`Arabic Mysteries & Facts (${arabicCount})`, `ألغاز وحقائق عربية (${arabicCount})`)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'CUSTOM'}
          className={`chip ${tab === 'CUSTOM' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onSetTab('CUSTOM')}
        >
          {tr(`✨ My Saved & CSV (${customQuizzes.length})`, `✨ اختباراتي وCSV (${customQuizzes.length})`)}
        </button>
      </div>

      <div className="row-between row-wrap" style={{ gap: 10 }} dir={isArabic ? 'rtl' : 'ltr'}>
        <input
          id="quiz-library-search"
          type="search"
          dir="auto"
          className="field"
          style={{ flex: '1 1 240px', maxWidth: 360 }}
          value={searchQuery}
          onChange={(e) => onSetSearchQuery(e.target.value)}
          placeholder={tr('Search quizzes, topics, slides...', 'ابحث في الاختبارات والمواضيع والشرائح...')}
          aria-label={tr('Search quiz library', 'البحث في مكتبة الاختبارات')}
        />
        <div className="row-wrap" style={{ gap: 6 }}>
          {([
            { id: 'ALL', en: 'All Decks', ar: 'الكل' },
            { id: 'STORYLINE', en: '📖 Storylines', ar: '📖 قصص تفاعلية' },
            { id: 'SLIDES', en: '🖼️ Slides', ar: '🖼️ شرائح' },
            { id: 'TYPE', en: '⌨️ Type-Answer', ar: '⌨️ كتابة' },
            { id: 'POLL', en: '📊 Polls', ar: '📊 تصويت' },
            { id: 'ILLUSTRATED', en: '📷 Illustrated', ar: '📷 مصوّرة' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              data-testid={`quiz-filter-${f.id.toLowerCase()}`}
              className={`chip ${typeFilter === f.id ? 'chip-active' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetTypeFilter(f.id)}
            >
              {isArabic ? f.ar : f.en}
            </button>
          ))}
        </div>
      </div>

      {rawPacks.length === 0 ? (
        <div className="card" dir={isArabic ? 'rtl' : 'ltr'}>
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr(
              'No custom quizzes saved yet. Click “Create Quiz & Slides”, generate one below, or import a CSV!',
              'لا توجد اختبارات مخصصة محفوظة بعد. اضغط «إنشاء اختبار وشرائح» أو ولّد اختباراً بالأسفل أو استورد ملف CSV!'
            )}
          </p>
        </div>
      ) : activePacks.length === 0 ? (
        <div className="card row-between row-wrap" dir={isArabic ? 'rtl' : 'ltr'}>
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('No quizzes match your current search or filter.', 'لا توجد اختبارات تطابق البحث أو الفلتر الحالي.')}
          </p>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onSetSearchQuery('');
              onSetTypeFilter('ALL');
            }}
          >
            {tr('Reset Filters', 'إعادة الضبط')}
          </button>
        </div>
      ) : (
        <div className="grid-2">
          {activePacks.map((pack) => (
            <QuizPackCard
              key={pack.id}
              pack={pack}
              isCustomTab={tab === 'CUSTOM'}
              isArabic={isArabic}
              onStartSolo={onStartSolo}
              onHostLocal={(p) => void onHostQuiz(p, 'LOCAL')}
              onHostCloud={(p) => void onHostQuiz(p, 'CLOUD')}
              onEdit={(p) => {
                onPlayClick();
                onOpenStudio(p);
              }}
              onConvertToFlashcards={onConvertToFlashcards}
              onExportCsv={onExportCsv}
              onDelete={tab === 'CUSTOM' ? onDeleteCustomQuiz : undefined}
            />
          ))}
        </div>
      )}
    </>
  );
};
