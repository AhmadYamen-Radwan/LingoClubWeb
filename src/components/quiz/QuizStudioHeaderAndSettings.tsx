import React from 'react';
import { CEFR_LEVELS } from '../../utils/constants';
import { stripRichTextFormatting } from '../../utils/richText';
import { SyriaLiberationFlag } from '../SyriaLiberationFlag';

export interface StudioDraftSummary {
  title: string;
  itemCount: number;
}

interface QuizStudioHeaderAndSettingsProps {
  isArabic: boolean;
  isEditingExistingCustom: boolean;
  saving: boolean;
  canPlaySolo: boolean;
  canHostLive: boolean;
  title: string;
  topic: string;
  cefrLevel: string;
  language: 'EN' | 'AR';
  isStoryline: boolean;
  settingsExpanded: boolean;
  metadataSummaryParts: Array<string | null | undefined>;
  draftTimeLabel: string | null;
  pendingDraft: StudioDraftSummary | null;
  onDiscardDraft: () => void;
  onRestoreDraft: () => void;
  onClose: () => void;
  onLoadStarterTemplate: () => void;
  onLoadCrimeStorylineTemplate: () => void;
  onSave: (mode: 'SAVE' | 'SAVE_COPY' | 'SOLO' | 'HOST') => void;
  onToggleSettingsExpanded: () => void;
  onTitleChange: (val: string) => void;
  onTopicChange: (val: string) => void;
  onCefrLevelChange: (val: string) => void;
  onLanguageChange: (val: 'EN' | 'AR') => void;
  onToggleStoryline: () => void;
}

export const QuizStudioHeaderAndSettings: React.FC<QuizStudioHeaderAndSettingsProps> = ({
  isArabic,
  isEditingExistingCustom,
  saving,
  canPlaySolo,
  canHostLive,
  title,
  topic,
  cefrLevel,
  language,
  isStoryline,
  settingsExpanded,
  metadataSummaryParts,
  draftTimeLabel,
  pendingDraft,
  onDiscardDraft,
  onRestoreDraft,
  onClose,
  onLoadStarterTemplate,
  onLoadCrimeStorylineTemplate,
  onSave,
  onToggleSettingsExpanded,
  onTitleChange,
  onTopicChange,
  onCefrLevelChange,
  onLanguageChange,
  onToggleStoryline,
}) => {
  return (
    <>
      {pendingDraft ? (
        <div
          className="card studio-draft-banner row-between row-wrap stage-enter"
          data-testid="studio-draft-banner"
          style={{ gap: 10 }}
        >
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">
              {isArabic ? 'مسودة غير محفوظة' : 'Unsaved draft found'}
            </strong>
            <span className="xs muted">
              {isArabic
                ? `${pendingDraft.title || 'بدون عنوان'} · ${pendingDraft.itemCount} عناصر`
                : `${pendingDraft.title || 'Untitled'} · ${pendingDraft.itemCount} items`}
            </span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="studio-discard-draft-btn"
              onClick={onDiscardDraft}
            >
              {isArabic ? 'تجاهل' : 'Discard'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="studio-restore-draft-btn"
              onClick={onRestoreDraft}
            >
              {isArabic ? 'استعادة' : 'Restore Draft'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Full-Page Sticky Studio Command Bar */}
      <header className="card quiz-studio-topbar stage-enter">
        <div className="row-between row-wrap" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 12, minWidth: 0, flex: '1 1 300px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onClose}
              data-testid="studio-back-btn"
              aria-label={isArabic ? 'العودة للمكتبة' : 'Back to Quiz Library'}
            >
              {isArabic ? '→ المكتبة' : '← Library'}
            </button>
            <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
              <h1 className="section-title" style={{ margin: 0 }}>
                {isEditingExistingCustom
                  ? isArabic
                    ? 'تعديل المجموعة'
                    : 'Edit Quiz Deck'
                  : isArabic
                  ? 'استوديو الاختبارات'
                  : 'Quiz & Slide Studio'}
              </h1>
              <div className="quiz-studio-meta-line xs muted tabular-nums">
                {metadataSummaryParts.filter((p): p is string => Boolean(p)).map((part, i) => (
                  <React.Fragment key={part}>
                    {i > 0 ? <span aria-hidden="true">·</span> : null}
                    <span>{part}</span>
                  </React.Fragment>
                ))}
                {draftTimeLabel ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="studio-draft-status" data-testid="studio-draft-status">
                      {isArabic ? `حُفظت المسودة ${draftTimeLabel}` : `Draft saved ${draftTimeLabel}`}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onLoadStarterTemplate}
            >
              {isArabic ? 'قالب متنوّع' : 'Mixed Template'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="builder-crime-storyline-template-btn"
              onClick={onLoadCrimeStorylineTemplate}
            >
              {isArabic ? 'قصة تحقيق' : 'Crime Storyline'}
            </button>
            {isEditingExistingCustom ? (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={saving}
                data-testid="builder-save-copy-btn"
                onClick={() => onSave('SAVE_COPY')}
              >
                {isArabic ? 'نسخة جديدة' : 'Save Copy'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={saving}
              data-testid="builder-save-btn"
              onClick={() => onSave('SAVE')}
            >
              {saving
                ? isArabic
                  ? 'جارٍ الحفظ…'
                  : 'Saving…'
                : isEditingExistingCustom
                ? isArabic
                  ? 'حفظ التعديلات'
                  : 'Save Changes'
                : isArabic
                ? 'حفظ'
                : 'Save Deck'}
            </button>
            {canPlaySolo ? (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="studio-save-play-solo-btn"
                disabled={saving}
                onClick={() => onSave('SOLO')}
              >
                {isArabic ? 'حفظ وفردي' : 'Save & Solo'}
              </button>
            ) : null}
            {canHostLive ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => onSave('HOST')}
              >
                {isArabic ? 'حفظ واستضافة' : 'Save & Host'}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Deck Settings & Storyline Bar */}
      <section className="card stack-sm quiz-studio-settings" aria-label={isArabic ? 'إعدادات المجموعة' : 'Deck details'}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 10 }}>
            <strong className="small">{isArabic ? 'إعدادات المجموعة' : 'Deck Settings'}</strong>
            <span className="xs muted">
              {stripRichTextFormatting(title) || (isArabic ? 'بدون عنوان' : 'Untitled Deck')}
              {language !== 'AR' ? ` · ${cefrLevel}` : ''} · {language}
              {isStoryline ? (isArabic ? ' · تسلسل القصة' : ' · Storyline') : ''}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={settingsExpanded}
            onClick={onToggleSettingsExpanded}
          >
            {settingsExpanded
              ? isArabic
                ? 'إخفاء ▲'
                : 'Hide ▲'
              : isArabic
              ? 'تعديل ▼'
              : 'Edit ▼'}
          </button>
        </div>

        {settingsExpanded ? (
          <div className="stack-sm stage-enter">
            <div className="quiz-studio-meta-grid">
              <div className="stack-xs">
                <label htmlFor="builder-title" className="field-label">
                  {isArabic ? 'عنوان المجموعة' : 'Deck Title'}
                </label>
                <input
                  id="builder-title"
                  type="text"
                  dir="auto"
                  className="field"
                  value={title}
                  onChange={(e) => onTitleChange(e.target.value)}
                  placeholder={isArabic ? 'مثال: استكشاف الفضاء' : 'e.g., Space Exploration'}
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="builder-topic" className="field-label">
                  {isArabic ? 'الموضوع' : 'Topic'}
                </label>
                <input
                  id="builder-topic"
                  type="text"
                  dir="auto"
                  className="field"
                  value={topic}
                  onChange={(e) => onTopicChange(e.target.value)}
                  placeholder={isArabic ? 'مثال: مفردات، سفر...' : 'e.g., Vocabulary, Travel...'}
                />
              </div>
              {language !== 'AR' ? (
                <div className="stack-xs">
                  <label htmlFor="builder-cefr" className="field-label">
                    {isArabic ? 'المستوى' : 'Level'}
                  </label>
                  <select
                    id="builder-cefr"
                    className="field"
                    value={cefrLevel}
                    onChange={(e) => onCefrLevelChange(e.target.value)}
                  >
                    {CEFR_LEVELS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="stack-xs">
                <span className="field-label">{isArabic ? 'اللغة' : 'Language'}</span>
                <div className="quiz-studio-segmented" role="group" aria-label={isArabic ? 'لغة المجموعة' : 'Deck language'}>
                  <button
                    type="button"
                    aria-pressed={language === 'EN'}
                    className={`quiz-studio-seg-btn ${language === 'EN' ? 'is-active' : ''}`}
                    onClick={() => onLanguageChange('EN')}
                  >
                    {isArabic ? 'الإنجليزية' : 'English'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === 'AR'}
                    className={`quiz-studio-seg-btn ${language === 'AR' ? 'is-active' : ''}`}
                    onClick={() => onLanguageChange('AR')}
                  >
                    <SyriaLiberationFlag size="xs" /> {isArabic ? 'العربية' : 'Arabic'}
                  </button>
                </div>
              </div>
            </div>

            <div className="quiz-studio-storyline-row">
              <div className="stack-xs" style={{ flex: '1 1 260px', gap: 2 }}>
                <span className="small" style={{ fontWeight: 700 }}>
                  {isArabic ? 'وضع القصة والتسلسل' : 'Storyline Chapter Order'}
                </span>
                <span className="xs muted">
                  {isArabic
                    ? 'يحافظ على ترتيب الشرائح ويُفعّل تأكيد القراءة.'
                    : 'Keeps chapters in order and enables “Ready” slide checks.'}
                </span>
              </div>
              <button
                type="button"
                aria-pressed={isStoryline}
                data-testid="builder-storyline-toggle"
                className={`btn btn-sm ${isStoryline ? 'btn-primary' : 'btn-outline'}`}
                onClick={onToggleStoryline}
              >
                {isStoryline
                  ? isArabic
                    ? '✓ القصة مفعّلة'
                    : '✓ Storyline On'
                  : isArabic
                  ? 'تفعيل القصة'
                  : 'Enable Storyline'}
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
};
