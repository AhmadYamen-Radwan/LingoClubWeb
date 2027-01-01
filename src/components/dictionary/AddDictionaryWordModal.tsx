import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookPlus, Pencil, X } from 'lucide-react';
import { DICTIONARY_CATEGORIES } from '../../utils/dictionaryCategories';
import {
  CUSTOM_DICT_ALLOWED_LEVELS,
  type CustomDictionaryDraft,
  type CustomDictionaryWord,
  MAX_CUSTOM_DICT_ARABIC_LEN,
  MAX_CUSTOM_DICT_EXAMPLE_LEN,
  MAX_CUSTOM_DICT_IPA_LEN,
  MAX_CUSTOM_DICT_POS_LEN,
  MAX_CUSTOM_DICT_WORD_LEN,
  validateCustomDictDraft,
} from '../../utils/customDictionary';

const PARTS_OF_SPEECH = [
  'Noun',
  'Verb',
  'Adjective',
  'Adverb',
  'Phrase',
  'Phrasal Verb',
  'Idiom',
  'Preposition',
];

interface AddDictionaryWordModalProps {
  isArabic: boolean;
  initialWord?: CustomDictionaryWord | null;
  prefillEnglish?: string;
  onClose: () => void;
  onSave: (draft: CustomDictionaryDraft, alsoBookmark: boolean) => Promise<void>;
}

export const AddDictionaryWordModal: React.FC<AddDictionaryWordModalProps> = ({
  isArabic,
  initialWord = null,
  prefillEnglish = '',
  onClose,
  onSave,
}) => {
  const [english, setEnglish] = useState(initialWord?.english || prefillEnglish || '');
  const [arabic, setArabic] = useState(initialWord?.arabic || '');
  const [cefrLevel, setCefrLevel] = useState<string>(initialWord?.cefrLevel || 'B1');
  const [category, setCategory] = useState<string>(initialWord?.category || 'daily-life');
  const [partOfSpeech, setPartOfSpeech] = useState(initialWord?.partOfSpeech || '');
  const [phonetic, setPhonetic] = useState(initialWord?.phonetic || '');
  const [exampleEn, setExampleEn] = useState(initialWord?.exampleEn || '');
  const [exampleAr, setExampleAr] = useState(initialWord?.exampleAr || '');
  const [alsoBookmark, setAlsoBookmark] = useState(!initialWord);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const previewMeanings = arabic
    .split(/\s*(?:\/|،)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const draft: CustomDictionaryDraft = {
      id: initialWord?.id,
      english,
      arabic,
      cefrLevel,
      category,
      partOfSpeech,
      phonetic,
      exampleEn,
      exampleAr,
    };
    const err = validateCustomDictDraft(draft, isArabic);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave(draft, alsoBookmark);
      onClose();
    } catch {
      setError(isArabic ? 'تعذّر حفظ الكلمة، يرجى المحاولة مرة أخرى.' : 'Could not save word. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-dict-word-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="modal-card stack-md"
        style={{ maxWidth: 600, width: '100%' }}
        onClick={(e) => e.stopPropagation()}
        data-testid="add-dict-word-modal"
      >
        <div className="row-between" style={{ gap: 10, alignItems: 'flex-start' }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2
              id="add-dict-word-title"
              className={`card-title row ${isArabic ? 'arabic-text' : ''}`}
              style={{ margin: 0, gap: 8, alignItems: 'center' }}
            >
              {initialWord ? <Pencil size={18} style={{ color: 'var(--primary)' }} /> : <BookPlus size={18} style={{ color: 'var(--primary)' }} />}
              <span>
                {initialWord
                  ? (isArabic ? 'تعديل كلمة في القاموس' : 'Edit Dictionary Word')
                  : (isArabic ? 'إضافة كلمة جديدة للقاموس' : 'Add Word to Dictionary')}
              </span>
            </h2>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic
                ? 'تُضاف الكلمة فوراً للبحث والاختبارات والبطاقات وتتم مزامنتها تلقائياً مع حسابك.'
                : 'Instantly searchable in browse, quizzes, flashcards, and tap-to-translate across your account.'}
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'إغلاق' : 'Close'}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-sm">
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'الكلمة أو العبارة (إنجليزي) *' : 'English Word / Phrase *'}
              </span>
              <input
                type="text"
                dir="ltr"
                className="field"
                data-testid="custom-dict-english-input"
                maxLength={MAX_CUSTOM_DICT_WORD_LEN}
                value={english}
                onChange={(e) => {
                  setEnglish(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g. Serendipity"
                autoFocus
                required
              />
            </label>

            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'المعنى بالعربية (افصل بـ / لتعدد المعاني) *' : 'Arabic Meaning(s) (use / for multiple) *'}
              </span>
              <input
                type="text"
                dir="rtl"
                className="field arabic-text"
                data-testid="custom-dict-arabic-input"
                maxLength={MAX_CUSTOM_DICT_ARABIC_LEN}
                value={arabic}
                onChange={(e) => {
                  setArabic(e.target.value);
                  if (error) setError('');
                }}
                placeholder="مصادفة سعيدة / صدفة جميلة"
                required
              />
            </label>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'المستوى (CEFR)' : 'CEFR Level'}
              </span>
              <select
                className="field"
                data-testid="custom-dict-level-select"
                value={cefrLevel}
                onChange={(e) => setCefrLevel(e.target.value)}
              >
                {CUSTOM_DICT_ALLOWED_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>{lvl}</option>
                ))}
              </select>
            </label>

            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'التصنيف' : 'Category'}
              </span>
              <select
                className="field"
                data-testid="custom-dict-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {DICTIONARY_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.icon} {isArabic ? cat.labelAr : cat.labelEn}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'نوع الكلمة (اختياري)' : 'Part of Speech (optional)'}
              </span>
              <input
                type="text"
                dir="ltr"
                list="custom-dict-pos-options"
                className="field"
                maxLength={MAX_CUSTOM_DICT_POS_LEN}
                value={partOfSpeech}
                onChange={(e) => setPartOfSpeech(e.target.value)}
                placeholder="Noun / Verb / Idiom"
              />
              <datalist id="custom-dict-pos-options">
                {PARTS_OF_SPEECH.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>

            <label className="stack-xs">
              <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'النطق الصوتي IPA (اختياري)' : 'Pronunciation IPA (optional)'}
              </span>
              <input
                type="text"
                dir="ltr"
                className="field mono"
                maxLength={MAX_CUSTOM_DICT_IPA_LEN}
                value={phonetic}
                onChange={(e) => setPhonetic(e.target.value)}
                placeholder="/ˌserənˈdɪpɪti/"
              />
            </label>
          </div>

          <label className="stack-xs">
            <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'مثال بالإنجليزية (اختياري)' : 'English Example Sentence (optional)'}
            </span>
            <input
              type="text"
              dir="ltr"
              className="field"
              maxLength={MAX_CUSTOM_DICT_EXAMPLE_LEN}
              value={exampleEn}
              onChange={(e) => setExampleEn(e.target.value)}
              placeholder="Finding this bookshop was pure serendipity."
            />
          </label>

          <label className="stack-xs">
            <span className={`xs strong ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'ترجمة المثال بالعربية (اختياري)' : 'Arabic Example Translation (optional)'}
            </span>
            <input
              type="text"
              dir="rtl"
              className="field arabic-text"
              maxLength={MAX_CUSTOM_DICT_EXAMPLE_LEN}
              value={exampleAr}
              onChange={(e) => setExampleAr(e.target.value)}
              placeholder="كان العثور على هذه المكتبة صدفة سعيدة."
            />
          </label>

          {english.trim() && previewMeanings.length > 0 ? (
            <div className="surface-soft stack-xs" style={{ padding: '10px 12px', borderRadius: 12 }}>
              <span className="xs muted">{isArabic ? 'معاينة البطاقة' : 'Card preview'}</span>
              <div className="row-between row-wrap" style={{ gap: 6, alignItems: 'baseline' }}>
                <span className="row" style={{ gap: 6, alignItems: 'center' }} dir="ltr">
                  <strong>{english.trim()}</strong>
                  <span className="dict-custom-badge">{isArabic ? 'مخصصة' : 'Custom'}</span>
                  <span className="xs muted">{cefrLevel}</span>
                </span>
                <span className="small arabic-text" dir="rtl">
                  <strong>{previewMeanings[0]}</strong>
                  {previewMeanings.slice(1).map((m, i) => (
                    <span key={`${m}-${i}`} style={{ color: 'var(--muted)' }}> · {m}</span>
                  ))}
                </span>
              </div>
            </div>
          ) : null}

          {!initialWord ? (
            <label className="row xs" style={{ gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={alsoBookmark}
                onChange={(e) => setAlsoBookmark(e.target.checked)}
              />
              <span className={isArabic ? 'arabic-text' : ''}>
                {isArabic ? 'حفظ الكلمة أيضاً في قائمة «المحفوظة»' : 'Also save to Saved bookmarks'}
              </span>
            </label>
          ) : null}

          {error ? (
            <p className="xs" role="alert" style={{ color: 'var(--secondary)', margin: 0, fontWeight: 700 }}>
              {error}
            </p>
          ) : null}

          <div className="row" style={{ gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              data-testid="custom-dict-submit-btn"
              disabled={saving}
            >
              <BookPlus size={15} aria-hidden="true" />
              <span>
                {saving
                  ? '...'
                  : initialWord
                    ? (isArabic ? 'حفظ التعديلات' : 'Save Changes')
                    : (isArabic ? 'إضافة للقاموس' : 'Add to Dictionary')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
