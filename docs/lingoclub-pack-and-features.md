# LingoClub Documentation — JSON Pack Attributes & Built-In Functionalities

This document mirrors the interactive in-app reference available at **`/docs`** (also reachable via **`/?view=docs`** or **`#/docs`**).

- **Format:** `lingoclub-pack`
- **Version:** `1`
- **File Extension:** `.lingoclub.json`
- **JSON Schema (VS Code autocomplete & validation):** `/schemas/lingoclub-pack.schema.json`
- **Max Pack Size:** `1.5 MB` (`1,500,000` bytes)

---

## 1. Root Pack Envelope

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `$schema` | `string` | No | Optional URI/path | Path or URL to `/schemas/lingoclub-pack.schema.json` for VS Code autocomplete and validation. |
| `format` | `"lingoclub-pack"` | Yes | Must equal `"lingoclub-pack"` | Format identifier. |
| `version` | `1` | Yes | Must equal `1` | Format version number. |
| `kind` | `enum` | Yes | `LESSON \| QUIZ \| PLAYLIST \| BUNDLE` | Pack type. Use `BUNDLE` to combine lessons, quizzes, and playlist items. |
| `title` | `string` | No | `maxLength: 80` (default `"Imported Pack"`) | Human-readable pack title. |
| `exportedAtMs` | `integer` | No | Unix ms timestamp | Optional export timestamp. |
| `lessons` | `lesson[]` | No | `maxItems: 40` | Array of lesson documents. |
| `quizzes` | `quiz[]` | No | `maxItems: 40` | Array of quiz documents. |
| `playlistItems` | `playlistItem[]` | No | `maxItems: 40` | Ordered live classroom playlist items. |

---

## 2. `lesson`

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `title` | `string` | Yes | `maxLength: 100` | Lesson headline. |
| `summary` | `string` | No | `maxLength: 260` | Short card overview. |
| `bodyEn` | `string` | No | Schema `12000` / runtime truncates to `8000` | English lesson body. |
| `bodyAr` | `string` | No | Schema `12000` / runtime truncates to `8000` | Arabic lesson body (RTL). |
| `vocab` | `vocabItem[]` | No | Schema `60` / runtime caps at `40` | Vocabulary list powering audio cards & instant games. |
| `resourceUrl` | `string` | No | `http://` or `https://` (`max 500`) | External link to slides, PDF, or audio (unsafe schemes stripped). |
| `boardSnapshotJson` | `string` | No | `maxLength: 120000` | Optional saved whiteboard snapshot JSON. |
| `status` | `enum` | No | `DRAFT \| PUBLISHED` (default `"DRAFT"`) | Visibility state. |

### `vocabItem`

| Attribute | Type | Required | Constraints | Description |
| --- | --- | :---: | --- | --- |
| `term` | `string` | Yes | `maxLength: 80` | Target word or phrase. |
| `meaningAr` | `string` | No | `maxLength: 120` | Arabic meaning/translation. |
| `example` | `string` | No | `maxLength: 200` | Optional context sentence. |

---

## 3. `quiz`

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `title` | `string` | Yes | `maxLength: 80` | Quiz title. |
| `topic` | `string` | No | `maxLength: 60` | Optional topic label. |
| `cefrLevel` | `enum` | No | Schema `A1–C2` / runtime clamps to `A1–B2` (default `"A2"`) | Difficulty label for English quizzes. |
| `language` | `enum` | No | `EN \| AR` (default `"EN"`) | Primary quiz language & direction. |
| `dueDateKey` | `string` | No | `YYYY-MM-DD` (`max 10`) | Optional due date. |
| `maxAttempts` | `integer` | No | `1–20` (default `3`) | Max student attempts. |
| `linkedLessonId` | `string` | No | `maxLength: 128` | Optional linked chamber lesson ID. |
| `status` | `enum` | No | `DRAFT \| PUBLISHED` (default `"DRAFT"`) | Publication state. |
| `shareStudentAnswers` | `boolean` | No | Default `false` | Allows students to see peers' responses in live turn quizzes when `true`. |
| `questions` | `quizQuestion[]` | Yes | `minItems: 1`, `maxItems: 60` | Ordered questions and slides. |

### `quizQuestion`

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `type` | `enum` | No | `MULTIPLE_CHOICE \| TRUE_FALSE \| TYPE_ANSWER \| POLL \| SLIDE` | Question or slide format (default `MULTIPLE_CHOICE`). |
| `prompt` | `string` | Yes | `maxLength: 400` | Question prompt or slide headline. |
| `options` | `string[]` | No | `maxItems: 12`, item `maxLength: 200` | Answer choices (`TRUE_FALSE` defaults to `["True","False"]`). |
| `correctIndex` | `integer` | No | `minimum: 0` (default `0`) | Zero-based correct choice index. |
| `correctIndices` | `integer[]` | No | 0-based indices | Multi-select correct indices for `MULTIPLE_CHOICE`. |
| `maxSelections` | `integer` | No | `1..options.length` | Max selectable choices on `MULTIPLE_CHOICE` / `POLL`. |
| `acceptedAnswers` | `string[]` | No | `maxItems: 12`, item `maxLength: 120` | Case-insensitive accepted answers for `TYPE_ANSWER`. |
| `timeLimitSec` | `integer` | No | `5–300` | Optional timer per question. |
| `tip` | `string` | No | `maxLength: 300` | Optional hint or explanation. |
| `slideSubtitle` | `string` | No | `maxLength: 200` | Subtitle on `SLIDE` items. |
| `slideLayout` | `enum` | No | `SPOTLIGHT \| KEY_TAKEAWAY \| VOCAB_CARD \| QUOTE` | Visual layout for `SLIDE` items. |
| `bullets` | `string[]` | No | `maxItems: 10`, item `maxLength: 220` | Bullet lines on `SLIDE` items. |
| `slideEmoji` | `string` | No | `maxLength: 12` | Optional emoji badge. |
| `slideAccent` | `enum` | No | `INDIGO \| MINT \| AMBER \| CORAL` | Accent color theme. |
| `slideArabicNote` | `string` | No | `maxLength: 600` | Optional Arabic helper note (RTL). |
| `imageUrl` | `string` | No | `https://`, `http://`, or `/path` (`max 1000`) | Optional image URL. |
| `imageCaption` | `string` | No | `maxLength: 180` | Optional caption beneath image. |

---

## 4. `playlistItem`

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `id` | `string` | No | `maxLength: 64` (`[a-zA-Z0-9_-]`) | Optional unique item ID (auto-regenerated on import when requested). |
| `kind` | `enum` | Yes | `TRANSCRIPT \| QUIZ \| SPEAKING \| NOTE \| ROLEPLAY \| GAME \| SLIDES \| MEDIA` | Item category. |
| `title` | `string` | Yes | `maxLength: 100` | Item headline. |
| `speaker` | `string` | No | `maxLength: 48` | Speaker label for `TRANSCRIPT`. |
| `body` | `string` | No | `maxLength: 8000` | Transcript text, note body, or speaking instructions. |
| `refId` | `string` | No | `maxLength: 128` (`[a-zA-Z0-9_-]`) | Optional reference to chamber quiz/roleplay/game ID. |
| `imageUrl` | `string` | No | `https://`, `http://`, or `/path` (`max 1000`) | Inline image URL. |
| `mediaCaption` | `string` | No | `maxLength: 200` | Caption under image. |
| `attachments` | `attachment[]` | No | `maxItems: 12` | External resource chips. |
| `slides` | `playlistSlide[]` | No | `maxItems: 30` | Inline navigable slide deck. |
| `visibleToStudents` | `boolean` | No | Default `false` | Controls student visibility before live reveal. |
| `speakingAccess` | `enum` | No | `APPROVED_ONLY \| OPEN` (default `"APPROVED_ONLY"`) | Mic gate for `SPEAKING` items. |
| `order` | `integer` | No | `minimum: 0` | Sort order (re-indexed sequentially on import). |

### `attachment`

| Attribute | Type | Required | Constraints / Default | Description |
| --- | --- | :---: | --- | --- |
| `label` | `string` | Yes | `maxLength: 80` (default `"Material"`) | Button label. |
| `url` | `string` | Yes | `https://`, `http://`, or `/path` (`max 1000`) | Safe resource URL. |
| `type` | `enum` | No | `SLIDES \| PDF \| AUDIO \| VIDEO \| IMAGE \| DOC \| LINK \| FILE` (default `"LINK"`) | Attachment icon/category. |

### `playlistSlide`

| Attribute | Type | Required | Constraints | Description |
| --- | --- | :---: | --- | --- |
| `title` | `string` | No | `maxLength: 120` | Slide title. |
| `subtitle` | `string` | No | `maxLength: 180` | Secondary heading. |
| `body` | `string` | No | `maxLength: 4000` | Main paragraph body. |
| `bullets` | `string[]` | No | `maxItems: 10`, item `maxLength: 220` | Bullet points. |
| `arabicNote` | `string` | No | `maxLength: 800` | Arabic note (RTL). |
| `imageUrl` | `string` | No | `https://`, `http://`, or `/path` (`max 1000`) | Slide image URL. |
| `imageCaption` | `string` | No | `maxLength: 180` | Caption under image. |
| `notes` | `string` | No | `maxLength: 1500` | Tutor-only speaker notes (hidden from students). |
| `layout` | `enum` | No | `SPOTLIGHT \| KEY_TAKEAWAY \| VOCAB_CARD \| QUOTE` | Visual layout template. |
| `accent` | `enum` | No | `INDIGO \| MINT \| AMBER \| CORAL` | Accent color theme. |
| `emoji` | `string` | No | `maxLength: 12` | Optional emoji emblem. |

---

## 5. Built-In Functionalities

### Tutor Chamber & Onboarding
- **QR Code Join & Projector Mode**: Generates scannable QR codes encoding `/?view=tutor&join=CODE` with Copy Code, Copy Link, 1024px PNG download, and Projector View inside the chamber header, overview invite card, hub cards, and live stage host bar.
- **Approval-Gated Roster**: 6-character unambiguous codes (no `O/0/I/1`), roles (`TUTOR`, `CO_HOST`, `STUDENT`), pending queue, promote/demote, and pending join code persistence through Google sign-in.
- **Student Records & Auto Attendance**: Status tags (`NEW`, `ON_TRACK`, `STAR`, `NEEDS_SUPPORT`), tutor notes, quiz averages, lesson progress, assigned roleplay roles, and automatic attendance increments when ending live sessions.
- **Pack IO & Validator**: Live checks for Size, JSON syntax, Format, Version, and Content; strips unsafe URLs with warnings; supports Draft-only imports and starter templates.
- **AI Starter Pack Builder**: Generates draft bilingual Lesson + Quiz + Game packs for a topic and level.

### Live Classroom Stage
- **Multi-Page Whiteboard**: Up to 12 pages (`1200×700`), pen, highlighter, eraser, line, arrow, rect, ellipse, text, laser pointer, undo/redo, lesson card backgrounds, handwriting-to-text, PNG export.
- **Audio & Turn Controls**: Agora voice rooms (10+ learners), Raise Hand queue, Call Next, Mute All, Open Mic, Push-to-Talk, Listen-Only fallback, network diagnostics.
- **Live Activities**: Turn-based quizzes (`shareStudentAnswers` toggle), roleplays with assignments & plot twists, live vocabulary races, quick polls, synced timers, floating emoji reactions, playlist spotlight, unknown words capture, and after-class recap with homework.

### Built-In Roleplay Templates
- `tpl_ar_damascus_cafe` (`AR`): في المقهى الدمشقي
- `tpl_ar_job_interview` (`AR`): مقابلة عمل بالعربية
- `tpl_en_airport_checkin` (`EN`): Airport Check-In Desk
- `tpl_bi_doctor_visit` (`BILINGUAL`): Doctor Visit · زيارة الطبيب

### Built-In Chamber Games
- `VOCAB_MATCH` — Pair Match
- `WORD_SCRAMBLE` — Word Scramble
- `SPEED_BLITZ` — Speed Blitz
- `MISSING_WORD` — Missing Word

### Standalone Learning Studios
- Quiz Clash (`?view=quiz`), Interactive Arcade (`?view=arcade`: Chess, Uno, Tarneeb & party mini-games), Weekly 200-Word Quest & SRS (`?view=curriculum`), Bilingual Stories (`?view=audiobooks`), Word Forge Puzzles (`?view=puzzles`), Flashcard Studio (`?view=cards`), Taboo & Charades (`?view=guessing`), Roleplay Stage (`?view=roleplay`), Speaking Clash (`?view=speaking`), 18.5K Bilingual Dictionary (`?view=dictionary`), and Club Lounge (`?view=chat`).

### Live Stage Keyboard Shortcuts
- **All users:** `M` mute/unmute, `F` focus mode (`Esc` exits), `?` shortcuts dialog
- **Hosts only:** `B` board visibility, `P` quick poll, `T` timer, `Q` quiz picker, `R` roleplay picker, `G` live game picker, `Alt+← / →` step playlist spotlight

### URL Paths & Deep Links
- `/docs` (or `/?view=docs` or `#/docs`) — **Tutor-only** interactive documentation reference (blocked for Students, Hobbyists, and signed-out visitors)
- `/schemas/lingoclub-pack.schema.json` — Draft-07 JSON Schema
- `/?view=tutor&join=ABCDEF` — Direct chamber invite link (encoded in QR codes)
- `/?autostart=1` — Opens Home directly

### Account Roles, Quick Dock, Choice Limits & iPhone Fixes
- **Account Roles (`TUTOR` | `STUDENT` | `HOBBYIST`)**:
  - `TUTOR`: Full access including Create Chamber, live teaching tools, and Docs.
  - `STUDENT`: Can join tutor chambers (code/QR), participate in live sessions, and play Arcade & quizzes — cannot create chambers or access Docs.
  - `HOBBYIST`: Full access to Arcade, quizzes, public rooms, dictionary, flashcards, audiobooks, and speaking drills without teaching clutter.
  - **Legacy Chamber Migration**: Existing chambers remain intact. Accounts owning/managing a chamber (`TUTOR`/`CO_HOST`) are automatically assigned `TUTOR`; enrolled accounts (`APPROVED`/`PENDING`) are automatically assigned `STUDENT`. Brand-new accounts with no chamber ties pick a role on first sign-in and can switch anytime in Profile.
- **Zero-Reload Join-Request Sync**: Global real-time listeners watch every managed chamber across the Hub, navigation badges, and inside the Live Classroom Stage with toast alerts and 1-tap Approve/Decline.
- **Pinned Live Quick-Access Dock**: Persistent floating bar above the mobile bottom navigation and along the bottom edge on laptop providing instant Raise Hand, Playlist drawer, Chat drawer (with unread badge), Reactions tray, and Tutor-only Requests drawer.
- **Multi-Select Choice Limits (`maxSelections`)**: Both turn-based live quizzes and Quick Polls let tutors cap how many choices each student can pick, enforced server-side on Express/ws and Cloudflare Durable Objects.
- **iPhone Audio & Reliability**: Pronunciation routes through iOS-safe `ttsSpeaker` with stuck-queue recovery (`resume()` before `speak()` and 60ms cancel delay), `persistentSingleTabManager` prevents Safari multi-tab IndexedDB stalls, `pageshow` listeners trigger instant resync after backgrounding, `16px` mobile inputs prevent Safari auto-zoom, and Home Screen standalone PWA users receive a helpful dictation tip when WebKit disables `SpeechRecognition`.

