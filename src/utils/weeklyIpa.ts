import { DictionaryEntry } from '../types';
import { formatAmericanIpa } from './dictionaryCategories';

/**
 * Curated General American IPA fallbacks for weekly curriculum words and
 * multi-word phrases/idioms that are not present as exact headwords in the TSV.
 */
/**
 * Curated General American IPA overrides for corrupted, truncated, or missing
 * entries in the base TSV dictionary and weekly curriculum.
 */
export const DICTIONARY_IPA_OVERRIDES: Readonly<Record<string, string>> = {
  // Repaired weekly curriculum words
  keychain: '/ˈkiːtʃeɪn/',
  appliances: '/əˈplaɪənsɪz/',
  luggage: '/ˈlʌɡɪdʒ/',
  passport: '/ˈpæspɔrt/',
  balcony: '/ˈbælkəni/',
  arrival: '/əˈraɪvəl/',
  itinerary: '/aɪˈtɪnərɛri/',
  bakery: '/ˈbeɪkəri/',
  flavor: '/ˈfleɪvər/',
  cozy: '/ˈkoʊzi/',
  drawer: '/drɔr/',
  laundry: '/ˈlɔndri/',
  flashlight: '/ˈflæʃlaɪt/',

  // Corrupted / truncated TSV dictionary entries identified during audit
  already: '/ɔlˈrɛdi/',
  fretful: '/ˈfrɛtfəl/',
  ashamed: '/əˈʃeɪmd/',
  giraffe: '/dʒəˈræf/',
  roughly: '/ˈrʌfli/',
  sluggish: '/ˈslʌɡɪʃ/',
  armoire: '/ɑrˈmwɑr/',
  forearm: '/ˈfɔrɑrm/',
  appease: '/əˈpiz/',
  poached: '/poʊtʃt/',
  borough: '/ˈbɜroʊ/',
  broaden: '/ˈbrɔdən/',
  soothed: '/suðd/',
  pouring: '/ˈpɔrɪŋ/',
  raining: '/ˈreɪnɪŋ/',
  sighing: '/ˈsaɪɪŋ/',
  hinting: '/ˈhɪntɪŋ/',
  darning: '/ˈdɑrnɪŋ/',
  crammed: '/kræmd/',
  curtail: '/kɜrˈteɪl/',
  ordered: '/ˈɔrdərd/',
  bargain: '/ˈbɑrɡən/',
  furnace: '/ˈfɜrnəs/',
  rapport: '/ræˈpɔr/',
  haughty: '/ˈhɔti/',
  ushered: '/ˈʌʃərd/',
  clauses: '/ˈklɔzəz/',
  sources: '/ˈsɔrsəz/',
  learned: '/ˈlɜrnɪd/',
  thorough: '/ˈθɜroʊ/',
  hallowed: '/ˈhæloʊd/',
  foresee: '/fɔrˈsi/',
};

export const WEEKLY_FALLBACK_IPA: Readonly<Record<string, string>> = {
  ...DICTIONARY_IPA_OVERRIDES,

  // Week 1 & 2 single words missing from TSV
  chores: '/tʃɔrz/',
  upstairs: '/ˌʌpˈstɛrz/',
  downstairs: '/ˌdaʊnˈstɛrz/',
  spare: '/spɛr/',
  mailbox: '/ˈmeɪlbɑks/',
  map: '/mæp/',
  souvenir: '/ˌsuvəˈnɪr/',
  guidebook: '/ˈɡaɪdbʊk/',
  tip: '/tɪp/',
  upload: '/ˈʌploʊd/',
  notebook: '/ˈnoʊtbʊk/',
  patient: '/ˈpeɪʃənt/',
  dialogue: '/ˈdaɪəlɔɡ/',
  amazed: '/əˈmeɪzd/',
  suspense: '/səˈspɛns/',
  fridge: '/frɪdʒ/',
  rug: '/rʌɡ/',
  crosswalk: '/ˈkrɔswɔk/',
  doormat: '/ˈdɔrmæt/',
  clutter: '/ˈklʌtər/',
  homemade: '/ˌhoʊmˈmeɪd/',
  toolbox: '/ˈtulbɑks/',
  'carry-on': '/ˈkæri ɑn/',
  'round-trip': '/ˌraʊnd ˈtrɪp/',
  'one-way': '/ˌwʌn ˈweɪ/',
  subway: '/ˈsʌbweɪ/',
  postage: '/ˈpoʊstɪdʒ/',
  playlist: '/ˈpleɪlɪst/',
  bookmark: '/ˈbʊkmɑrk/',
  notification: '/ˌnoʊtəfəˈkeɪʃən/',
  shortcut: '/ˈʃɔrtkʌt/',
  streak: '/strik/',
  narrator: '/ˈnɛreɪtər/',
  sincere: '/sɪnˈsɪr/',
  legend: '/ˈlɛdʒənd/',

  // Compound nouns & noun phrases
  'blanket chest': '/ˈblæŋkɪt tʃɛst/',
  'umbrella stand': '/ʌmˈbrɛlə stænd/',
  'laundry basket': '/ˈlɔndri ˈbæskɪt/',
  'watering can': '/ˈwɔtərɪŋ kæn/',
  'creative brief': '/kriˈeɪtɪv brif/',
  'lantern light': '/ˈlæntərn laɪt/',
  'horizon view': '/həˈraɪzən vju/',

  // Week 1 & 2 phrasal verbs & idioms
  'on the house': '/ɑn ðə haʊs/',
  'catch up': '/kætʃ ʌp/',
  'figure out': '/ˈfɪɡjər aʊt/',
  'give up': '/ɡɪv ʌp/',
  'hang out': '/hæŋ aʊt/',
  'speak up': '/spik ʌp/',
  'write down': '/raɪt daʊn/',
  'pick up': '/pɪk ʌp/',
  'show up': '/ʃoʊ ʌp/',
  'turn down': '/tɜrn daʊn/',
  'set up': '/sɛt ʌp/',
  'wrap up': '/ræp ʌp/',
  'piece of cake': '/pis əv keɪk/',
  'hit the road': '/hɪt ðə roʊd/',
  'once in a blue moon': '/wʌns ɪn ə blu mun/',
  'under the weather': '/ˈʌndər ðə ˈwɛðər/',
  'call it a day': '/kɔl ɪt ə deɪ/',
  'keep in touch': '/kip ɪn tʌtʃ/',
  'take turns': '/teɪk tɜrnz/',
  'pay attention': '/peɪ əˈtɛnʃən/',
  'find out': '/faɪnd aʊt/',
  'carry on': '/ˈkæri ɑn/',
  'calm down': '/kɑm daʊn/',
  'look after': '/lʊk ˈæftər/',
  'slow down': '/sloʊ daʊn/',
  'hurry up': '/ˈhɜri ʌp/',
  'cheer up': '/tʃɪr ʌp/',
  'come across': '/kʌm əˈkrɔs/',
  'pull off': '/pʊl ɔf/',
  'long shot': '/lɔŋ ʃɑt/',
  'spot on': '/spɑt ɑn/',
  'hang tight': '/hæŋ taɪt/',
  'switch up': '/swɪtʃ ʌp/',
  'team up': '/tim ʌp/',
  'dive in': '/daɪv ɪn/',
  'chip in': '/tʃɪp ɪn/',
  'come up with': '/kʌm ʌp wɪð/',
  'get across': '/ɡɛt əˈkrɔs/',
  'keep up': '/kip ʌp/',
  'look up': '/lʊk ʌp/',
  'pass on': '/pæs ɑn/',
  'stand out': '/stænd aʊt/',
  'think outside the box': '/θɪŋk ˌaʊtˈsaɪd ðə bɑks/',
  'touch base': '/tʌtʃ beɪs/',
  'warm up': '/wɔrm ʌp/',
  'work out': '/wɜrk aʊt/',
  'bring up': '/brɪŋ ʌp/',
  'count on': '/kaʊnt ɑn/',
  'cut down on': '/kʌt daʊn ɑn/',
  'drop by': '/drɑp baɪ/',
  'fill in': '/fɪl ɪn/',
  'give a hand': '/ɡɪv ə hænd/',
  'hit the books': '/hɪt ðə bʊks/',
  'in the long run': '/ɪn ðə lɔŋ rʌn/',
  'jump to conclusions': '/dʒʌmp tə kənˈkluʒənz/',
  'keep an eye on': '/kip ən aɪ ɑn/',
  'make up your mind': '/meɪk ʌp jʊr maɪnd/',
  'no wonder': '/noʊ ˈwʌndər/',
  'on track': '/ɑn træk/',
  'play it by ear': '/pleɪ ɪt baɪ ɪr/',
  'ring a bell': '/rɪŋ ə bɛl/',
  'see eye to eye': '/si aɪ tu aɪ/',
  'sleep on it': '/slip ɑn ɪt/',
  'speak of the devil': '/spik əv ðə ˈdɛvəl/',
  'take it easy': '/teɪk ɪt ˈizi/',
  'time flies': '/taɪm flaɪz/',
  'turn over a new leaf': '/tɜrn ˈoʊvər ə nu lif/',
  'up in the air': '/ʌp ɪn ði ɛr/',
  'word for word': '/wɜrd fər wɜrd/',
  'worth a shot': '/wɜrθ ə ʃɑt/',
  'zero in on': '/ˈzɪroʊ ɪn ɑn/',
};

/**
 * Arabic display titles for weekly curriculum weeks so Arabic mode reads naturally
 * without duplicating "Week N: Week N:".
 */
const WEEK_TITLE_AR: Readonly<Record<number, string>> = {
  1: 'صباحات المقهى وحكايات الشارع',
  2: 'أصوات الحي والرحلات',
};

const SESSION_TITLE_AR: Readonly<Record<string, string>> = {
  '1-1': 'البيت والمقهى (1–67)',
  '1-2': 'دروب السوق والعمل الجماعي (68–134)',
  '1-3': 'المشاعر والتعابير الاصطلاحية (135–200)',
  '2-1': 'حكايات الحي والمطبخ (1–67)',
  '2-2': 'عبّارات الميناء والاستوديوهات الإبداعية (68–134)',
  '2-3': 'الأبطال والأفعال المركبة الأصيلة (135–200)',
};

const DAY_LABEL_AR: Readonly<Record<string, string>> = {
  mon: 'الإثنين',
  tue: 'الثلاثاء',
  wed: 'الأربعاء',
  thu: 'الخميس',
  fri: 'الجمعة',
  sat: 'السبت',
  sun: 'الأحد',
};

/**
 * Build a fast lowercase word -> General American IPA lookup map from dictionary entries.
 */
export function buildDictionaryIpaMap(entries: readonly DictionaryEntry[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of entries) {
    const key = String(entry.english || '').trim().toLowerCase();
    const formatted = formatAmericanIpa(entry.phonetic);
    if (key && formatted && !map.has(key)) {
      map.set(key, formatted);
    }
  }
  return map;
}

/**
 * Resolve a General American IPA transcription for a weekly word.
 * Priority: explicit word phonetic -> loaded dictionary map -> curated fallback -> glossary exact match.
 */
export function resolveWeeklyWordIpa(
  rawWord: string,
  explicitPhonetic?: string,
  dictIpaMap?: ReadonlyMap<string, string>,
  fallbackGlossaryLookup?: (word: string) => { word?: string; phonetic?: string } | null
): string {
  const cleanedExplicit = String(explicitPhonetic || '')
    .replace(/^US\s+/i, '')
    .trim();
  const formattedExplicit = formatAmericanIpa(cleanedExplicit);
  if (formattedExplicit) return formattedExplicit;

  const key = String(rawWord || '').trim().toLowerCase();
  if (!key) return '';

  const fromFallback = WEEKLY_FALLBACK_IPA[key];
  if (fromFallback) return formatAmericanIpa(fromFallback);

  const fromDict = dictIpaMap?.get(key);
  if (fromDict) return formatAmericanIpa(fromDict);

  if (fallbackGlossaryLookup) {
    const hit = fallbackGlossaryLookup(rawWord);
    if (
      hit &&
      hit.phonetic &&
      String(hit.word || '').trim().toLowerCase() === key
    ) {
      return formatAmericanIpa(hit.phonetic);
    }
  }

  return '';
}

/**
 * Strip redundant leading "Week N:" / "الأسبوع N:" prefixes from curriculum titles.
 */
export function stripDuplicateWeekPrefix(rawTitle: string): string {
  return String(rawTitle || '')
    .trim()
    .replace(/^(?:week\s+\d+|الأسبوع\s+\d+)\s*[:\-–—•·]\s*/i, '')
    .trim();
}

/**
 * Strip redundant leading "Session N:" / "الجلسة N:" prefixes from session titles.
 */
export function stripDuplicateSessionPrefix(rawTitle: string): string {
  return String(rawTitle || '')
    .trim()
    .replace(/^(?:session\s+\d+|الجلسة\s+\d+)\s*[:\-–—•·]\s*/i, '')
    .trim();
}

/**
 * Format a week tab label cleanly without duplicating "Week 1: Week 1:".
 */
export function formatWeekTabLabel(
  weekNumber: number,
  rawTitle: string,
  isArabic: boolean
): string {
  if (isArabic) {
    const arSub = WEEK_TITLE_AR[weekNumber];
    if (arSub) return `الأسبوع ${weekNumber}: ${arSub}`;
    const clean = stripDuplicateWeekPrefix(rawTitle);
    return clean ? `الأسبوع ${weekNumber}: ${clean}` : `الأسبوع ${weekNumber}`;
  }
  const clean = stripDuplicateWeekPrefix(rawTitle);
  return clean ? `Week ${weekNumber}: ${clean}` : `Week ${weekNumber}`;
}

/**
 * Format a session tab label cleanly without duplicating "Session 1: Session 1:".
 */
export function formatSessionTabLabel(
  weekNumber: number,
  sessionNumber: number,
  rawTitle: string,
  isArabic: boolean
): string {
  if (isArabic) {
    const arSub = SESSION_TITLE_AR[`${weekNumber}-${sessionNumber}`];
    if (arSub) return `الجلسة ${sessionNumber}: ${arSub}`;
    const clean = stripDuplicateSessionPrefix(rawTitle);
    return clean ? `الجلسة ${sessionNumber}: ${clean}` : `الجلسة ${sessionNumber}`;
  }
  const clean = stripDuplicateSessionPrefix(rawTitle);
  return clean ? `Session ${sessionNumber}: ${clean}` : `Session ${sessionNumber}`;
}

/**
 * Format the session day label cleanly in EN or AR without repeating session numbers unnecessarily.
 */
export function formatSessionDayLabel(
  dayLabel: string | undefined,
  sessionNumber: number,
  isArabic: boolean
): string {
  const clean = String(dayLabel || '').trim();
  if (!clean) {
    return isArabic ? `الجلسة ${sessionNumber}` : `Session ${sessionNumber}`;
  }
  if (!isArabic) return clean;
  const dayMatch = clean.match(/\b(mon|tue|wed|thu|fri|sat|sun)\b/i);
  const arDay = dayMatch ? DAY_LABEL_AR[dayMatch[1].toLowerCase()] : '';
  return arDay ? `الجلسة ${sessionNumber} • ${arDay}` : `الجلسة ${sessionNumber}`;
}

/**
 * Map C1/C2 story levels down to B2 when calling activity logging that persists
 * to Firestore, where security rules constrain cefrLevel to A1..B2.
 */
export function clampFirestoreCefrLevel(level?: string): 'A1' | 'A2' | 'B1' | 'B2' {
  const upper = String(level || 'B1').toUpperCase();
  if (upper === 'A1' || upper === 'A2' || upper === 'B1' || upper === 'B2') {
    return upper;
  }
  return 'B2';
}
