export type AccountRole = 'TUTOR' | 'STUDENT' | 'HOBBYIST';

export const ACCOUNT_ROLES: readonly AccountRole[] = ['STUDENT', 'HOBBYIST', 'TUTOR'] as const;

export const LOCAL_ACCOUNT_ROLE_STORAGE_KEY = 'lingoclub_v1_account_role';

export function isAccountRole(value: unknown): value is AccountRole {
  return value === 'TUTOR' || value === 'STUDENT' || value === 'HOBBYIST';
}

export interface MembershipLikeForRole {
  role?: string | null;
  status?: string | null;
}

/**
 * Infers a safe default accountRole for existing accounts that predate roles:
 * - Chamber creators / approved tutors or co-hosts -> TUTOR
 * - Approved or pending enrolled learners -> STUDENT
 * - Users with no chamber ties -> null (show role picker)
 */
export function inferLegacyAccountRole(
  memberships: ReadonlyArray<MembershipLikeForRole>,
): AccountRole | null {
  if (!Array.isArray(memberships) || memberships.length === 0) return null;
  const hasTutorRole = memberships.some(
    (m) =>
      (m.role === 'TUTOR' || m.role === 'CO_HOST') &&
      (m.status === 'APPROVED' || !m.status),
  );
  if (hasTutorRole) return 'TUTOR';
  const hasStudentRole = memberships.some(
    (m) => m.status === 'APPROVED' || m.status === 'PENDING',
  );
  if (hasStudentRole) return 'STUDENT';
  return null;
}

export function canAccessDocs(
  role: AccountRole | null | undefined,
  isSignedIn: boolean,
): boolean {
  return Boolean(isSignedIn && role === 'TUTOR');
}

export function canCreateChamber(role: AccountRole | null | undefined): boolean {
  return role === 'TUTOR';
}

export function canAccessTeachingTools(role: AccountRole | null | undefined): boolean {
  return role === 'TUTOR';
}

export function canJoinTutorChamber(role: AccountRole | null | undefined): boolean {
  return role === 'STUDENT' || role === 'TUTOR';
}

export function shouldShowTutorNav(role: AccountRole | null | undefined): boolean {
  return role !== 'HOBBYIST';
}

export function readStoredAccountRole(uid?: string): AccountRole | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const key = uid ? `${LOCAL_ACCOUNT_ROLE_STORAGE_KEY}_${uid}` : LOCAL_ACCOUNT_ROLE_STORAGE_KEY;
    const raw = localStorage.getItem(key);
    return isAccountRole(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeStoredAccountRole(role: AccountRole, uid?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = uid ? `${LOCAL_ACCOUNT_ROLE_STORAGE_KEY}_${uid}` : LOCAL_ACCOUNT_ROLE_STORAGE_KEY;
    localStorage.setItem(key, role);
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function getAccountRoleCopy(
  role: AccountRole,
  isArabic: boolean,
): { title: string; badge: string; summary: string; bullets: string[]; icon: string } {
  if (role === 'TUTOR') {
    return {
      title: isArabic ? 'معلم (Tutor)' : 'Tutor',
      badge: isArabic ? 'صلاحيات كاملة' : 'Full Access',
      summary: isArabic
        ? 'أنشئ القاعات، أدر الدروس والقوائم والاختبارات الحية، واقرأ التوثيق الكامل.'
        : 'Create classrooms, run live audio lessons, playlists & quizzes, and access Docs.',
      bullets: isArabic
        ? [
            'إنشاء وإدارة القاعات والطلاب',
            'بناء القوائم والشرائح والألعاب والاختبارات',
            'الدخول الكامل للتوثيق (.lingoclub.json)',
          ]
        : [
            'Create & manage classrooms and rosters',
            'Build playlists, slides, games & quizzes with limits',
            'Exclusive access to Tutor Docs & .lingoclub.json',
          ],
      icon: '🎓',
    };
  }
  if (role === 'HOBBYIST') {
    return {
      title: isArabic ? 'هاوٍ للتعلم (Hobbyist)' : 'Hobbyist',
      badge: isArabic ? 'تعلّم ولعب حر' : 'Play & Learn',
      summary: isArabic
        ? 'العب جميع الألعاب والاختبارات وانضم للغرف العامة وتعلّم ذاتياً بدون أدوات التدريس.'
        : 'Play all games & quizzes, join public rooms, and self-study without teaching tools.',
      bullets: isArabic
        ? [
            'اللعب في الأركيد وغرف الاختبارات العامة',
            'القاموس، البطاقات، الكتب الصوتية والمحادثة',
            'واجهة هادئة بدون إنشاء قاعات أو أدوات معلم',
          ]
        : [
            'Arcade games, quizzes & public game rooms',
            'Dictionary, flashcards, audiobooks & speaking drills',
            'Clean experience with no classroom teaching clutter',
          ],
      icon: '🎮',
    };
  }
  return {
    title: isArabic ? 'طالب (Student)' : 'Student',
    badge: isArabic ? 'منضم لقاعة' : 'Classroom Learner',
    summary: isArabic
      ? 'انضم لقاعة معلمك، شارك بالصوت والاختبارات الحية، والعب الأركيد بدون إنشاء قاعات.'
      : 'Join your tutor’s classroom, participate in live sessions, and play Arcade & quizzes.',
    bullets: isArabic
      ? [
          'الانضمام لقاعات المعلمين بالرمز أو QR',
          'رفع اليد، الدردشة، التفاعلات وقائمة الدرس',
          'الألعاب والاختبارات بدون صلاحية إنشاء قاعات',
        ]
      : [
          'Join tutor chambers with code or QR scan',
          'Quick dock for hand-raise, chat, playlist & reactions',
          'Play Arcade & quizzes (cannot create chambers)',
        ],
    icon: '📘',
  };
}
