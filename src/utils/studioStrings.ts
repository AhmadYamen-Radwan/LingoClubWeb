import { AppLanguage } from './i18n';

export function getStudioCopy(language: AppLanguage) {
  const ar = language === 'ar';

  return {
    cards: {
      newDeckBtn: ar ? '+ مجموعة جديدة' : '+ New Deck',
      cancelBtn: ar ? 'إلغاء' : 'Cancel',
      createDeckTitle: ar ? 'إنشاء مجموعة بطاقات مخصصة' : 'Create Custom Flashcard Deck',
      deckTitlePlaceholder: ar ? 'اسم المجموعة (مثلاً: مفردات السفر)' : 'Deck title (e.g. Medical Clinic Verbs)',
      deckLevelAria: ar ? 'مستوى المجموعة' : 'Custom deck CEFR level',
      deckCardsPlaceholder: ar ? 'المصطلح | المعنى بالعربي | مثال' : 'Term | Arabic meaning | Example sentence',
      saveDeckBtn: ar ? 'حفظ المجموعة' : 'Save Custom Deck',
      deckValidationErr: ar
        ? 'أضف اسماً وسطراً واحداً على الأقل بصيغة: مصطلح | معنى | مثال'
        : 'Add a title and at least one "Term | Meaning | Example" line.',
      deleteDeckBtn: ar ? 'حذف المجموعة' : 'Delete Deck',
      smartQueueLabel: ar ? 'طابور المراجعة الذكي' : 'Smart SRS Queue',
      mistakeBankLabel: ar ? 'بنك الأخطاء' : 'Mistake Bank',
      weeklyLearnedLabel: ar ? 'كلمات الأسبوع المتعلَّمة' : 'Weekly Learned',
      allDueOnly: (due: number, total: number) =>
        ar ? `المستحق (${due}/${total})` : `Due (${due}/${total})`,
      cardCounter: (idx: number, total: number) =>
        ar ? `بطاقة ${idx} / ${total}` : `Card ${idx} / ${total}`,
      boxLabel: (box: number) => (ar ? `الصندوق ${box}/5` : `Box ${box}/5`),
      dueNow: ar ? 'مستحقة الآن' : 'Due Now',
      dueIn: (label: string) => (ar ? `خلال ${label}` : `In ${label}`),
      modeFlip: ar ? 'قلب البطاقة' : 'Flip',
      modeType: ar ? 'اختبار الكتابة' : 'Type Recall',
      modeAudio: ar ? 'استماع فقط' : 'Audio-Only',
      modeMatch: ar ? 'تحدي السرعة' : 'Speed Match',
      reverseDirEnAr: ar ? 'EN → AR' : 'EN → AR',
      reverseDirArEn: ar ? 'AR → EN' : 'AR → EN',
      tapToFlip: ar ? 'اضغط للقلب أو Space' : 'TAP TO FLIP · SPACE',
      answerSideLabel: ar ? 'المعنى والاستخدام' : 'MEANING & USAGE',
      audioPromptHint: ar ? 'اسمع الكلمة وخمّن المعنى ثم اقلب البطاقة' : 'Listen first, recall the meaning, then flip',
      listenAgainBtn: ar ? 'استمع مجدداً' : 'Listen Again',
      slowListenBtn: ar ? 'بطيء 0.72x' : 'Slow 0.72x',
      typePlaceholderEn: ar ? 'اكتب الكلمة الإنجليزية...' : 'Type the English term...',
      typePlaceholderAr: ar ? 'اكتب المعنى بالعربي...' : 'Type the Arabic meaning...',
      checkAnswerBtn: ar ? 'تحقّق' : 'Check',
      exactMatchMsg: ar ? 'ممتاز! إجابة مطابقة تماماً.' : 'Spot on! Exact match.',
      closeMatchMsg: ar ? 'قريبة جداً ومقبولة!' : 'Close enough — nice recall!',
      retryMatchMsg: (expected: string) =>
        ar ? `الإجابة الصحيحة: ${expected}` : `Expected answer: ${expected}`,
      ratePrompt: ar ? 'كيف كان تذكّرك؟' : 'How well did you remember?',
      rateAgain: ar ? 'أعدها' : 'Again',
      rateHard: ar ? 'صعبة' : 'Hard',
      rateGood: ar ? 'جيدة' : 'Good',
      rateEasy: ar ? 'سهلة' : 'Easy',
      prevBtn: ar ? 'السابقة' : 'Prev',
      nextBtn: ar ? 'التالية' : 'Next',
      emptyQueueTitle: ar ? 'لا توجد بطاقات مستحقة الآن!' : 'All caught up on due cards!',
      emptyQueueHint: ar
        ? 'اضغط لعرض كل البطاقات أو جرّب تحدي السرعة للمراجعة السريعة.'
        : 'Switch off Due Only to review ahead, or launch Speed Match.',
      showAllBtn: ar ? 'عرض الكل' : 'Show All Cards',
      summaryDue: ar ? 'مستحق الآن' : 'Due Now',
      summaryMastered: ar ? 'متقن' : 'Mastered',
      summaryLearning: ar ? 'قيد التعلّم' : 'Learning',
      summaryNew: ar ? 'جديد' : 'New',
      shortcutHint: ar
        ? 'اختصارات: Space للقلب · 1-4 للتقييم · الأسهم للتنقّل'
        : 'Shortcuts: Space to flip · 1-4 to rate · ←/→ to move',
      speedMatchTitle: ar ? 'تحدي التوصيل' : 'Speed Match',
      speedMatchSubtitle: ar
        ? 'طابق الكلمات بمعانيها بسرعة.'
        : 'Match each term to its meaning.',
      speedMatchDone: (secs: number, misses: number) =>
        ar
          ? `أحسنت! أنهيت التحدي خلال ${secs} ثانية (${misses} أخطاء) · +40 XP`
          : `Cleared in ${secs}s with ${misses} misses · +40 XP`,
      speedMatchReplay: ar ? 'جولة جديدة' : 'Play Again',
      speedMatchTime: ar ? 'الوقت' : 'Time',
      speedMatchPairs: ar ? 'الأزواج' : 'Pairs',
      speedMatchMisses: ar ? 'الأخطاء' : 'Misses',
      mistakeResolvedToast: ar ? 'تم إتقان الخطأ وإزالته من بنك الأخطاء!' : 'Mistake mastered and cleared!',
    },
    audiobooks: {
      storyLibraryAria: ar ? 'أدوات مكتبة القصص' : 'Story library controls',
      chooseStoryLabel: ar ? 'اختر قصة' : 'Choose story',
      chaptersLabel: (n: number) => (ar ? `${n} فصول` : `${n} chapters`),
      completedRatio: (done: number, total: number) =>
        ar ? `${done}/${total} مكتمل` : `${done}/${total} completed`,
      narratedBy: (name: string) =>
        ar ? `بصوت ${name}` : `Narrated by ${name}`,
      chapterShort: (n: number, title: string) =>
        ar ? `فصل ${n}: ${title}` : `Ch ${n}: ${title}`,
      stopReading: ar ? 'إيقاف القراءة' : 'Stop Reading',
      listenChapter: ar ? 'استمع للفصل' : 'Listen Chapter',
      arabicOn: ar ? 'العربية: ظاهرة' : 'Arabic On',
      arabicOff: ar ? 'العربية: مخفية' : 'Arabic Off',
      shadowSlowBtn: ar ? 'ترديد بطيء 0.72x' : 'Shadow 0.72x',
      chapterProgress: (idx: number, total: number, title: string) =>
        ar ? `الفصل ${idx} من ${total}: ${title}` : `Chapter ${idx} of ${total}: ${title}`,
      readMeta: (min: number, sections: number) =>
        ar ? `~${min} د قراءة · ${sections} فقرات` : `~${min} min read · ${sections} sections`,
      paragraphLabel: (n: number) => (ar ? `الفقرة ${n}` : `Paragraph ${n}`),
      keyWordsLabel: ar ? 'كلمات مفتاحية' : 'Key words',
      saveVocabBtn: ar ? 'حفظ الكلمات للبطاقات' : 'Save Vocab to Cards',
      vocabSavedToast: (count: number) =>
        ar ? `تم حفظ ${count} كلمة في مجموعة بطاقات جديدة!` : `Saved ${count} words to a new flashcard deck!`,
      noVocabToast: ar ? 'لا توجد كلمات مفتاحية في هذا الفصل.' : 'No key vocabulary tags in this chapter.',
      discussionTitle: ar ? 'سؤال النقاش الجماعي' : 'CLUB DISCUSSION PROMPT',
      prevChapterBtn: ar ? 'الفصل السابق' : 'Previous Chapter',
      nextChapterBtn: ar ? 'الفصل التالي' : 'Next Chapter',
      completedBtn: ar ? 'الفصل مكتمل' : 'Chapter Completed',
      completeBtn: ar ? 'إنهاء الفصل (+55 XP)' : 'Complete Chapter (+55 XP)',
      alreadyCompletedToast: ar
        ? 'مكتمل مسبقاً — لا تُكرر النقاط.'
        : 'Already completed — XP counted once.',
      finishedToast: ar ? 'اكتمل الفصل! +55 XP' : 'Chapter finished! +55 XP',
      challengeTitle: ar ? 'اختبار الفهم' : 'Comprehension Check',
      challengeSubtitle: ar
        ? 'أسئلة سريعة من الفصل (+35 XP).'
        : 'Quick questions from this chapter (+35 XP).',
      startChallengeBtn: ar ? 'ابدأ التحدي' : 'Start Challenge',
      hideChallengeBtn: ar ? 'إخفاء التحدي' : 'Hide Challenge',
      challengeScore: (score: number, total: number) =>
        ar ? `النتيجة: ${score} / ${total}` : `Score: ${score} / ${total}`,
      challengePassedToast: (score: number, total: number) =>
        ar ? `ممتاز! ${score}/${total} في تحدي الفهم · +35 XP` : `Scored ${score}/${total} on Chapter Challenge! +35 XP`,
      challengeRetryBtn: ar ? 'إعادة التحدي' : 'Retry Challenge',
      nextQuestionBtn: ar ? 'السؤال التالي' : 'Next Question',
      finishChallengeBtn: ar ? 'عرض النتيجة' : 'See Result',
      correctTag: ar ? 'صحيح!' : 'Correct!',
      wrongTag: ar ? 'ليس تماماً' : 'Not quite',
    },
    dictionary: {
      tabBrowse: ar ? 'تصفح القاموس' : 'Browse',
      tabSaved: (n: number) => (ar ? `المحفوظة (${n})` : `Saved (${n})`),
      tabQuiz: ar ? 'اختبار سريع' : 'Speed Quiz',
      wordOfDayTag: ar ? 'كلمة اليوم' : 'WORD OF THE DAY',
      saveBtn: ar ? 'حفظ' : 'Save',
      savedBtn: ar ? 'محفوظة' : 'Saved',
      savedDeckBtn: ar ? 'إنشاء مجموعة بطاقات من المحفوظة' : 'Create Flashcard Deck from Saved',
      savedDeckCreated: (n: number) =>
        ar ? `تم إنشاء مجموعة بطاقات من ${n} كلمة محفوظة!` : `Created a flashcard deck from ${n} saved words!`,
      emptySavedTitle: ar ? 'لا كلمات محفوظة بعد.' : 'No saved words yet.',
      emptySavedHint: ar
        ? 'اضغط حفظ على أي كلمة لإضافتها هنا.'
        : 'Tap Save on any word to collect it here.',
      emptySearch: ar ? 'لا توجد نتائج.' : 'No matches found.',
      quizTitle: ar ? 'اختبار المفردات' : 'Vocab Quiz',
      quizSubtitle: ar
        ? '5 أسئلة سريعة لكسب XP.'
        : '5 quick bilingual questions for XP.',
      quizDirEnAr: ar ? 'إنجليزي → عربي' : 'English → Arabic',
      quizDirArEn: ar ? 'عربي → إنجليزي' : 'Arabic → English',
      quizStartBtn: ar ? 'ابدأ جولة جديدة' : 'Start New Round',
      quizScoreLabel: (score: number, total: number) =>
        ar ? `النتيجة: ${score}/${total}` : `Score: ${score}/${total}`,
      quizQuestionLabel: (n: number, total: number) =>
        ar ? `سؤال ${n} من ${total}` : `Question ${n} of ${total}`,
      quizDoneToast: (xp: number) =>
        ar ? `انتهى التحدي! +${xp} XP` : `Quiz complete! +${xp} XP`,
      pronounceAria: (word: string) =>
        ar ? `استمع لنطق ${word}` : `Pronounce ${word}`,
    },
    lounge: {
      channelsAria: ar ? 'قنوات الدردشة والنوادي' : 'Club chat channels',
      messagesAria: ar ? 'رسائل النادي النشط' : 'Active club messages',
      newClubName: ar ? 'اسم النادي الجديد' : 'New Club Name',
      newClubNamePlaceholder: ar
        ? 'مثال: نادي الألغاز أو Detective Club'
        : 'e.g. Detective Riddles Club or نادي الألغاز',
      clubMottoLabel: ar ? 'الوصف أو الشعار' : 'Topic / Motto',
      clubMottoPlaceholder: ar
        ? 'ألغاز، تحديات يومية، ومحادثة عربية/إنجليزية'
        : 'Crime facts, Roblox Obby & Arabic quizzes',
      clubLevelAria: ar ? 'مستوى النادي' : 'Club CEFR level',
      selectColorAria: (c: string) => (ar ? `اختر لون ${c}` : `Select ${c} color`),
      creatingBtn: ar ? 'جاري الإنشاء...' : 'Creating...',
      createClubBtn: ar ? 'إنشاء قناة النادي' : 'Create Club Channel',
      clubNameTooShort: ar
        ? 'اسم النادي يحتاج حرفين على الأقل.'
        : 'Club name needs at least 2 characters.',
      defaultMotto: ar
        ? 'ألعاب جماعية، اختبارات وملصقات!'
        : 'Party games, quizzes & sticker chat!',
      sendError: ar ? 'تعذّر إرسال الرسالة.' : 'Unable to send message.',
      addClubError: ar ? 'تعذّر إضافة النادي.' : 'Unable to add club.',
      removeClubAria: (name: string) =>
        ar ? `إزالة ${name} من الصالة` : `Remove ${name} from Lounge`,
      hostCardTitle: ar ? 'غرف اللعب الجماعي' : 'Multiplayer Rooms',
      hostCardBody: ar
        ? 'افتح غرفة تحدٍ في المسابقات أو الأركيد.'
        : 'Start a team match in Quiz Clash or Arcade.',
      quizHostBtn: ar ? '⚡ استضافة اختبار' : '⚡ Quiz Host',
      arcadeHostBtn: ar ? '🎮 استضافة أركيد' : '🎮 Arcade Host',
      emptyMessages: ar
        ? 'ابدأ الدردشة أو أرسل ملصقاً.'
        : 'Say hi or send a sticker.',
      hostBadge: ar ? 'مضيف' : 'Host',
      pinAria: ar ? 'تثبيت الرسالة' : 'Pin message',
      unpinAria: ar ? 'إلغاء التثبيت' : 'Unpin message',
      deleteMsgAria: (sender: string) =>
        ar ? `حذف رسالة ${sender}` : `Delete message from ${sender}`,
      stickersAria: ar ? 'فتح ملصقات الدردشة' : 'Open chat stickers',
      chatPlaceholder: (name: string) =>
        ar ? `اكتب في ${name}... (العربية أو English)` : `Write to ${name}... (English or العربية)`,
      chatInputAria: ar ? 'حقل كتابة رسالة النادي' : 'Club chat input',
    },
    translatable: {
      vocabLabel: ar ? 'مفردة' : 'Vocabulary',
      closeAria: ar ? 'إغلاق نافذة القاموس' : 'Close dictionary popup',
      arabicLabel: ar ? 'الترجمة العربية' : 'Arabic Translation',
      contextLabel: ar ? 'السياق:' : 'Context:',
      listenBtn: ar ? '🔊 استمع' : '🔊 Listen',
      doneBtn: ar ? 'تم' : 'Done',
      definitionAria: (word: string) =>
        ar ? `معنى كلمة ${word}` : `Word definition for ${word}`,
    },
    requestAccess: {
      bannerTitle: ar ? 'صلاحية الوصول مرفوضة' : 'Room Permission Denied',
      bannerHint: (code?: string) =>
        code
          ? ar
            ? `الغرفة ${code} مقفلة أو ليس لديك صلاحية الدخول حالياً.`
            : `Room ${code} is locked or requires permission to access.`
          : ar
            ? 'ليس لديك صلاحية كافية لهذه الغرفة حالياً.'
            : 'Missing or insufficient permissions for this quiz room.',
      requestBtn: ar ? 'طلب صلاحية' : 'Request Access',
      dismissBtn: ar ? 'إخفاء' : 'Dismiss',
      modalTitle: ar ? 'طلب صلاحية' : 'Request Access',
      modalSubtitle: ar
        ? 'أدخل رمز الغرفة وملاحظة قصيرة لنسخها وإرسالها للمضيف.'
        : 'Enter the PIN and a brief note to share with the host.',
      pinLabel: ar ? 'رمز الغرفة' : 'Room PIN',
      nameLabel: ar ? 'الاسم' : 'Your Name',
      reasonLabel: ar ? 'ملاحظة (اختياري)' : 'Note (optional)',
      reasonPlaceholder: ar
        ? 'مرحباً، أود الانضمام للجولة.'
        : 'Hi! Please let me join.',
      submitBtn: ar ? 'إنشاء الطلب' : 'Create Request',
      cancelBtn: ar ? 'إلغاء' : 'Cancel',
      closeAria: ar ? 'إغلاق نافذة طلب الصلاحية' : 'Close request access modal',
      pinError: ar
        ? 'أدخل رمزاً من 6 أحرف أو أرقام.'
        : 'Enter a 6-character PIN.',
      nameError: ar ? 'أدخل اسمك أولاً.' : 'Enter your name.',
      successTitle: ar ? 'الطلب جاهز' : 'Request Ready',
      successHint: ar
        ? 'انسخ الرسالة وأرسلها للمضيف.'
        : 'Copy and send this message to the host.',
      copyBtn: ar ? 'نسخ الرسالة' : 'Copy Message',
      copiedBtn: ar ? 'تم النسخ!' : 'Copied!',
      doneBtn: ar ? 'إغلاق' : 'Done',
      recentTitle: ar ? 'طلباتك السابقة على هذا الجهاز' : 'Recent requests on this device',
    },
  };
}
