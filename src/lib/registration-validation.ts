export interface RegistrationValidationSuccess {
  ok: true;
  data: {
    fullName: string;
    email: string;
    username: string;
    password: string;
  };
}

export interface RegistrationValidationFailure {
  ok: false;
  field: 'fullName' | 'email' | 'username' | 'password';
  error: string;
}

export type RegistrationValidationResult =
  | RegistrationValidationSuccess
  | RegistrationValidationFailure;

const ARABIC_WORD_REGEX = /^[\u0621-\u064A\u0671\u064B-\u065F]+$/;
const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F]/g;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;

export function normalizeArabicName(raw: string): string {
  return raw
    .replace(/[\u0640\u200B-\u200F\u202A-\u202E]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function validateArabicTripleName(raw: unknown): {
  valid: boolean;
  normalized: string;
  wordCount: number;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return {
      valid: false,
      normalized: '',
      wordCount: 0,
      error: 'يرجى إدخال اسم الموظف ثلاثياً باللغة العربية',
    };
  }

  const normalized = normalizeArabicName(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      wordCount: 0,
      error: 'يرجى إدخال اسم الموظف ثلاثياً باللغة العربية',
    };
  }

  if (normalized.length > 120) {
    return {
      valid: false,
      normalized,
      wordCount: 0,
      error: 'اسم الموظف طويل جداً (الحد الأقصى 120 حرفاً)',
    };
  }

  const words = normalized.split(' ').filter(Boolean);

  for (const word of words) {
    if (!ARABIC_WORD_REGEX.test(word)) {
      return {
        valid: false,
        normalized,
        wordCount: words.length,
        error: 'يجب كتابة اسم الموظف باللغة العربية فقط بدون حروف إنجليزية أو أرقام أو رموز',
      };
    }
    const baseLetters = word.replace(ARABIC_DIACRITICS_REGEX, '');
    if (baseLetters.length < 2) {
      return {
        valid: false,
        normalized,
        wordCount: words.length,
        error: 'يرجى كتابة كل جزء من الاسم الثلاثي بشكل كامل وصحيح (حرفان على الأقل لكل اسم)',
      };
    }
  }

  if (words.length < 3) {
    return {
      valid: false,
      normalized,
      wordCount: words.length,
      error: 'يرجى إدخال اسم الموظف ثلاثياً على الأقل باللغة العربية (مثال: أحمد محمد علي)',
    };
  }

  if (words.length > 6) {
    return {
      valid: false,
      normalized,
      wordCount: words.length,
      error: 'يرجى إدخال الاسم ثلاثياً أو رباعياً بشكل مختصر (بحد أقصى 6 أسماء)',
    };
  }

  return {
    valid: true,
    normalized,
    wordCount: words.length,
  };
}

export function validateRequiredEmail(raw: unknown): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return {
      valid: false,
      normalized: '',
      error: 'البريد الإلكتروني إجباري',
    };
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'يرجى إدخال البريد الإلكتروني (إجباري)',
    };
  }
  if (normalized.length > 160 || !EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com)',
    };
  }
  return { valid: true, normalized };
}

export function validateRequiredUsername(raw: unknown): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return {
      valid: false,
      normalized: '',
      error: 'اسم المستخدم إجباري',
    };
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'يرجى إدخال اسم المستخدم للدخول',
    };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'اسم المستخدم يجب أن يكون بالإنجليزية (3 إلى 40 حرفاً: حروف وأرقام و . _ - بدون مسافات)',
    };
  }
  return { valid: true, normalized };
}

export function validateRequiredPassword(raw: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  if (typeof raw !== 'string' || !raw) {
    return {
      valid: false,
      value: '',
      error: 'يرجى إدخال كلمة المرور',
    };
  }
  if (raw.length < 8) {
    return {
      valid: false,
      value: raw,
      error: 'كلمة المرور يجب أن لا تقل عن 8 أحرف',
    };
  }
  if (raw.length > 128) {
    return {
      valid: false,
      value: raw,
      error: 'كلمة المرور طويلة جداً (الحد الأقصى 128 حرفاً)',
    };
  }
  return { valid: true, value: raw };
}

export function validateNewUserRegistrationPayload(input: {
  fullName?: unknown;
  email?: unknown;
  username?: unknown;
  password?: unknown;
}): RegistrationValidationResult {
  const nameCheck = validateArabicTripleName(input.fullName);
  if (!nameCheck.valid) {
    return {
      ok: false,
      field: 'fullName',
      error: nameCheck.error || 'يرجى إدخال اسم الموظف ثلاثياً باللغة العربية',
    };
  }

  const emailCheck = validateRequiredEmail(input.email);
  if (!emailCheck.valid) {
    return {
      ok: false,
      field: 'email',
      error: emailCheck.error || 'يرجى إدخال بريد إلكتروني صحيح',
    };
  }

  const usernameCheck = validateRequiredUsername(input.username);
  if (!usernameCheck.valid) {
    return {
      ok: false,
      field: 'username',
      error: usernameCheck.error || 'يرجى إدخال اسم مستخدم صحيح',
    };
  }

  const passwordCheck = validateRequiredPassword(input.password);
  if (!passwordCheck.valid) {
    return {
      ok: false,
      field: 'password',
      error: passwordCheck.error || 'يرجى إدخال كلمة مرور صالحة',
    };
  }

  return {
    ok: true,
    data: {
      fullName: nameCheck.normalized,
      email: emailCheck.normalized,
      username: usernameCheck.normalized,
      password: passwordCheck.value,
    },
  };
}
