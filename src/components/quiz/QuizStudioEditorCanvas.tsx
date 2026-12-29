import React from 'react';
import { QuizQuestion, QuizQuestionType, SlideAccent, SlideLayout } from '../../types';
import { hasArabicChars } from '../../utils/gameLogic';
import { RichTextField } from '../RichTextField';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

const PRESET_ARTWORK: Array<{ label: string; labelAr: string; url: string }> = [
  { label: 'Quiz Stage', labelAr: 'منصة المسابقة', url: '/assets/img_quiz_arena.jpg' },
  { label: 'Blackwood Palace', labelAr: 'قصر بلاكوود', url: '/assets/blackwood_palace.jpg' },
  { label: 'Roleplay', labelAr: 'تمثيل الأدوار', url: '/assets/img_roleplay_stage.jpg' },
  { label: 'Party Cards', labelAr: 'بطاقات اللعب', url: '/assets/img_party_cards.jpg' },
  { label: 'Studio', labelAr: 'الاستوديو', url: '/assets/img_hero_studio.jpg' },
  { label: 'Mascot', labelAr: 'شعار النادي', url: '/assets/img_3d_lingo_mascot.jpg' },
];

const QUICK_TIMERS = [10, 15, 20, 30, 45, 60];

interface TypeMetaEntry {
  label: string;
  labelAr: string;
  shortLabel: string;
  shortLabelAr: string;
  icon: string;
  badgeClass: string;
}

interface QuizStudioEditorCanvasProps {
  isArabic: boolean;
  mobilePane: 'EDIT' | 'PREVIEW';
  language: 'EN' | 'AR';
  safeIdx: number;
  totalItems: number;
  activeItem: QuizQuestion;
  activeType: QuizQuestionType;
  typeMeta: Record<QuizQuestionType, TypeMetaEntry>;
  hasInvalidMediaInput: boolean;
  onSwitchItemType: (nextType: QuizQuestionType) => void;
  onUpdateActive: (patch: Partial<QuizQuestion>) => void;
}

export const QuizStudioEditorCanvas: React.FC<QuizStudioEditorCanvasProps> = ({
  isArabic,
  mobilePane,
  language,
  safeIdx,
  totalItems,
  activeItem,
  activeType,
  typeMeta,
  hasInvalidMediaInput,
  onSwitchItemType,
  onUpdateActive,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-md quiz-studio-editor-pane stage-enter ${mobilePane === 'PREVIEW' ? 'is-hidden-mobile' : ''}`}
      data-testid="studio-editor-pane"
    >
      <div className="stack-sm">
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <span className="xs muted tabular-nums" style={{ fontWeight: 700 }}>
              {tr(`Item ${safeIdx + 1} of ${totalItems}`, `العنصر ${safeIdx + 1} من ${totalItems}`)}
            </span>
            <h2 className="card-title" style={{ margin: 0 }}>
              {typeMeta[activeType].icon} {isArabic ? typeMeta[activeType].labelAr : typeMeta[activeType].label}
            </h2>
          </div>
          <div className="quiz-studio-segmented" role="group" aria-label={tr('Item format type', 'نوع البطاقة')}>
            {(['SLIDE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL'] as QuizQuestionType[]).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={activeType === t}
                className={`quiz-studio-seg-btn ${activeType === t ? 'is-active' : ''}`}
                onClick={() => onSwitchItemType(t)}
              >
                {isArabic ? typeMeta[t].shortLabelAr : typeMeta[t].shortLabel}
              </button>
            ))}
          </div>
        </div>
      </div>

      <hr className="quiz-studio-divider" />

      {/* Primary Prompt / Slide Headline with Full Rich Text Toolbar */}
      <RichTextField
        id="builder-item-prompt"
        testId="builder-item-prompt"
        label={
          activeType === 'SLIDE'
            ? tr('Slide Headline', 'عنوان الشريحة')
            : tr('Question Prompt', 'نص السؤال')
        }
        value={activeItem.prompt}
        onChange={(nextVal) => onUpdateActive({ prompt: nextVal })}
        multiline
        rows={2}
        toolbarMode="always"
        className={hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}
        placeholder={
          activeType === 'SLIDE'
            ? tr('Write your formatted slide headline...', 'اكتب عنوان الشريحة...')
            : tr('Write your question or insert ____ blanks...', 'اكتب السؤال أو أضف فراغ ____ ...')
        }
      />

      {/* Slide-Specific Authoring Fields */}
      {activeType === 'SLIDE' ? (
        <div className="stack-md">
          <div className="quiz-slide-meta-grid">
            <div className="stack-xs">
              <label htmlFor="builder-slide-emoji" className="field-label">
                {tr('Slide Icon', 'أيقونة الشريحة')}
              </label>
              <input
                id="builder-slide-emoji"
                type="text"
                className="field"
                value={activeItem.slideEmoji || '📖'}
                onChange={(e) => onUpdateActive({ slideEmoji: e.target.value })}
              />
            </div>
            <div className="stack-xs">
              <label htmlFor="builder-slide-layout" className="field-label">
                {tr('Layout Style', 'نمط العرض')}
              </label>
              <select
                id="builder-slide-layout"
                className="field"
                value={activeItem.slideLayout || 'KEY_TAKEAWAY'}
                onChange={(e) => onUpdateActive({ slideLayout: e.target.value as SlideLayout })}
              >
                <option value="KEY_TAKEAWAY">{tr('Key Takeaway', 'فكرة رئيسية')}</option>
                <option value="VOCAB_CARD">{tr('Vocab Spotlight', 'بطاقة مفردة')}</option>
                <option value="SPOTLIGHT">{tr('Story / Case Brief', 'قصة / مشهد')}</option>
                <option value="QUOTE">{tr('Quote Card', 'اقتباس')}</option>
              </select>
            </div>
            <div className="stack-xs">
              <label htmlFor="builder-slide-accent" className="field-label">
                {tr('Accent Theme', 'لون الشريحة')}
              </label>
              <select
                id="builder-slide-accent"
                className="field"
                value={activeItem.slideAccent || 'INDIGO'}
                onChange={(e) => onUpdateActive({ slideAccent: e.target.value as SlideAccent })}
              >
                <option value="INDIGO">{tr('Indigo Studio', 'نيلي')}</option>
                <option value="MINT">{tr('Emerald Mint', 'أخضر نعناعي')}</option>
                <option value="AMBER">{tr('Warm Amber', 'كهرماني')}</option>
                <option value="CORAL">{tr('Vibrant Coral', 'مرجاني')}</option>
              </select>
            </div>
          </div>

          <RichTextField
            id="builder-slide-subtitle"
            testId="builder-slide-subtitle"
            label={tr('Subtitle / Framing Line', 'عنوان فرعي')}
            value={activeItem.slideSubtitle || ''}
            onChange={(nextVal) => onUpdateActive({ slideSubtitle: nextVal })}
            toolbarMode="focus"
            className={hasArabicChars(activeItem.slideSubtitle) ? 'arabic-text' : ''}
            placeholder={tr('Concise framing line beneath the headline...', 'سطر مختصر تحت العنوان...')}
          />

          <RichTextField
            id="builder-slide-bullets"
            testId="builder-slide-bullets"
            label={tr('Key Bullet Points (one per line)', 'النقاط الرئيسية (نقطة في كل سطر)')}
            value={(activeItem.bullets || []).join('\n')}
            onChange={(nextVal) => onUpdateActive({ bullets: nextVal.split('\n') })}
            multiline
            rows={4}
            toolbarMode="always"
            className={hasArabicChars((activeItem.bullets || []).join(' ')) ? 'arabic-text' : ''}
            placeholder={tr('First bullet point\nSecond bullet point', 'النقطة الأولى\nالنقطة الثانية')}
          />

          <RichTextField
            id="builder-slide-ar"
            testId="builder-slide-ar"
            label={tr('Bilingual Arabic Companion Note (optional)', 'ملاحظة عربية مساعدة (اختياري)')}
            value={activeItem.slideArabicNote || ''}
            onChange={(nextVal) => onUpdateActive({ slideArabicNote: nextVal })}
            dir="rtl"
            toolbarMode="focus"
            className="arabic-text"
            placeholder="ملاحظة عربية مساعدة..."
          />
        </div>
      ) : activeType === 'TYPE_ANSWER' ? (
        <div className="stack-sm">
          <div className="stack-xs">
            <label htmlFor="builder-type-primary" className="field-label">
              {tr('Primary Correct Answer', 'الإجابة الصحيحة الأساسية')}
            </label>
            <input
              id="builder-type-primary"
              type="text"
              dir="auto"
              className="field"
              placeholder={language === 'AR' || isArabic ? 'اكتب الإجابة الصحيحة...' : 'Enter the correct answer...'}
              value={activeItem.options?.[0] || ''}
              onChange={(e) => {
                const val = e.target.value;
                const others = (activeItem.acceptedAnswers || []).slice(1);
                onUpdateActive({ options: [val], acceptedAnswers: [val, ...others].filter((s) => s.length > 0) });
              }}
            />
          </div>
          <div className="stack-xs">
            <label htmlFor="builder-type-accepted" className="field-label">
              {tr('Accepted Variations (comma-separated)', 'الإجابات المقبولة (مفصولة بفاصلة)')}
            </label>
            <input
              id="builder-type-accepted"
              type="text"
              dir="auto"
              className="field"
              placeholder={language === 'AR' || isArabic ? 'مثال: جواب1, جواب2' : 'e.g. alibi, an alibi'}
              value={(activeItem.acceptedAnswers || activeItem.options || []).filter(Boolean).join(', ')}
              onChange={(e) => {
                const list = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                onUpdateActive({
                  acceptedAnswers: list,
                  options: [list[0] || ''],
                });
              }}
            />
          </div>
        </div>
      ) : (
        <div className="stack-sm">
          <div className="row-between" style={{ gap: 8 }}>
            <span className="field-label" style={{ margin: 0 }}>
              {activeType === 'POLL'
                ? tr('Poll Choices (open vote)', 'خيارات التصويت (مفتوح للجميع)')
                : tr('Answer Choices (mark the correct answer)', 'خيارات الإجابة (حدّد الصحيحة)')}
            </span>
          </div>
          <div className="quiz-studio-choices-grid">
            {(activeType === 'TRUE_FALSE' ? [0, 1] : [0, 1, 2, 3]).map((optIdx) => {
              const val = activeItem.options?.[optIdx] ?? '';
              const isCorrect = Number(activeItem.correctIndex) === optIdx;
              return (
                <div
                  key={optIdx}
                  className={`quiz-studio-choice-box ${activeType !== 'POLL' && isCorrect ? 'is-correct' : ''}`}
                >
                  <div className="row-between" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="xs muted tabular-nums" style={{ fontWeight: 800 }}>
                        {KAHOOT_SHAPES[optIdx % 4]} {tr(`Choice ${optIdx + 1}`, `خيار ${optIdx + 1}`)}
                      </span>
                    </div>
                    {activeType !== 'POLL' ? (
                      <button
                        type="button"
                        aria-pressed={isCorrect}
                        className={`btn btn-sm ${isCorrect ? 'btn-mint' : 'btn-outline'}`}
                        style={{ minHeight: 34, padding: '4px 10px' }}
                        onClick={() => onUpdateActive({ correctIndex: optIdx })}
                        aria-label={tr(`Mark option ${optIdx + 1} as correct`, `تحديد الخيار ${optIdx + 1} كصحيح`)}
                      >
                        {isCorrect ? tr('✓ Correct', '✓ صحيح') : tr('Set Correct', 'تحديد كصحيح')}
                      </button>
                    ) : (
                      <span className="xs muted">{tr('Open Vote', 'تصويت مفتوح')}</span>
                    )}
                  </div>
                  <input
                    id={`builder-choice-${optIdx}`}
                    data-testid={`builder-choice-${optIdx}`}
                    type="text"
                    dir="auto"
                    className={`field ${hasArabicChars(val) ? 'arabic-text' : ''}`}
                    value={val}
                    onChange={(e) => {
                      const nextOpts = [...(activeItem.options || [])];
                      while (nextOpts.length <= optIdx) nextOpts.push('');
                      nextOpts[optIdx] = e.target.value;
                      onUpdateActive({ options: nextOpts });
                    }}
                    placeholder={tr(`Choice ${optIdx + 1}`, `الخيار ${optIdx + 1}`)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Timer & Teaching Tip */}
      <div className="stack-md">
        {activeType !== 'SLIDE' ? (
          <div className="stack-xs">
            <label htmlFor="builder-item-time" className="field-label">
              {tr('Round Timer (seconds)', 'وقت السؤال (بالثواني)')}
            </label>
            <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
              <div className="quiz-studio-segmented" role="group" aria-label={tr('Quick timer presets', 'أوقات سريعة')}>
                {QUICK_TIMERS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    aria-pressed={Number(activeItem.timeLimitSec || 20) === sec}
                    className={`quiz-studio-seg-btn tabular-nums ${Number(activeItem.timeLimitSec || 20) === sec ? 'is-active' : ''}`}
                    onClick={() => onUpdateActive({ timeLimitSec: sec })}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <input
                id="builder-item-time"
                type="number"
                dir="ltr"
                min={5}
                max={120}
                className="field"
                style={{ width: 92 }}
                value={activeItem.timeLimitSec || 20}
                onChange={(e) => onUpdateActive({ timeLimitSec: Number(e.target.value) || 20 })}
              />
            </div>
          </div>
        ) : null}

        <RichTextField
          id="builder-item-tip"
          testId="builder-item-tip"
          label={tr('Teaching Tip / Reveal Note', 'تلميح تعليمي بعد الكشف')}
          value={activeItem.tip || ''}
          onChange={(nextVal) => onUpdateActive({ tip: nextVal })}
          multiline
          rows={2}
          toolbarMode="focus"
          className={hasArabicChars(activeItem.tip) ? 'arabic-text' : ''}
          placeholder={tr('Explanation shown after answer reveal...', 'شرح يظهر بعد كشف الإجابة...')}
        />
      </div>

      <hr className="quiz-studio-divider" />

      {/* Visual Media / Artwork Picker */}
      <div className="stack-sm">
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <span className="field-label" style={{ margin: 0 }}>
            {tr('Visual Artwork (optional)', 'صورة توضيحية (اختياري)')}
          </span>
          {activeItem.imageUrl ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onUpdateActive({ imageUrl: '', imageCaption: '' })}
            >
              {tr('Remove Image', 'إزالة الصورة')}
            </button>
          ) : null}
        </div>

        <div className="quiz-studio-artwork-grid">
          {PRESET_ARTWORK.map((art) => {
            const selected = activeItem.imageUrl === art.url;
            const artLabel = isArabic ? art.labelAr : art.label;
            return (
              <button
                key={art.url}
                type="button"
                aria-pressed={selected}
                className={`quiz-studio-art-card ${selected ? 'is-selected' : ''}`}
                onClick={() =>
                  onUpdateActive({
                    imageUrl: art.url,
                    imageCaption: activeItem.imageCaption || art.label,
                  })
                }
              >
                <img src={art.url} alt={artLabel} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                <span>{artLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="grid-2" style={{ alignItems: 'end' }}>
          <div className="stack-xs">
            <label htmlFor="builder-item-image" className="xs muted">
              {tr('Custom Image URL', 'رابط صورة مخصص')}
            </label>
            <input
              id="builder-item-image"
              type="text"
              dir="ltr"
              className="field"
              value={activeItem.imageUrl || ''}
              onChange={(e) => onUpdateActive({ imageUrl: e.target.value })}
              placeholder="https://... or /assets/img_quiz_arena.jpg"
            />
          </div>
          <div className="stack-xs">
            <label htmlFor="builder-item-image-caption" className="xs muted">
              {tr('Image Caption (optional)', 'وصف الصورة (اختياري)')}
            </label>
            <input
              id="builder-item-image-caption"
              type="text"
              dir="auto"
              className="field"
              value={activeItem.imageCaption || ''}
              onChange={(e) => onUpdateActive({ imageCaption: e.target.value })}
              placeholder={tr('Context or credit line...', 'وصف مختصر للصورة...')}
            />
          </div>
        </div>

        {hasInvalidMediaInput ? (
          <span className="xs" style={{ color: 'var(--error)', fontWeight: 700 }}>
            {tr(
              'Enter a valid https://, http://, /assets/..., or data:image/... URL.',
              'أدخل رابط صورة صالحاً يبدأ بـ https:// أو /assets/...'
            )}
          </span>
        ) : null}
      </div>
    </div>
  );
};
