import { CefrLevel } from '../types';

export type VoiceTrainingCategory = 'PHONICS' | 'FLUENCY' | 'CLARITY';
export type VoiceWordMatchStatus = 'MATCHED' | 'CLOSE' | 'MISSED' | 'PENDING';

export interface VoiceTrainingDrill {
  id: string;
  title: string;
  arTitle: string;
  category: VoiceTrainingCategory;
  cefrLevel: CefrLevel;
  targetPhrase: string;
  ipa: string;
  arabicMeaning: string;
  focusSounds: string[];
  coachNote: string;
  arCoachNote: string;
  isCustom?: boolean;
}

export interface VoiceWordFeedback {
  index: number;
  targetWord: string;
  status: VoiceWordMatchStatus;
  similarityPct: number;
  heardAs: string | null;
}

export interface VoiceAttemptEvaluation {
  accuracyPct: number;
  pronunciationScore: number;
  confidencePct: number | null;
  matchedCount: number;
  closeCount: number;
  missedCount: number;
  totalWords: number;
  passed: boolean;
  stars: 1 | 2 | 3;
  xpEarned: number;
  wordResults: VoiceWordFeedback[];
  feedbackSummary: string;
  coachTip: string;
}

export interface VoiceAttemptRecord {
  drillId: string;
  accuracyPct: number;
  passed: boolean;
  xpEarned: number;
  wordsCount: number;
}

export interface VoiceSessionSummary {
  attemptsCount: number;
  passedCount: number;
  averageAccuracyPct: number;
  totalXpEarned: number;
  totalWordsPracticed: number;
  bestAccuracyByDrill: Record<string, number>;
}

export const VOICE_RATE_STORAGE_KEY = 'lingoclub_voice_rate_v1';
export const VOICE_PENDING_DRILL_STORAGE_KEY = 'lingoclub_voice_pending_drill_v1';

export const VOICE_SPEED_PRESETS: Array<{ rate: number; label: string; arLabel: string; icon: string }> = [
  { rate: 0.72, label: '0.72x Slow', arLabel: '0.72x بطيء', icon: '🐢' },
  { rate: 0.9, label: '0.90x Coach', arLabel: '0.90x مدرّب', icon: '🎙️' },
  { rate: 1.05, label: '1.05x Natural', arLabel: '1.05x طبيعي', icon: '⚡' },
];

export const VOICE_TRAINING_DRILLS: VoiceTrainingDrill[] = [
  {
    id: 'vt_a1_th_sound',
    title: 'Soft TH Clarity',
    arTitle: 'نطق صوت TH الصحيح',
    category: 'PHONICS',
    cefrLevel: CefrLevel.A1,
    targetPhrase: 'Thank you for thinking through this with me.',
    ipa: '/θæŋk juː fɔːr ˈθɪŋkɪŋ θruː ðɪs wɪð miː/',
    arabicMeaning: 'شكراً لتفكيرك بهذا الأمر معي.',
    focusSounds: ['θ (th)', 'ð (th)'],
    coachNote: 'Place your tongue tip gently between your front teeth — never swap TH for S or Z.',
    arCoachNote: 'ضع طرف لسانك بلطف بين أسنانك الأمامية — احرص على ألا تبدّل صوت TH بحرف S أو Z.',
  },
  {
    id: 'vt_a1_p_vs_b',
    title: 'Crisp P vs. B Burst',
    arTitle: 'التمييز بين حرفي P و B',
    category: 'PHONICS',
    cefrLevel: CefrLevel.A1,
    targetPhrase: 'Please pack a blue pen and paper in your bag.',
    ipa: '/pliːz pæk ə bluː pɛn ænd ˈpeɪpər ɪn jʊr bæɡ/',
    arabicMeaning: 'من فضلك ضع قلماً أزرق وورقاً في حقيبتك.',
    focusSounds: ['p (air puff)', 'b (voiced)'],
    coachNote: 'Push a clear puff of air out on Please, pack, pen, and paper so they never sound like B.',
    arCoachNote: 'أخرج دفقاً خفيفاً وواضحاً من الهواء عند نطق Please و pack و pen و paper حتى لا تُسمع مثل حرف B.',
  },
  {
    id: 'vt_a1_cafe_order',
    title: 'Warm Café Request',
    arTitle: 'طلب لطيف في المقهى',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.A1,
    targetPhrase: 'Could I have a warm cup of tea and fresh bread?',
    ipa: '/kʊd aɪ hæv ə wɔːrm kʌp əv tiː ænd frɛʃ brɛd/',
    arabicMeaning: 'هل يمكنني الحصول على كوب شاي دافئ وخبز طازج؟',
    focusSounds: ['Could I (linking)', 'fresh'],
    coachNote: 'Link "Could I" smoothly together like "cou-dai" and crisp up the final -sh in fresh.',
    arCoachNote: 'اربط بين Could I بسلاسة ووضّح صوت sh في نهاية كلمة fresh.',
  },
  {
    id: 'vt_a1_directions',
    title: 'Polite Street Directions',
    arTitle: 'السؤال عن الطريق بأدب',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.A1,
    targetPhrase: 'Excuse me, how do I reach the central train station?',
    ipa: '/ɪkˈskjuːz miː haʊ duː aɪ riːtʃ ðə ˈsɛntrəl treɪn ˈsteɪʃən/',
    arabicMeaning: 'عذراً، كيف يمكنني الوصول إلى محطة القطار المركزية؟',
    focusSounds: ['tʃ (reach)', 'ʃ (station)'],
    coachNote: 'Give "Excuse me" a rising friendly tone and land firmly on the stress of STA-tion.',
    arCoachNote: 'انطق Excuse me بنبرة ودودة وركّز التشديد على المقطع الأول من STA-tion.',
  },
  {
    id: 'vt_a2_v_vs_f',
    title: 'Vibrant V vs. F Contrast',
    arTitle: 'الفرق بين صوت V و F',
    category: 'PHONICS',
    cefrLevel: CefrLevel.A2,
    targetPhrase: 'Five friendly visitors arrived very fast this evening.',
    ipa: '/faɪv ˈfrɛndli ˈvɪzɪtərz əˈraɪvd ˈvɛri fæst ðɪs ˈiːvnɪŋ/',
    arabicMeaning: 'وصل خمسة زوّار ودودين بسرعة كبيرة هذا المساء.',
    focusSounds: ['v (buzzing lip)', 'f (soft air)'],
    coachNote: 'Touch your top teeth to your bottom lip and feel your throat vibrate on Five, visitors, very, evening.',
    arCoachNote: 'لامس أسنانك العلوية شفتك السفلية واشعر باهتزاز الحنجرة عند نطق V في visitors و very و evening.',
  },
  {
    id: 'vt_a2_schedule',
    title: 'Daily Work Check-In',
    arTitle: 'متابعة جدول العمل اليومي',
    category: 'CLARITY',
    cefrLevel: CefrLevel.A2,
    targetPhrase: 'Let us check our morning schedule before the meeting starts.',
    ipa: '/lɛt ʌs tʃɛk ˈaʊər ˈmɔːrnɪŋ ˈskɛdʒuːl bɪˈfɔːr ðə ˈmiːtɪŋ stɑːrts/',
    arabicMeaning: 'لنراجع جدول الصباح قبل أن يبدأ الاجتماع.',
    focusSounds: ['sk (schedule)', 'r (morning)'],
    coachNote: 'Pronounce "schedule" cleanly as SKED-jool (US) or SHED-yool (UK) and keep both syllables crisp.',
    arCoachNote: 'انطق كلمة schedule بوضوح SKED-jool وحافظ على وضوح كل مقاطعها دون اختصار الحروف.',
  },
  {
    id: 'vt_a2_comfortable',
    title: 'Silent Syllable Trap',
    arTitle: 'تجنّب المقاطع الصامتة الخادعة',
    category: 'CLARITY',
    cefrLevel: CefrLevel.A2,
    targetPhrase: 'The quiet library chair feels remarkably comfortable today.',
    ipa: '/ðə ˈkwaɪət ˈlaɪbrɛri tʃɛr fiːlz rɪˈmɑːrkəbli ˈkʌmftərbəl təˈdeɪ/',
    arabicMeaning: 'كرسي المكتبة الهادئة مريح بشكل ملحوظ اليوم.',
    focusSounds: ['COMF-ter-ble (3 beats)', 'quiet'],
    coachNote: 'Comfortable has three smooth beats — "COMF-ter-bul" — not four heavy syllables.',
    arCoachNote: 'تُنطق كلمة comfortable بثلاثة مقاطع خفيفة COMF-ter-bul لا بأربعة مقاطع ثقيلة.',
  },
  {
    id: 'vt_a2_weather_walk',
    title: 'Smooth W Glide',
    arTitle: 'انسيابية صوت W السلس',
    category: 'PHONICS',
    cefrLevel: CefrLevel.A2,
    targetPhrase: 'We walked west while the warm wind whispered past.',
    ipa: '/wiː wɔːkt wɛst waɪl ðə wɔːrm wɪnd ˈwɪspərd pæst/',
    arabicMeaning: 'مشينا باتجاه الغرب بينما همس الهواء الدافئ من حولنا.',
    focusSounds: ['w (rounded lips)', '-ed (/t/ walked)'],
    coachNote: 'Round your lips tightly before each W sound and finish "walked" with a crisp /t/ sound.',
    arCoachNote: 'ضمّ شفتيك بشكل دائري قبل كل صوت W، واختم كلمة walked بصوت T خفيف لا بمقطع إد.',
  },
  {
    id: 'vt_b1_environment',
    title: 'Connected Speech Flow',
    arTitle: 'انسياب الكلام المتواصل',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.B1,
    targetPhrase: 'Protecting our local environment starts with small daily habits.',
    ipa: '/prəˈtɛktɪŋ ˈaʊər ˈloʊkəl ɪnˈvaɪrənmənt stɑːrts wɪð smɔːl ˈdeɪli ˈhæbɪts/',
    arabicMeaning: 'حماية بيئتنا المحلية تبدأ بعادات يومية بسيطة.',
    focusSounds: ['en-VI-ron-ment', 'small daily'],
    coachNote: 'Keep the N inside environment subtle and stress the second syllable: en-VI-ron-ment.',
    arCoachNote: 'ركّز التشديد على المقطع الثاني في كلمة en-VI-ron-ment ولا تتعجّل في الربط بين الكلمات.',
  },
  {
    id: 'vt_b1_presentation',
    title: 'Clear Pitch Opening',
    arTitle: 'افتتاحية عرض واضحة وواثقة',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.B1,
    targetPhrase: 'Good afternoon everyone, I want to share a practical solution.',
    ipa: '/ɡʊd ˌæftərˈnuːn ˈɛvriwʌn aɪ wɑːnt tuː ʃɛr ə ˈpræktɪkəl səˈluːʃən/',
    arabicMeaning: 'مساء الخير جميعاً، أودّ أن أشارككم حلاً عملياً.',
    focusSounds: ['practical', 'so-LU-tion'],
    coachNote: 'Pause slightly after "everyone" — a half-second breath makes your pitch sound twice as confident.',
    arCoachNote: 'توقف لحظة قصيرة بعد كلمة everyone — نفس خفيف يمنح حديثك ثقة مضاعفة.',
  },
  {
    id: 'vt_b1_vowel_contrast',
    title: 'Short I vs. Long EE',
    arTitle: 'الفرق بين الكسرة القصيرة والمدّ الطويل',
    category: 'PHONICS',
    cefrLevel: CefrLevel.B1,
    targetPhrase: 'Please sit in this green seat and read each crisp sheet.',
    ipa: '/pliːz sɪt ɪn ðɪs ɡriːn siːt ænd riːd iːtʃ krɪsp ʃiːt/',
    arabicMeaning: 'تفضّل بالجلوس في هذا المقعد الأخضر واقرأ كل ورقة بوضوح.',
    focusSounds: ['ɪ (sit, this, crisp)', 'iː (seat, green, read)'],
    coachNote: 'Keep sit, in, this, and crisp short and relaxed; stretch your smile slightly on green, seat, and read.',
    arCoachNote: 'اجعل كلمات sit و this و crisp قصيرة ومريحة، ومدّ الصوت قليلاً في green و seat و read.',
  },
  {
    id: 'vt_b1_rhythm',
    title: 'Pronunciation Mastery',
    arTitle: 'إتقان الكلمات الطويلة',
    category: 'CLARITY',
    cefrLevel: CefrLevel.B1,
    targetPhrase: 'Consistent voice training quickly improves your English pronunciation.',
    ipa: '/kənˈsɪstənt vɔɪs ˈtreɪnɪŋ ˈkwɪkli ɪmˈpruːvz jʊr ˈɪŋɡlɪʃ prəˌnʌnsiˈeɪʃən/',
    arabicMeaning: 'تدريب الصوت المستمر يحسّن نطقك بالإنجليزية بسرعة.',
    focusSounds: ['pro-nun-ci-A-tion', 'improves'],
    coachNote: 'Notice it is pro-NUN-ci-a-tion (not pro-NOUN). Hit the -A- syllable clearly!',
    arCoachNote: 'انتبه إلى أنها تُنطق pro-NUN-ci-a-tion لا pro-NOUN، ووضّح مقطع -A- في النهاية.',
  },
  {
    id: 'vt_b2_entrepreneur',
    title: 'Executive Word Stress',
    arTitle: 'نبرة الكلمات المتقدّمة',
    category: 'CLARITY',
    cefrLevel: CefrLevel.B2,
    targetPhrase: 'Every creative entrepreneur analyzes genuine customer feedback.',
    ipa: '/ˈɛvri kriˈeɪtɪv ˌɑːntrəprəˈnɜːr ˈænəlaɪzɪz ˈdʒɛnjuɪn ˈkʌstəmər ˈfiːdbæk/',
    arabicMeaning: 'كل رائد أعمال مبدع يحلّل آراء العملاء الحقيقية.',
    focusSounds: ['en-tre-pre-NEUR', 'GEN-u-ine'],
    coachNote: 'Land the main stress on the end of entrepre-NEUR and keep "genuine" light at the end (-in, not -wine).',
    arCoachNote: 'ضع التشديد الرئيسي في نهاية كلمة entrepre-NEUR، واختم genuine بنطق خفيف (-in لا -wine).',
  },
  {
    id: 'vt_b2_negotiation',
    title: 'Diplomatic Consensus',
    arTitle: 'صياغة الاتفاق الدبلوماسي',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.B2,
    targetPhrase: 'Although priorities differ, we can reach a balanced compromise.',
    ipa: '/ɔːlˈðoʊ praɪˈɔːrətiz ˈdɪfər wiː kæn riːtʃ ə ˈbælənst ˈkɑːmprəmaɪz/',
    arabicMeaning: 'رغم اختلاف الأولويات، يمكننا الوصول إلى حل وسط متوازن.',
    focusSounds: ['Al-THOUGH', 'COM-pro-mise'],
    coachNote: 'Voice the TH smoothly in "Although" and keep crisp pacing on "balanced compromise".',
    arCoachNote: 'أظهر صوت الذال السلس في Although وحافظ على إيقاع متوازن في عبارتي balanced compromise.',
  },
  {
    id: 'vt_b2_consonant_cluster',
    title: 'Crisp Consonant Clusters',
    arTitle: 'وضوح تجمّع الحروف الساكنة',
    category: 'PHONICS',
    cefrLevel: CefrLevel.B2,
    targetPhrase: 'Strict strength builds swift results across complex projects.',
    ipa: '/strɪkt strɛŋθ bɪldz swɪft rɪˈzʌlts əˈkrɔːs ˈkɑːmplɛks ˈprɑːdʒɛkts/',
    arabicMeaning: 'الانضباط والقوة يصنعان نتائج سريعة في المشاريع المعقدة.',
    focusSounds: ['str- (strict, strength)', '-cts (projects)'],
    coachNote: 'Avoid adding an extra vowel before "str-"; start directly on S-T-R and articulate the -ts ending.',
    arCoachNote: 'تجنّب إضافة همزة أو حركة قبل str-، وابدأ مباشرة بصوت S-T-R مع توضيح نهاية -ts.',
  },
  {
    id: 'vt_b2_story_cadence',
    title: 'Storytelling Cadence',
    arTitle: 'إيقاع السرد والتشويق',
    category: 'FLUENCY',
    cefrLevel: CefrLevel.B2,
    targetPhrase: 'Suddenly, the horizon brightened and an unforgettable journey began.',
    ipa: '/ˈsʌdənli ðə həˈraɪzən ˈbraɪtənd ænd æn ˌʌnfərˈɡɛtəbəl ˈdʒɜːrni bɪˈɡæn/',
    arabicMeaning: 'وفجأةً، أشرق الأفق وبدأت رحلة لا تُنسى.',
    focusSounds: ['ho-RI-zon', 'unfor-GET-table'],
    coachNote: 'Pause right after "Suddenly," and let your voice rise slightly into "brightened" before dropping cleanly at the period.',
    arCoachNote: 'توقف وقفة قصيرة بعد Suddenly وارفع نبرتك قليلاً عند brightened قبل أن تختم بهدوء.',
  },
];

export function normalizeVoiceCoachRate(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0.9;
  return Math.min(1.25, Math.max(0.65, Math.round(num * 100) / 100));
}

export function getVoiceCategoryLabel(cat: 'ALL' | VoiceTrainingCategory, lang: 'en' | 'ar'): string {
  if (lang === 'ar') {
    if (cat === 'ALL') return 'كل التدريبات';
    if (cat === 'PHONICS') return 'مخارج الحروف';
    if (cat === 'FLUENCY') return 'سلاسة الجمل';
    return 'وضوح الكلمات';
  }
  if (cat === 'ALL') return 'All Drills';
  if (cat === 'PHONICS') return 'Phonics & Pairs';
  if (cat === 'FLUENCY') return 'Fluency Flow';
  return 'Word Clarity';
}

export function filterVoiceDrills({
  cefrFilter = 'ALL',
  categoryFilter = 'ALL',
}: {
  cefrFilter?: string;
  categoryFilter?: 'ALL' | VoiceTrainingCategory;
} = {}): VoiceTrainingDrill[] {
  const matched = VOICE_TRAINING_DRILLS.filter((d) => {
    const levelOk = !cefrFilter || cefrFilter === 'ALL' || d.cefrLevel === cefrFilter;
    const catOk = !categoryFilter || categoryFilter === 'ALL' || d.category === categoryFilter;
    return levelOk && catOk;
  });
  return matched.length > 0 ? matched : [...VOICE_TRAINING_DRILLS];
}

export function buildVoiceDrillFromText({
  term,
  meaning = '',
  phonetic = '',
  cefrLevel = CefrLevel.B1,
  exampleSentence = '',
}: {
  term: string;
  meaning?: string;
  phonetic?: string;
  cefrLevel?: CefrLevel | string;
  exampleSentence?: string;
}): VoiceTrainingDrill {
  const cleanTerm = String(term || '').trim() || 'clarity';
  const cleanExample = String(exampleSentence || '').trim();
  const targetPhrase = cleanExample && cleanExample.split(/\s+/).length >= 3
    ? cleanExample
    : `Let us practice saying ${cleanTerm} clearly out loud.`;
  const normalizedLevel =
    cefrLevel === CefrLevel.A1 ||
    cefrLevel === CefrLevel.A2 ||
    cefrLevel === CefrLevel.B1 ||
    cefrLevel === CefrLevel.B2
      ? cefrLevel
      : CefrLevel.B1;

  return {
    id: `vt_custom_${cleanTerm.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28)}`,
    title: `Word Spotlight: ${cleanTerm}`,
    arTitle: `تدريب خاص: ${cleanTerm}`,
    category: 'CLARITY',
    cefrLevel: normalizedLevel,
    targetPhrase,
    ipa: phonetic || `Focus on "${cleanTerm}"`,
    arabicMeaning: meaning || 'انطق الجملة بوضوح وهدوء.',
    focusSounds: [cleanTerm],
    coachNote: `Emphasize "${cleanTerm}" cleanly without rushing the surrounding words.`,
    arCoachNote: `وضّح نطق كلمة "${cleanTerm}" دون تعجّل في باقي الجملة.`,
    isCustom: true,
  };
}

function tokenizeEnglishWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter(Boolean);
}

function phoneticKey(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/wh/g, 'w')
    .replace(/wr/g, 'r')
    .replace(/kn/g, 'n')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/c([eiy])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/p/g, 'b')
    .replace(/v/g, 'f')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/e$/, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function wordSimilarity(target: string, spoken: string): number {
  const a = target.toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = spoken.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!a || !b) return 0;
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  const rawSim = Math.round(((maxLen - levenshtein(a, b)) / maxLen) * 100);
  const pa = phoneticKey(a);
  const pb = phoneticKey(b);
  if (pa && pb && pa === pb) {
    return Math.max(rawSim, 84);
  }
  const pMax = Math.max(pa.length, pb.length, 1);
  const pSim = Math.round(((pMax - levenshtein(pa, pb)) / pMax) * 100);
  return Math.max(rawSim, Math.round(pSim * 0.88));
}

export function evaluateVoiceTrainingAttempt({
  targetPhrase,
  spokenText,
  confidenceSamples,
  lang = 'en',
  isFinalCheck = false,
}: {
  targetPhrase: string;
  spokenText: string;
  confidenceSamples?: readonly number[];
  lang?: 'en' | 'ar';
  isFinalCheck?: boolean;
}): VoiceAttemptEvaluation {
  const targetTokens = tokenizeEnglishWords(targetPhrase);
  const spokenTokens = tokenizeEnglishWords(spokenText);

  const validConf = (confidenceSamples || []).filter(
    (c) => typeof c === 'number' && Number.isFinite(c) && c > 0
  );
  const confidencePct =
    validConf.length > 0
      ? Math.round((validConf.reduce((s, c) => s + Math.min(1, Math.max(0, c)), 0) / validConf.length) * 100)
      : null;

  if (spokenTokens.length === 0) {
    const emptyWords: VoiceWordFeedback[] = targetTokens.map((w, index) => ({
      index,
      targetWord: w,
      status: isFinalCheck ? 'MISSED' : 'PENDING',
      similarityPct: 0,
      heardAs: null,
    }));
    return {
      accuracyPct: 0,
      pronunciationScore: 0,
      confidencePct,
      matchedCount: 0,
      closeCount: 0,
      missedCount: targetTokens.length,
      totalWords: targetTokens.length,
      passed: false,
      stars: 1,
      xpEarned: 0,
      wordResults: emptyWords,
      feedbackSummary:
        lang === 'ar'
          ? 'اضغط زر الميكروفون واقرأ الجملة بصوت واضح، أو اكتب النص أدناه لفحص نطقك.'
          : 'Tap Start Voice Training and read the sentence clearly, or type it below to check.',
      coachTip:
        lang === 'ar'
          ? 'جرّب الاستماع إلى النموذج بالسرعة البطيئة (0.72x) أولاً ثم كرّر بعده.'
          : 'Try listening to the Slow (0.72x) model first, then shadow it out loud.',
    };
  }

  // Greedy positional + fuzzy window alignment so repeated common words match cleanly
  const usedIndices = new Set<number>();
  const wordResults: VoiceWordFeedback[] = targetTokens.map((targetWord, targetIdx) => {
    let bestSim = 0;
    let bestHeard: string | null = null;
    let bestTokenIdx = -1;

    spokenTokens.forEach((spToken, spIdx) => {
      if (usedIndices.has(spIdx)) return;
      const sim = wordSimilarity(targetWord, spToken);
      const distancePenalty = Math.min(8, Math.abs(spIdx - targetIdx));
      const effectiveRank = sim - distancePenalty * 0.4;
      const bestRank = bestTokenIdx >= 0 ? bestSim - Math.min(8, Math.abs(bestTokenIdx - targetIdx)) * 0.4 : -1;
      if (effectiveRank > bestRank && sim > 0) {
        bestSim = sim;
        bestHeard = spToken;
        bestTokenIdx = spIdx;
      }
    });

    if (bestSim >= 88 && bestTokenIdx >= 0) {
      usedIndices.add(bestTokenIdx);
      return {
        index: targetIdx,
        targetWord,
        status: 'MATCHED',
        similarityPct: bestSim,
        heardAs: bestHeard,
      };
    }

    if (bestSim >= 60 && bestTokenIdx >= 0) {
      usedIndices.add(bestTokenIdx);
      return {
        index: targetIdx,
        targetWord,
        status: 'CLOSE',
        similarityPct: bestSim,
        heardAs: bestHeard,
      };
    }

    return {
      index: targetIdx,
      targetWord,
      status: isFinalCheck ? 'MISSED' : 'PENDING',
      similarityPct: bestSim,
      heardAs: bestSim >= 40 ? bestHeard : null,
    };
  });

  const matchedCount = wordResults.filter((w) => w.status === 'MATCHED').length;
  const closeCount = wordResults.filter((w) => w.status === 'CLOSE').length;
  const missedCount = wordResults.filter((w) => w.status === 'MISSED' || w.status === 'PENDING').length;
  const totalWords = Math.max(1, targetTokens.length);

  const weightedWordScore =
    wordResults.reduce((sum, w) => {
      if (w.status === 'MATCHED') return sum + 100;
      if (w.status === 'CLOSE') return sum + Math.max(62, Math.min(84, w.similarityPct));
      return sum + Math.min(20, w.similarityPct * 0.25);
    }, 0) / totalWords;

  const accuracyPct = Math.min(100, Math.max(0, Math.round(weightedWordScore)));
  const pronunciationScore =
    confidencePct !== null
      ? Math.min(100, Math.round(accuracyPct * 0.8 + confidencePct * 0.2))
      : accuracyPct;

  const passed = accuracyPct >= 70;
  const stars: 1 | 2 | 3 = accuracyPct >= 90 ? 3 : accuracyPct >= 70 ? 2 : 1;
  const xpEarned = passed ? 20 + stars * 8 + Math.min(12, matchedCount * 2) : Math.max(6, Math.round(accuracyPct / 10));

  const firstClose = wordResults.find((w) => w.status === 'CLOSE');
  const missedWords = wordResults
    .filter((w) => w.status === 'MISSED' || w.status === 'PENDING')
    .map((w) => w.targetWord);

  const feedbackSummary =
    lang === 'ar'
      ? accuracyPct >= 90
        ? `نطق ممتاز! طابقت ${matchedCount} من ${totalWords} كلمة بدقّة ${accuracyPct}%.`
        : accuracyPct >= 70
        ? `تدريب موفّق! ${accuracyPct}% دقّة — ${matchedCount} كلمة مضبوطة و ${closeCount} قريبة.`
        : `محاولة جيدة (${accuracyPct}%). ركّز على الكلمات المحددة وحاول مجدداً.`
      : accuracyPct >= 90
      ? `Crystal-clear pronunciation! Matched ${matchedCount}/${totalWords} words at ${accuracyPct}% accuracy.`
      : accuracyPct >= 70
      ? `Solid drill pass at ${accuracyPct}% — ${matchedCount} crisp words and ${closeCount} close sounds.`
      : `Good warm-up (${accuracyPct}%). Slow down on the highlighted words and try once more.`;

  const coachTip =
    lang === 'ar'
      ? firstClose
        ? `انتبه لكلمة "${firstClose.targetWord}" (سُمعت "${firstClose.heardAs}") — اضغط عليها للاستماع إلى نطقها الصحيح.`
        : missedWords.length > 0
        ? `الكلمات التي تحتاج إلى وضوح أكبر: ${missedWords.slice(0, 3).join(', ')}.`
        : 'مخارج حروفك ونبرتك متوازنتان تماماً! أنت جاهز للتدريب التالي.'
      : firstClose
      ? `Watch "${firstClose.targetWord}" (heard as "${firstClose.heardAs}") — tap the word pill to hear it slowly.`
      : missedWords.length > 0
      ? `Focus next on pronouncing: ${missedWords.slice(0, 3).join(', ')}.`
      : 'Every word landed cleanly with balanced stress. Ready for the next drill!';

  return {
    accuracyPct,
    pronunciationScore,
    confidencePct,
    matchedCount,
    closeCount,
    missedCount,
    totalWords,
    passed,
    stars,
    xpEarned,
    wordResults,
    feedbackSummary,
    coachTip,
  };
}

export function computeVoiceSessionStats(attempts: readonly VoiceAttemptRecord[]): VoiceSessionSummary {
  if (!attempts.length) {
    return {
      attemptsCount: 0,
      passedCount: 0,
      averageAccuracyPct: 0,
      totalXpEarned: 0,
      totalWordsPracticed: 0,
      bestAccuracyByDrill: {},
    };
  }
  let accSum = 0;
  let passedCount = 0;
  let totalXpEarned = 0;
  let totalWordsPracticed = 0;
  const bestAccuracyByDrill: Record<string, number> = {};

  for (const a of attempts) {
    accSum += a.accuracyPct;
    if (a.passed) passedCount += 1;
    totalXpEarned += a.xpEarned;
    totalWordsPracticed += a.wordsCount;
    const prevBest = bestAccuracyByDrill[a.drillId] || 0;
    if (a.accuracyPct > prevBest) {
      bestAccuracyByDrill[a.drillId] = a.accuracyPct;
    }
  }

  return {
    attemptsCount: attempts.length,
    passedCount,
    averageAccuracyPct: Math.round(accSum / attempts.length),
    totalXpEarned,
    totalWordsPracticed,
    bestAccuracyByDrill,
  };
}

export interface PronunciationSoundTip {
  id: string;
  label: string;
  tip: string;
}

export interface PronunciationCoachingSummary {
  syllableBeats: number;
  wordCount: number;
  focusTips: PronunciationSoundTip[];
  missedWords: string[];
  actionTip: string;
}

const SOUND_TRAP_RULES: Array<{
  id: string;
  regex: RegExp;
  labelEn: string;
  labelAr: string;
  tipEn: string;
  tipAr: string;
}> = [
  {
    id: 'th',
    regex: /th/i,
    labelEn: 'TH sound',
    labelAr: 'صوت TH',
    tipEn: 'Place your tongue tip gently between your teeth — avoid replacing TH with S or Z.',
    tipAr: 'ضع طرف لسانك بلطف بين الأسنان الأمامية ولا تبدّل صوت TH بحرف S أو Z.',
  },
  {
    id: 'p_b',
    regex: /\bp/i,
    labelEn: 'Crisp P',
    labelAr: 'حرف P واضح',
    tipEn: 'Release a light puff of air on P so it sounds clearly distinct from B.',
    tipAr: 'أخرج دفقاً خفيفاً من الهواء عند نطق حرف P ليمتاز بوضوح عن حرف B.',
  },
  {
    id: 'v_f',
    regex: /v/i,
    labelEn: 'Voiced V',
    labelAr: 'اهتزاز V',
    tipEn: 'Touch top teeth lightly to your bottom lip and buzz your voice on V.',
    tipAr: 'لامس أسنانك العلوية شفتك السفلية واشعر باهتزاز خفيف عند نطق V.',
  },
  {
    id: 'sh_ch',
    regex: /(sh|ch)/i,
    labelEn: 'CH / SH clarity',
    labelAr: 'وضوح CH / SH',
    tipEn: 'Round your lips slightly: hold air smoothly for SH, tap sharply for CH.',
    tipAr: 'استدر شفتيك قليلاً: مدّ الهواء بنعومة لـ SH واضرب الصوت بوضوح لـ CH.',
  },
  {
    id: 'ed_end',
    regex: /[a-z]{3,}ed\b/i,
    labelEn: '-ed ending',
    labelAr: 'نهاية -ed',
    tipEn: 'Keep the final -ed crisp (/t/, /d/, or /ɪd/) without adding an extra vowel.',
    tipAr: 'اختم الكلمة بصوت -ed واضح دون إضافة حركة زائدة في النهاية.',
  },
  {
    id: 'ing_end',
    regex: /[a-z]{2,}ing\b/i,
    labelEn: '-ing nose sound',
    labelAr: 'نهاية -ing',
    tipEn: 'Soften the final G into a smooth nasal /ŋ/ instead of a hard G.',
    tipAr: 'انطق نهاية -ing بصوت أنفي ناعم دون تشديد حرف G في النهاية.',
  },
];

export function estimateSyllableCount(rawWord: string): number {
  const cleaned = String(rawWord || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!cleaned) return 0;
  if (cleaned.length <= 3) return 1;
  const trimmed = cleaned.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function buildPronunciationCoaching(
  targetPhrase: string,
  evaluation: VoiceAttemptEvaluation | null,
  isArabic = false
): PronunciationCoachingSummary {
  const words = String(targetPhrase || '')
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z'-]/g, ''))
    .filter(Boolean);
  const syllableBeats = words.reduce((sum, w) => sum + estimateSyllableCount(w), 0);

  const focusTips: PronunciationSoundTip[] = [];
  for (const rule of SOUND_TRAP_RULES) {
    if (rule.regex.test(targetPhrase)) {
      focusTips.push({
        id: rule.id,
        label: isArabic ? rule.labelAr : rule.labelEn,
        tip: isArabic ? rule.tipAr : rule.tipEn,
      });
    }
    if (focusTips.length >= 2) break;
  }

  const missedWords = evaluation
    ? evaluation.wordResults
        .filter((r) => r.status === 'MISSED' || r.status === 'CLOSE')
        .map((r) => r.targetWord)
    : [];

  let actionTip: string;
  if (!evaluation) {
    actionTip = focusTips[0]
      ? focusTips[0].tip
      : isArabic
        ? 'استمع للنطق البطيء أولاً ثم كرّر بهدوء وبنفس الإيقاع.'
        : 'Listen at 0.72x first, then shadow the rhythm calmly.';
  } else if (evaluation.pronunciationScore >= 85) {
    actionTip = isArabic
      ? 'إيقاع ومخارج ممتازة — جرّب الآن نطقها بسرعة طبيعية في جملة.'
      : 'Crisp clarity and rhythm — try using it naturally in a short sentence.';
  } else if (missedWords.length > 0) {
    const focus = missedWords.slice(0, 2).join(', ');
    actionTip = isArabic
      ? `ركّز على: ${focus}. شغّل السرعة البطيئة (0.72x) وأعد المحاولة.`
      : `Focus on: ${focus}. Replay at 0.72x slow speed and try once more.`;
  } else {
    actionTip = evaluation.coachTip;
  }

  return {
    syllableBeats,
    wordCount: words.length,
    focusTips,
    missedWords,
    actionTip,
  };
}

const PRONUNCIATION_BEST_KEY = 'lingoclub_pron_best_v1';

export function loadBestPronunciationScores(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PRONUNCIATION_BEST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100) {
        out[k] = Math.round(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveBestPronunciationScore(word: string, score: number): number {
  const key = String(word || '').trim().toLowerCase();
  const safe = Math.max(0, Math.min(100, Math.round(score)));
  if (!key) return safe;
  const all = loadBestPronunciationScores();
  const nextBest = Math.max(all[key] || 0, safe);
  all[key] = nextBest;
  if (typeof localStorage !== 'undefined') {
    try {
      const keys = Object.keys(all);
      if (keys.length > 300) {
        delete all[keys[0]];
      }
      localStorage.setItem(PRONUNCIATION_BEST_KEY, JSON.stringify(all));
    } catch {
      // ignore quota errors
    }
  }
  return nextBest;
}

