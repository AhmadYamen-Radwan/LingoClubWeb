import type {
  ClassroomPlaylistItem,
  TutorGamePack,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
} from '../types/tutor';
import { sanitizeLessonResourceUrl } from './tutorChamber';

export interface LessonPdfExportInput {
  chamberTitle?: string;
  lesson: TutorLesson;
  quizzes?: TutorQuiz[];
  games?: TutorGamePack[];
  roleplays?: TutorRoleplay[];
  presets?: TutorPlaylistPreset[];
  isArabic: boolean;
  /** True only for tutors/managers so students never see answer keys or speaker notes. */
  includeAnswers: boolean;
  generatedAt?: Date;
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLessonPdfFilename(title: string): string {
  const base = String(title || 'lesson')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${base || 'lesson'}-review`;
}

function safeHref(url?: string): string {
  const cleaned = sanitizeLessonResourceUrl(String(url || ''));
  return cleaned ? escapeHtml(cleaned) : '';
}

function renderVocabTable(lesson: TutorLesson, isArabic: boolean): string {
  const list = Array.isArray(lesson.vocab) ? lesson.vocab.filter((v) => v?.term?.trim()) : [];
  if (list.length === 0) return '';

  const rows = list
    .map(
      (v, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td class="term" dir="auto">${escapeHtml(v.term)}</td>
        <td class="ar" dir="rtl">${escapeHtml(v.meaningAr || '—')}</td>
        <td class="example" dir="auto">${v.example ? escapeHtml(v.example) : '—'}</td>
      </tr>`,
    )
    .join('');

  return `
    <section class="section">
      <h2>${isArabic ? `المفردات (${list.length})` : `Vocabulary (${list.length})`}</h2>
      <table>
        <thead>
          <tr>
            <th class="num">#</th>
            <th>${isArabic ? 'الكلمة / العبارة' : 'Term'}</th>
            <th dir="rtl">${isArabic ? 'المعنى بالعربية' : 'Arabic Meaning'}</th>
            <th>${isArabic ? 'مثال في جملة' : 'Example Sentence'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}

function renderQuizzesSection(quizzes: TutorQuiz[], isArabic: boolean, includeAnswers: boolean): string {
  if (quizzes.length === 0) return '';

  const blocks = quizzes
    .map((qz) => {
      const questionsHtml = (qz.questions || [])
        .map((q, qi) => {
          const isMulti = (q.maxSelections ?? 1) > 1 || (Array.isArray(q.correctIndices) && q.correctIndices.length > 1);
          const correctSet = new Set<number>(
            Array.isArray(q.correctIndices) && q.correctIndices.length > 0
              ? q.correctIndices
              : typeof q.correctIndex === 'number'
                ? [q.correctIndex]
                : [],
          );
          const optionsHtml = (q.options || [])
            .map((opt, oi) => {
              const isCorrect = includeAnswers && correctSet.has(oi);
              const marker = String.fromCharCode(65 + (oi % 26));
              return `<li class="${isCorrect ? 'opt-correct' : ''}">
                <span class="opt-key">${marker}</span>
                <span dir="auto">${escapeHtml(opt)}</span>
                ${isCorrect ? `<span class="ans-tag">${isArabic ? '✓ إجابة صحيحة' : '✓ Correct'}</span>` : ''}
              </li>`;
            })
            .join('');

          const acceptedHtml =
            includeAnswers && Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0
              ? `<p class="answer-note" dir="auto"><strong>${isArabic ? 'الإجابات المقبولة:' : 'Accepted answers:'}</strong> ${q.acceptedAnswers.map(escapeHtml).join(', ')}</p>`
              : '';

          const tipHtml =
            includeAnswers && q.tip
              ? `<p class="tip-note" dir="auto"><strong>${isArabic ? 'تلميح:' : 'Tip:'}</strong> ${escapeHtml(q.tip)}</p>`
              : '';

          const maxChoicesNote =
            isMulti && (q.maxSelections ?? 0) > 1
              ? `<span class="chip">${isArabic ? `اختر حتى ${q.maxSelections}` : `Choose up to ${q.maxSelections}`}</span>`
              : '';

          return `
            <div class="card-block">
              <div class="q-head">
                <strong dir="auto">${qi + 1}. ${escapeHtml(q.prompt)}</strong>
                ${q.type ? `<span class="chip">${escapeHtml(q.type)}</span>` : ''}
                ${maxChoicesNote}
              </div>
              ${optionsHtml ? `<ul class="opts">${optionsHtml}</ul>` : ''}
              ${acceptedHtml}
              ${tipHtml}
            </div>`;
        })
        .join('');

      return `
        <div class="subsection">
          <div class="subhead">
            <h3 dir="auto">${escapeHtml(qz.title)}</h3>
            <span class="meta">${qz.questions.length} ${isArabic ? 'سؤال' : 'questions'}${qz.cefrLevel ? ` · ${escapeHtml(qz.cefrLevel)}` : ''}${qz.dueDateKey ? ` · ${isArabic ? 'التسليم' : 'Due'} ${escapeHtml(qz.dueDateKey)}` : ''}</span>
          </div>
          ${questionsHtml}
        </div>`;
    })
    .join('');

  return `
    <section class="section">
      <h2>${isArabic ? `الاختبارات المرتبطة (${quizzes.length})` : `Linked Quizzes (${quizzes.length})`}</h2>
      ${blocks}
    </section>`;
}

function renderGamesSection(games: TutorGamePack[], isArabic: boolean): string {
  if (games.length === 0) return '';

  const blocks = games
    .map((gm) => {
      const pairsRows = (gm.pairs || [])
        .map(
          (p, i) => `
          <tr>
            <td class="num">${i + 1}</td>
            <td class="term" dir="auto">${escapeHtml(p.term)}</td>
            <td dir="auto">${escapeHtml(p.clue)}</td>
            <td class="example" dir="auto">${p.example ? escapeHtml(p.example) : '—'}</td>
          </tr>`,
        )
        .join('');

      return `
        <div class="subsection">
          <div class="subhead">
            <h3 dir="auto">${escapeHtml(gm.title)}</h3>
            <span class="meta">${escapeHtml(gm.gameKind)} · ${gm.pairs.length} ${isArabic ? 'أزواج' : 'pairs'} · ${gm.timeLimitSec}s</span>
          </div>
          ${
            pairsRows
              ? `<table>
                  <thead>
                    <tr>
                      <th class="num">#</th>
                      <th>${isArabic ? 'المصطلح' : 'Term'}</th>
                      <th>${isArabic ? 'التلميح / المعنى' : 'Clue / Meaning'}</th>
                      <th>${isArabic ? 'مثال' : 'Example'}</th>
                    </tr>
                  </thead>
                  <tbody>${pairsRows}</tbody>
                </table>`
              : ''
          }
        </div>`;
    })
    .join('');

  return `
    <section class="section">
      <h2>${isArabic ? `الألعاب والتمارين (${games.length})` : `Linked Games (${games.length})`}</h2>
      ${blocks}
    </section>`;
}

function renderRoleplaysSection(roleplays: TutorRoleplay[], isArabic: boolean): string {
  if (roleplays.length === 0) return '';

  const blocks = roleplays
    .map((rp) => {
      const roleMap = new Map<string, string>();
      for (const r of rp.roles || []) roleMap.set(r.id, r.name);

      const rolesHtml = (rp.roles || [])
        .map(
          (r) => `<span class="chip">${escapeHtml(r.name)}${r.description ? ` — ${escapeHtml(r.description)}` : ''}</span>`,
        )
        .join(' ');

      const linesHtml = (rp.lines || [])
        .map(
          (ln) => `
          <div class="script-line">
            <strong dir="auto">${escapeHtml(roleMap.get(ln.roleId) || ln.roleId)}:</strong>
            <span dir="auto">${escapeHtml(ln.text)}</span>
            ${ln.hint ? `<span class="muted"> (${escapeHtml(ln.hint)})</span>` : ''}
          </div>`,
        )
        .join('');

      return `
        <div class="subsection card-block">
          <div class="subhead">
            <h3 dir="auto">${escapeHtml(rp.title)}</h3>
            <span class="meta">${escapeHtml(rp.language)}</span>
          </div>
          ${rp.goal ? `<p class="small" dir="auto">${escapeHtml(rp.goal)}</p>` : ''}
          ${rolesHtml ? `<div class="chip-row">${rolesHtml}</div>` : ''}
          ${linesHtml}
        </div>`;
    })
    .join('');

  return `
    <section class="section">
      <h2>${isArabic ? `تمثيل الأدوار (${roleplays.length})` : `Roleplays (${roleplays.length})`}</h2>
      ${blocks}
    </section>`;
}

function renderPlaylistMaterialsSection(
  presets: TutorPlaylistPreset[],
  isArabic: boolean,
  includeAnswers: boolean,
): string {
  const items: ClassroomPlaylistItem[] = [];
  for (const preset of presets) {
    for (const item of preset.items || []) {
      if (!includeAnswers && !item.visibleToStudents) continue;
      items.push(item);
    }
  }
  if (items.length === 0) return '';

  const blocks = items
    .map((item) => {
      const slidesHtml = (item.slides || [])
        .map(
          (sl, si) => `
          <div class="slide-card">
            <div class="slide-meta">${isArabic ? `شريحة ${si + 1}` : `Slide ${si + 1}`}</div>
            ${sl.title ? `<h4 dir="auto">${escapeHtml(sl.title)}</h4>` : ''}
            ${sl.subtitle ? `<p class="small muted" dir="auto">${escapeHtml(sl.subtitle)}</p>` : ''}
            ${sl.body ? `<p class="pre" dir="auto">${escapeHtml(sl.body)}</p>` : ''}
            ${
              Array.isArray(sl.bullets) && sl.bullets.length > 0
                ? `<ul class="bullets">${sl.bullets.map((b) => `<li dir="auto">${escapeHtml(b)}</li>`).join('')}</ul>`
                : ''
            }
            ${sl.arabicNote ? `<p class="ar-note" dir="rtl">${escapeHtml(sl.arabicNote)}</p>` : ''}
            ${
              includeAnswers && sl.notes
                ? `<p class="tip-note" dir="auto"><strong>${isArabic ? 'ملاحظة المعلم:' : 'Speaker note:'}</strong> ${escapeHtml(sl.notes)}</p>`
                : ''
            }
          </div>`,
        )
        .join('');

      const attachHtml = (item.attachments || [])
        .map((att) => {
          const href = safeHref(att.url);
          if (!href) return '';
          return `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(att.label || att.url)}</a>${att.type ? ` <span class="chip">${escapeHtml(att.type)}</span>` : ''}</li>`;
        })
        .filter(Boolean)
        .join('');

      const imgHref = safeHref(item.imageUrl);
      const imageHtml = imgHref
        ? `<figure class="media-box"><img src="${imgHref}" alt="${escapeHtml(item.mediaCaption || item.title)}" />${item.mediaCaption ? `<figcaption dir="auto">${escapeHtml(item.mediaCaption)}</figcaption>` : ''}</figure>`
        : '';

      if (!item.body && !slidesHtml && !attachHtml && !imageHtml) return '';

      return `
        <div class="subsection">
          <div class="subhead">
            <h3 dir="auto">${escapeHtml(item.title)}</h3>
            <span class="meta">${escapeHtml(item.kind)}</span>
          </div>
          ${item.body ? `<p class="pre" dir="auto">${escapeHtml(item.body)}</p>` : ''}
          ${imageHtml}
          ${slidesHtml}
          ${attachHtml ? `<ul class="links">${attachHtml}</ul>` : ''}
        </div>`;
    })
    .filter(Boolean)
    .join('');

  if (!blocks) return '';

  return `
    <section class="section">
      <h2>${isArabic ? 'الشرائح والمواد المرفقة' : 'Slides & Attached Materials'}</h2>
      ${blocks}
    </section>`;
}

/**
 * Generates a standalone, print-optimized, XSS-safe HTML document for saving
 * a complete lesson and all of its materials as a PDF via browser print.
 * Uses native HTML/CSS RTL shaping so Arabic ligatures render cleanly on iOS, Android, and desktop.
 */
export function buildLessonReviewHtml(input: LessonPdfExportInput): string {
  const {
    chamberTitle = '',
    lesson,
    quizzes = [],
    games = [],
    roleplays = [],
    presets = [],
    isArabic,
    includeAnswers,
    generatedAt = new Date(),
  } = input;

  const docDir = isArabic ? 'rtl' : 'ltr';
  const docLang = isArabic ? 'ar' : 'en';
  const pageTitle = buildLessonPdfFilename(lesson.title);
  const resourceHref = safeHref(lesson.resourceUrl);
  const dateLabel = generatedAt.toLocaleDateString(isArabic ? 'ar-SA' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const vocabHtml = renderVocabTable(lesson, isArabic);
  const quizzesHtml = renderQuizzesSection(quizzes, isArabic, includeAnswers);
  const gamesHtml = renderGamesSection(games, isArabic);
  const roleplaysHtml = renderRoleplaysSection(roleplays, isArabic);
  const materialsHtml = renderPlaylistMaterialsSection(presets, isArabic, includeAnswers);

  const notesHtml =
    lesson.bodyEn || lesson.bodyAr
      ? `
    <section class="section">
      <h2>${isArabic ? 'الشرح والملاحظات' : 'Lesson Notes'}</h2>
      <div class="notes-grid${lesson.bodyEn && lesson.bodyAr ? ' two-col' : ''}">
        ${
          lesson.bodyEn
            ? `<div class="note-box" dir="ltr">
                <h3>English Notes</h3>
                <p class="pre">${escapeHtml(lesson.bodyEn)}</p>
              </div>`
            : ''
        }
        ${
          lesson.bodyAr
            ? `<div class="note-box ar-box" dir="rtl">
                <h3>الشرح بالعربية</h3>
                <p class="pre">${escapeHtml(lesson.bodyAr)}</p>
              </div>`
            : ''
        }
      </div>
    </section>`
      : '';

  const resourceHtml = resourceHref
    ? `
    <section class="section">
      <h2>${isArabic ? 'المصدر المرفق' : 'External Resource'}</h2>
      <p><a href="${resourceHref}" target="_blank" rel="noopener noreferrer">${escapeHtml(sanitizeLessonResourceUrl(lesson.resourceUrl))}</a></p>
    </section>`
    : '';

  return `<!doctype html>
<html lang="${docLang}" dir="${docDir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <style>
    @page {
      size: A4;
      margin: 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Arabic", "Tajawal", Arial, sans-serif;
      color: #18181b;
      background: #ffffff;
      font-size: 11pt;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 182mm;
      margin: 0 auto;
    }
    .doc-header {
      border-bottom: 2px solid #2563eb;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .eyebrow {
      font-size: 9pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #2563eb;
      margin-bottom: 4px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 20pt;
      line-height: 1.25;
      color: #09090b;
    }
    .summary {
      margin: 6px 0 8px;
      color: #3f3f46;
      font-size: 10.5pt;
    }
    .header-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 9pt;
      color: #52525b;
    }
    .chip {
      display: inline-block;
      padding: 1px 7px;
      border: 1px solid #d4d4d8;
      border-radius: 999px;
      font-size: 8.5pt;
      background: #f4f4f5;
      color: #27272a;
      vertical-align: middle;
    }
    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 6px 0;
    }
    .section {
      margin: 16px 0;
    }
    h2 {
      font-size: 13pt;
      margin: 0 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #e4e4e7;
      color: #1e3a8a;
      break-after: avoid;
    }
    h3 {
      font-size: 11pt;
      margin: 0;
      color: #18181b;
    }
    h4 {
      font-size: 10.5pt;
      margin: 2px 0 4px;
    }
    .subhead {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
      break-after: avoid;
    }
    .subsection {
      margin-bottom: 12px;
    }
    .meta, .muted {
      color: #52525b;
      font-size: 9pt;
    }
    .notes-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .notes-grid.two-col {
      grid-template-columns: 1fr 1fr;
    }
    .note-box {
      border: 1px solid #e4e4e7;
      background: #fafafa;
      border-radius: 8px;
      padding: 10px 12px;
      break-inside: avoid;
    }
    .note-box h3 {
      font-size: 9.5pt;
      color: #52525b;
      margin-bottom: 6px;
    }
    .pre {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10pt;
      margin-top: 6px;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
    }
    th, td {
      border: 1px solid #d4d4d8;
      padding: 6px 8px;
      text-align: start;
      vertical-align: top;
      overflow-wrap: anywhere;
    }
    th {
      background: #eff6ff;
      color: #1e3a8a;
      font-weight: 700;
      font-size: 9.5pt;
    }
    td.num, th.num {
      width: 30px;
      text-align: center;
      color: #52525b;
    }
    td.term {
      font-weight: 700;
    }
    td.ar {
      font-weight: 600;
      color: #1e40af;
    }
    td.example {
      font-style: italic;
      color: #3f3f46;
    }
    .card-block, .slide-card {
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 9px 11px;
      margin-bottom: 8px;
      background: #ffffff;
      break-inside: avoid;
    }
    .slide-meta {
      font-size: 8.5pt;
      font-weight: 700;
      color: #2563eb;
      margin-bottom: 2px;
    }
    .q-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
    }
    ul.opts, ul.bullets, ul.links {
      margin: 4px 0 0;
      padding-inline-start: 18px;
    }
    ul.opts {
      list-style: none;
      padding-inline-start: 0;
    }
    ul.opts li {
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding: 2px 6px;
      border-radius: 5px;
    }
    ul.opts li.opt-correct {
      background: #ecfdf5;
      color: #065f46;
      font-weight: 600;
    }
    .opt-key {
      font-weight: 700;
      color: #52525b;
      min-width: 16px;
    }
    .ans-tag {
      font-size: 8.5pt;
      color: #047857;
      margin-inline-start: auto;
    }
    .answer-note, .tip-note, .ar-note {
      margin: 6px 0 0;
      font-size: 9.5pt;
      padding: 5px 8px;
      border-radius: 6px;
      background: #f4f4f5;
    }
    .script-line {
      margin: 4px 0;
      font-size: 10pt;
    }
    .media-box {
      margin: 6px 0;
      break-inside: avoid;
    }
    .media-box img {
      max-width: 100%;
      max-height: 220px;
      border-radius: 6px;
      border: 1px solid #e4e4e7;
    }
    figcaption {
      font-size: 8.5pt;
      color: #52525b;
      margin-top: 3px;
    }
    a {
      color: #2563eb;
      text-decoration: underline;
      word-break: break-all;
    }
    .doc-footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e4e4e7;
      font-size: 8.5pt;
      color: #71717a;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
    }
    @media (max-width: 600px) {
      .notes-grid.two-col { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="doc-header">
      <div class="eyebrow">${escapeHtml(chamberTitle || 'LingoClub Studio')}</div>
      <h1 dir="auto">${escapeHtml(lesson.title)}</h1>
      ${lesson.summary ? `<p class="summary" dir="auto">${escapeHtml(lesson.summary)}</p>` : ''}
      <div class="header-meta">
        <span class="chip">${lesson.status === 'DRAFT' ? (isArabic ? 'مسودة' : 'Draft') : (isArabic ? 'منشور' : 'Published')}</span>
        <span class="chip">${(lesson.vocab || []).length} ${isArabic ? 'مفردة' : 'vocab'}</span>
        ${quizzes.length > 0 ? `<span class="chip">${quizzes.length} ${isArabic ? 'اختبار' : quizzes.length === 1 ? 'quiz' : 'quizzes'}</span>` : ''}
        ${games.length > 0 ? `<span class="chip">${games.length} ${isArabic ? 'ألعاب' : games.length === 1 ? 'game' : 'games'}</span>` : ''}
        ${includeAnswers ? `<span class="chip">${isArabic ? 'نسخة المعلم (مع الإجابات)' : 'Tutor Copy (with Answer Key)'}</span>` : ''}
        <span>${isArabic ? 'تاريخ التصدير:' : 'Exported:'} ${escapeHtml(dateLabel)}</span>
      </div>
    </header>

    ${notesHtml}
    ${vocabHtml}
    ${materialsHtml}
    ${quizzesHtml}
    ${gamesHtml}
    ${roleplaysHtml}
    ${resourceHtml}

    <footer class="doc-footer">
      <span>${escapeHtml(chamberTitle || 'LingoClub Studio')}</span>
      <span>${isArabic ? 'ملف مراجعة درس' : 'Lesson Review Sheet'} · ${escapeHtml(dateLabel)}</span>
    </footer>
  </main>
</body>
</html>`;
}

/**
 * Triggers the browser's Save-as-PDF print dialog with a fully escaped,
 * RTL/LTR-ready HTML document rendered in a hidden same-origin iframe.
 * Falls back to downloading a standalone printable HTML file if printing is blocked.
 */
export function exportLessonAsPdf(input: LessonPdfExportInput): 'PRINT' | 'DOWNLOAD' {
  const html = buildLessonReviewHtml(input);
  const fileBase = buildLessonPdfFilename(input.lesson.title);

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return 'DOWNLOAD';
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;
    if (!frameDoc || !frameWin) {
      iframe.remove();
      throw new Error('Print frame unavailable');
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove();
      }, 1500);
    };

    const runPrint = () => {
      try {
        frameWin.focus();
        frameWin.print();
      } catch {
        // Ignore; fallback handled outside if synchronous throw occurs.
      } finally {
        cleanup();
      }
    };

    window.setTimeout(runPrint, 180);
    return 'PRINT';
  } catch {
    try {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileBase}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // No-op if download is also blocked.
    }
    return 'DOWNLOAD';
  }
}
