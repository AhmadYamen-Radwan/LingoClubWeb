import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Keyboard,
  Link2,
  Search,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessDocs } from '../utils/accountRole';
import {
  APP_URL_ROUTES,
  BUILT_IN_FEATURE_GROUPS,
  ENUM_DOCS,
  JSON_DOC_SECTIONS,
  LIVE_STAGE_SHORTCUTS,
  PACK_DOCS_META,
} from '../data/packDocsData';
import {
  TUTOR_PACK_SCHEMA_PATH,
  buildStarterLessonTemplateJson,
  buildStarterPlaylistTemplateJson,
  buildStarterQuizTemplateJson,
  downloadTutorPackFile,
  serializeSessionBundlePack,
  validateTutorPackJson,
} from '../utils/tutorPackFormat';

type DocsTab = 'ALL' | 'SCHEMA' | 'ENUMS' | 'EXAMPLES' | 'FEATURES' | 'URLS';
type ExampleKind = 'BUNDLE' | 'LESSON' | 'QUIZ' | 'PLAYLIST';

export const DocsView: React.FC = () => {
  const { isArabic, navigate, toast, currentUid, isOfflineMode, accountRole, roleReady, authReady, user } = useApp();
  const isSignedIn = !isOfflineMode && Boolean(user);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<DocsTab>('ALL');
  const [exampleKind, setExampleKind] = useState<ExampleKind>('BUNDLE');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();

  const starterExamples = useMemo(() => {
    const lessonJson = buildStarterLessonTemplateJson();
    const quizJson = buildStarterQuizTemplateJson();
    const playlistJson = buildStarterPlaylistTemplateJson();
    const bundleJson = serializeSessionBundlePack({
      title: 'Airport Check-In Starter Bundle',
      includeSchemaRef: true,
      lessons: validateTutorPackJson(lessonJson).pack?.lessons || [],
      quizzes: validateTutorPackJson(quizJson).pack?.quizzes || [],
      playlistItems: validateTutorPackJson(playlistJson).pack?.playlistItems || [],
    });
    return {
      BUNDLE: {
        filename: 'airport-checkin-bundle.lingoclub.json',
        label: isArabic ? 'حزمة كاملة (Bundle)' : 'Complete Bundle',
        json: bundleJson,
      },
      LESSON: {
        filename: 'starter-lesson.lingoclub.json',
        label: isArabic ? 'درس (Lesson)' : 'Lesson Pack',
        json: lessonJson,
      },
      QUIZ: {
        filename: 'starter-quiz.lingoclub.json',
        label: isArabic ? 'اختبار (Quiz)' : 'Quiz Pack',
        json: quizJson,
      },
      PLAYLIST: {
        filename: 'starter-playlist.lingoclub.json',
        label: isArabic ? 'قائمة جلسة (Playlist)' : 'Playlist Pack',
        json: playlistJson,
      },
    };
  }, [isArabic]);

  const filteredSections = useMemo(() => {
    if (!normalizedQuery) return JSON_DOC_SECTIONS;
    return JSON_DOC_SECTIONS.map((sec) => {
      const sectionMatches =
        sec.titleEn.toLowerCase().includes(normalizedQuery) ||
        sec.titleAr.toLowerCase().includes(normalizedQuery) ||
        sec.summaryEn.toLowerCase().includes(normalizedQuery) ||
        sec.summaryAr.toLowerCase().includes(normalizedQuery);
      if (sectionMatches) return sec;
      const matchedAttrs = sec.attributes.filter(
        (attr) =>
          attr.name.toLowerCase().includes(normalizedQuery) ||
          attr.type.toLowerCase().includes(normalizedQuery) ||
          (attr.constraints || '').toLowerCase().includes(normalizedQuery) ||
          attr.descriptionEn.toLowerCase().includes(normalizedQuery) ||
          attr.descriptionAr.toLowerCase().includes(normalizedQuery) ||
          (attr.runtimeNoteEn || '').toLowerCase().includes(normalizedQuery) ||
          (attr.runtimeNoteAr || '').toLowerCase().includes(normalizedQuery),
      );
      if (matchedAttrs.length === 0) return null;
      return { ...sec, attributes: matchedAttrs };
    }).filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [normalizedQuery]);

  const filteredEnums = useMemo(() => {
    if (!normalizedQuery) return ENUM_DOCS;
    return ENUM_DOCS.filter(
      (e) =>
        e.name.toLowerCase().includes(normalizedQuery) ||
        e.values.some((v) => v.toLowerCase().includes(normalizedQuery)) ||
        e.descriptionEn.toLowerCase().includes(normalizedQuery) ||
        e.descriptionAr.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const filteredFeatureGroups = useMemo(() => {
    if (!normalizedQuery) return BUILT_IN_FEATURE_GROUPS;
    return BUILT_IN_FEATURE_GROUPS.map((grp) => {
      const grpMatches =
        grp.titleEn.toLowerCase().includes(normalizedQuery) ||
        grp.titleAr.toLowerCase().includes(normalizedQuery) ||
        grp.summaryEn.toLowerCase().includes(normalizedQuery) ||
        grp.summaryAr.toLowerCase().includes(normalizedQuery);
      if (grpMatches) return grp;
      const matchedItems = grp.items.filter(
        (it) =>
          it.nameEn.toLowerCase().includes(normalizedQuery) ||
          it.nameAr.toLowerCase().includes(normalizedQuery) ||
          (it.codeTag || '').toLowerCase().includes(normalizedQuery) ||
          it.detailEn.toLowerCase().includes(normalizedQuery) ||
          it.detailAr.toLowerCase().includes(normalizedQuery),
      );
      if (matchedItems.length === 0) return null;
      return { ...grp, items: matchedItems };
    }).filter((g): g is NonNullable<typeof g> => Boolean(g));
  }, [normalizedQuery]);

  const filteredShortcuts = useMemo(() => {
    if (!normalizedQuery) return LIVE_STAGE_SHORTCUTS;
    return LIVE_STAGE_SHORTCUTS.filter(
      (s) =>
        s.key.toLowerCase().includes(normalizedQuery) ||
        s.descriptionEn.toLowerCase().includes(normalizedQuery) ||
        s.descriptionAr.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const filteredUrls = useMemo(() => {
    if (!normalizedQuery) return APP_URL_ROUTES;
    return APP_URL_ROUTES.filter(
      (u) =>
        u.path.toLowerCase().includes(normalizedQuery) ||
        u.descriptionEn.toLowerCase().includes(normalizedQuery) ||
        u.descriptionAr.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast(isArabic ? 'تم النسخ!' : 'Copied!', 'info');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      toast(isArabic ? 'تعذّر النسخ تلقائياً.' : 'Could not copy automatically.', 'error');
    }
  };

  const showSchema = activeTab === 'ALL' || activeTab === 'SCHEMA';
  const showEnums = activeTab === 'ALL' || activeTab === 'ENUMS';
  const showExamples = activeTab === 'ALL' || activeTab === 'EXAMPLES';
  const showFeatures = activeTab === 'ALL' || activeTab === 'FEATURES';
  const showUrls = activeTab === 'ALL' || activeTab === 'URLS';

  const currentExample = starterExamples[exampleKind];
  const BackIcon = isArabic ? ArrowRight : ArrowLeft;
  const hasAnyMatches =
    (showSchema && filteredSections.length > 0) ||
    (showEnums && filteredEnums.length > 0) ||
    showExamples ||
    (showFeatures && (filteredFeatureGroups.length > 0 || filteredShortcuts.length > 0)) ||
    (showUrls && filteredUrls.length > 0);

  if (!authReady || (isSignedIn && !roleReady)) {
    return null;
  }

  if (!canAccessDocs(accountRole, isSignedIn)) {
    return (
      <div
        className="card stack-md"
        dir={isArabic ? 'rtl' : 'ltr'}
        data-testid="docs-tutor-only-guard"
        style={{ maxWidth: 520, margin: '32px auto', textAlign: 'center', padding: 28 }}
      >
        <div style={{ fontSize: '2rem', lineHeight: 1 }} aria-hidden="true">🔒</div>
        <h1 className="card-title" style={{ margin: 0 }}>
          {isArabic ? 'التوثيق مخصص للمعلمين فقط' : 'Docs Are for Tutors Only'}
        </h1>
        <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
          {isArabic
            ? 'يرجى تسجيل الدخول بحساب معلم للوصول إلى التوثيق.'
            : 'Please sign in with a Tutor account to access Docs.'}
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
            {isArabic ? 'العودة للرئيسية' : 'Back to Home'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="docs-page stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="docs-view">
      {/* Calm editorial header */}
      <header className="card docs-hero stack-md">
        <div className="row-between" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start', minWidth: 0, flex: '1 1 280px' }}>
            <span className="docs-hero-emblem" aria-hidden="true">
              <BookOpen size={22} />
            </span>
            <div className="stack-xs" style={{ gap: 4, minWidth: 0 }}>
              <h1 className="display-title docs-hero-title">
                {isArabic ? 'دليل ملفات JSON والمزايا المدمجة' : 'JSON Pack & Built-In Features Docs'}
              </h1>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
                {isArabic ? (
                  <>
                    مرجع شامل لجميع خصائص ملفات <bdi dir="ltr">.lingoclub.json</bdi>، القيم المسموحة، حدود التحقق، والقوالب والألعاب والأدوات المدمجة في LingoClub.
                  </>
                ) : (
                  'Complete reference for every .lingoclub.json attribute, allowed enum, runtime limit, starter template, game mode, and classroom tool in LingoClub.'
                )}
              </p>
            </div>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate(currentUid && !isOfflineMode ? 'tutor' : 'home')}
              data-testid="docs-back-btn"
            >
              <BackIcon size={15} />
              <span>
                {currentUid && !isOfflineMode
                  ? isArabic ? 'قاعة المعلم' : 'Tutor Chamber'
                  : isArabic ? 'الرئيسية' : 'Home'}
              </span>
            </button>
            <a
              href={TUTOR_PACK_SCHEMA_PATH}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ textDecoration: 'none' }}
              data-testid="docs-schema-link"
            >
              <FileJson size={15} />
              <span>{isArabic ? 'مخطط JSON Schema' : 'JSON Schema'}</span>
              <ExternalLink size={13} />
            </a>
          </div>
        </div>

        {/* Key spec facts inline (no boxed pill soup) */}
        <div className="docs-meta-line xs muted">
          <span>
            {isArabic ? 'الصيغة:' : 'Format:'}{' '}
            <code className="docs-inline-code" dir="ltr">{PACK_DOCS_META.format}</code>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isArabic ? 'الإصدار:' : 'Version:'}{' '}
            <strong className="mono tabular-nums" dir="ltr">v{PACK_DOCS_META.version}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isArabic ? 'الامتداد:' : 'Extension:'}{' '}
            <code className="docs-inline-code" dir="ltr">{PACK_DOCS_META.extension}</code>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isArabic ? 'الحد الأقصى للملف:' : 'Max size:'}{' '}
            <strong className="tabular-nums" dir="ltr">1.5 MB</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isArabic ? 'المسار:' : 'Path:'}{' '}
            <code className="docs-inline-code" dir="ltr">/docs</code>
          </span>
        </div>

        {/* Search & section filter */}
        <div className="docs-controls">
          <div className="docs-search-wrap">
            <Search size={16} className="docs-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="field docs-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isArabic
                  ? 'ابحث عن خاصية (مثل correctIndices, slides, VOCAB_MATCH)...'
                  : 'Search attributes, enums, templates, or shortcuts...'
              }
              aria-label={isArabic ? 'بحث في التوثيق' : 'Search documentation'}
              data-testid="docs-search-input"
            />
          </div>

          <div className="docs-tab-strip" role="tablist" aria-label={isArabic ? 'أقسام الدليل' : 'Documentation sections'}>
            {(
              [
                { id: 'ALL', label: isArabic ? 'الكل' : 'All' },
                { id: 'SCHEMA', label: isArabic ? 'خصائص JSON' : 'JSON Attributes' },
                { id: 'ENUMS', label: isArabic ? 'القيم والحدود' : 'Enums & Limits' },
                { id: 'EXAMPLES', label: isArabic ? 'أمثلة جاهزة' : 'Examples' },
                { id: 'FEATURES', label: isArabic ? 'المزايا المدمجة' : 'Built-In Features' },
                { id: 'URLS', label: isArabic ? 'المسارات' : 'URLs' },
              ] as Array<{ id: DocsTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`docs-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
                data-testid={`docs-tab-${tab.id.toLowerCase()}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {!hasAnyMatches ? (
        <div className="card docs-empty-state">
          <Search size={26} style={{ color: 'var(--muted)' }} />
          <strong className="small">
            {isArabic ? 'لا توجد نتائج مطابقة للبحث.' : 'No documentation matches found.'}
          </strong>
          <button type="button" className="btn btn-outline" onClick={() => setQuery('')}>
            {isArabic ? 'مسح البحث' : 'Clear search'}
          </button>
        </div>
      ) : null}

      {/* JSON Attribute Tables */}
      {showSchema && filteredSections.length > 0 ? (
        <section className="stack-md" aria-labelledby="docs-schema-heading">
          <div className="docs-section-head">
            <Code2 size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="docs-schema-heading" className="section-title" style={{ margin: 0 }}>
              {isArabic ? (
                <>
                  جميع خصائص ملفات <bdi dir="ltr">.lingoclub.json</bdi>
                </>
              ) : (
                'All .lingoclub.json Attributes'
              )}
            </h2>
          </div>

          {filteredSections.map((section) => (
            <article
              key={section.id}
              id={`docs-section-${section.id}`}
              className="card docs-block"
              data-testid={`docs-section-${section.id}`}
            >
              <div className="docs-block-header">
                <h3 className="card-title" style={{ margin: 0 }}>
                  {isArabic ? section.titleAr : section.titleEn}
                </h3>
                <p className="xs muted" style={{ margin: 0, lineHeight: 1.5 }}>
                  {isArabic ? section.summaryAr : section.summaryEn}
                </p>
              </div>

              <div className="docs-table-scroll">
                <table className="docs-table">
                  <thead>
                    <tr>
                      <th>{isArabic ? 'الخاصية' : 'Attribute'}</th>
                      <th>{isArabic ? 'النوع' : 'Type'}</th>
                      <th>{isArabic ? 'القيود / الافتراضي' : 'Constraints / Default'}</th>
                      <th>{isArabic ? 'الوصف' : 'Description'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.attributes.map((attr) => (
                      <tr key={`${section.id}.${attr.name}`}>
                        <td>
                          <div className="docs-attr-cell">
                            <code className="docs-inline-code" dir="ltr">{attr.name}</code>
                            {attr.required ? (
                              <span className="docs-req-mark">
                                {isArabic ? 'مطلوب' : 'required'}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <code className="docs-type-code" dir="ltr">{attr.type}</code>
                        </td>
                        <td className="xs muted">
                          <div className="stack-xs" style={{ gap: 2 }}>
                            {attr.constraints ? (
                              <span className="mono" dir="ltr">{attr.constraints}</span>
                            ) : null}
                            {attr.defaultValue ? (
                              <span>
                                {isArabic ? 'الافتراضي:' : 'Default:'}{' '}
                                <code className="docs-inline-code" dir="ltr">{attr.defaultValue}</code>
                              </span>
                            ) : null}
                            {!attr.constraints && !attr.defaultValue ? '—' : null}
                          </div>
                        </td>
                        <td className="small">
                          <div>{isArabic ? attr.descriptionAr : attr.descriptionEn}</div>
                          {attr.runtimeNoteEn || attr.runtimeNoteAr ? (
                            <div className="xs docs-runtime-note">
                              {isArabic ? attr.runtimeNoteAr : attr.runtimeNoteEn}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {/* Enums & Limits */}
      {showEnums && filteredEnums.length > 0 ? (
        <section className="stack-md" aria-labelledby="docs-enums-heading">
          <div className="docs-section-head">
            <Sparkles size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="docs-enums-heading" className="section-title" style={{ margin: 0 }}>
              {isArabic ? 'القيم الثابتة (Enums) وحدود الحجم' : 'Allowed Enums & Pack Limits'}
            </h2>
          </div>

          <div className="card docs-block">
            <div className="docs-enum-list">
              {filteredEnums.map((item) => (
                <div key={item.name} className="docs-enum-row">
                  <div className="stack-xs" style={{ gap: 3, minWidth: 180 }}>
                    <code className="docs-inline-code" dir="ltr">{item.name}</code>
                    <span className="xs muted">{isArabic ? item.descriptionAr : item.descriptionEn}</span>
                  </div>
                  <div className="docs-enum-values" dir="ltr">
                    {item.values.map((val) => (
                      <code key={val} className="docs-enum-token">{val}</code>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="docs-limits-strip">
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">1.5 MB</strong>
                <span className="xs muted">{isArabic ? 'أقصى حجم للملف' : 'Max file size'}</span>
              </div>
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">{PACK_DOCS_META.maxLessons}</strong>
                <span className="xs muted">{isArabic ? 'دروس / ملف' : 'Lessons / pack'}</span>
              </div>
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">{PACK_DOCS_META.maxQuizzes}</strong>
                <span className="xs muted">{isArabic ? 'اختبارات / ملف' : 'Quizzes / pack'}</span>
              </div>
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">{PACK_DOCS_META.maxQuestionsPerQuiz}</strong>
                <span className="xs muted">{isArabic ? 'أسئلة / اختبار' : 'Questions / quiz'}</span>
              </div>
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">{PACK_DOCS_META.maxPlaylistItems}</strong>
                <span className="xs muted">{isArabic ? 'عناصر قائمة' : 'Playlist items'}</span>
              </div>
              <div className="docs-limit-item">
                <strong className="mono tabular-nums" dir="ltr">{PACK_DOCS_META.maxSlidesPerItem}</strong>
                <span className="xs muted">{isArabic ? 'شريحة / عنصر' : 'Slides / item'}</span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Copyable & Downloadable JSON Examples */}
      {showExamples ? (
        <section className="stack-md" aria-labelledby="docs-examples-heading">
          <div className="docs-section-head">
            <FileJson size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="docs-examples-heading" className="section-title" style={{ margin: 0 }}>
              {isArabic ? 'أمثلة JSON جاهزة للتحميل والنسخ' : 'Starter JSON Examples'}
            </h2>
          </div>

          <div className="card docs-block stack-md">
            <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="docs-tab-strip">
                {(['BUNDLE', 'LESSON', 'QUIZ', 'PLAYLIST'] as ExampleKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={`docs-tab-btn${exampleKind === kind ? ' is-active' : ''}`}
                    onClick={() => setExampleKind(kind)}
                    data-testid={`docs-example-tab-${kind.toLowerCase()}`}
                  >
                    {starterExamples[kind].label}
                  </button>
                ))}
              </div>

              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 38 }}
                  onClick={() => void handleCopy(`example-${exampleKind}`, currentExample.json)}
                  data-testid="docs-copy-example-btn"
                >
                  {copiedId === `example-${exampleKind}` ? <Check size={14} /> : <Copy size={14} />}
                  <span>{isArabic ? 'نسخ JSON' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 38 }}
                  onClick={() => {
                    downloadTutorPackFile(currentExample.filename, currentExample.json);
                    toast(isArabic ? 'تم تنزيل القالب.' : 'Starter template downloaded.', 'info');
                  }}
                  data-testid="docs-download-example-btn"
                >
                  <Download size={14} />
                  <span>{isArabic ? 'تنزيل القالب' : 'Download'}</span>
                </button>
              </div>
            </div>

            <pre className="docs-code-block" dir="ltr" data-testid="docs-example-code">
              <code>{currentExample.json}</code>
            </pre>
          </div>
        </section>
      ) : null}

      {/* Built-in Functionalities */}
      {showFeatures && (filteredFeatureGroups.length > 0 || filteredShortcuts.length > 0) ? (
        <section className="stack-md" aria-labelledby="docs-features-heading">
          <div className="docs-section-head">
            <BookOpen size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="docs-features-heading" className="section-title" style={{ margin: 0 }}>
              {isArabic ? 'الوظائف والمزايا المدمجة' : 'Built-In Functionalities'}
            </h2>
          </div>

          {filteredFeatureGroups.map((group) => (
            <article key={group.id} className="card docs-block stack-sm">
              <div className="docs-block-header">
                <h3 className="card-title" style={{ margin: 0 }}>
                  {isArabic ? group.titleAr : group.titleEn}
                </h3>
                <p className="xs muted" style={{ margin: 0 }}>
                  {isArabic ? group.summaryAr : group.summaryEn}
                </p>
              </div>

              <div className="docs-feature-list">
                {group.items.map((item) => (
                  <div key={item.nameEn} className="docs-feature-row">
                    <div className="docs-feature-head">
                      <strong className="small">{isArabic ? item.nameAr : item.nameEn}</strong>
                      {item.codeTag ? (
                        <code className="docs-inline-code" dir="ltr">{item.codeTag}</code>
                      ) : null}
                    </div>
                    <p className="xs muted" style={{ margin: 0, lineHeight: 1.55 }}>
                      {isArabic ? item.detailAr : item.detailEn}
                    </p>
                  </div>
                ))}
              </div>
            </article>
          ))}

          {filteredShortcuts.length > 0 ? (
            <article className="card docs-block">
              <div className="docs-block-header">
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <Keyboard size={16} style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <h3 className="card-title" style={{ margin: 0 }}>
                    {isArabic ? 'اختصارات لوحة المفاتيح في الفصل المباشر' : 'Live Stage Keyboard Shortcuts'}
                  </h3>
                </div>
              </div>

              <div className="docs-shortcuts-grid">
                {filteredShortcuts.map((sc) => (
                  <div key={sc.key} className="docs-shortcut-row">
                    <kbd className="tutor-stage-kbd mono" dir="ltr">{sc.key}</kbd>
                    <span className="small" style={{ flex: 1 }}>
                      {isArabic ? sc.descriptionAr : sc.descriptionEn}
                    </span>
                    <span className="xs muted">
                      {sc.scope === 'HOST'
                        ? isArabic ? 'المعلم' : 'Host'
                        : isArabic ? 'الجميع' : 'All'}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </section>
      ) : null}

      {/* URL Routes & Deep Links */}
      {showUrls && filteredUrls.length > 0 ? (
        <section className="stack-md" aria-labelledby="docs-urls-heading">
          <div className="docs-section-head">
            <Link2 size={18} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="docs-urls-heading" className="section-title" style={{ margin: 0 }}>
              {isArabic ? 'المسارات وروابط الوصول السريع' : 'URL Paths & Deep Links'}
            </h2>
          </div>

          <div className="card docs-block">
            <div className="docs-feature-list">
              {filteredUrls.map((u) => (
                <div key={u.path} className="docs-feature-row">
                  <code className="docs-inline-code" dir="ltr">{u.path}</code>
                  <p className="xs muted" style={{ margin: 0, lineHeight: 1.55 }}>
                    {isArabic ? u.descriptionAr : u.descriptionEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
};
