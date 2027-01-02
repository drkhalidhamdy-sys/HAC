/**
 * Helpers for employee system signature ("إمضاء الموظف في النظام") —
 * a short display name used across receipts, logs, treasury, and system UI.
 */

export interface UserNameLike {
  systemSignature?: string | null;
  fullName?: string | null;
  email?: string | null;
}

export const MAX_SYSTEM_SIGNATURE_LENGTH = 40;

/**
 * Sanitize an incoming system signature value.
 * Returns null when empty so the user falls back to their full name.
 */
export function normalizeSystemSignature(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_SYSTEM_SIGNATURE_LENGTH);
}

/**
 * Resolve the display signature for an employee:
 * prefers `systemSignature` when set, otherwise falls back to `fullName`, then `email`, then `fallback`.
 */
export function getUserSystemSignature(
  user?: UserNameLike | null,
  fallback = 'النظام'
): string {
  const sig = user?.systemSignature?.trim();
  if (sig) return sig;
  const full = user?.fullName?.trim();
  if (full) return full;
  const email = user?.email?.trim();
  if (email) return email;
  return fallback;
}

const HONORIFIC_PREFIXES = new Set([
  'د.',
  'د/',
  'د',
  'أ.',
  'ا.',
  'أ/',
  'م.',
  'م/',
  'أ.د.',
  'أ.د',
  'دكتور',
  'دكتورة',
  'dr.',
  'dr',
  'eng.',
  'mr.',
  'ms.',
  'mrs.',
]);

/**
 * Generate smart short-name suggestions derived from an employee's full name
 * so admins can pick an employee system signature with a single click.
 */
export function generateSignatureSuggestions(fullName?: string | null): string[] {
  const raw = String(fullName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return [];

  const tokens = raw.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  let prefix = '';
  let nameTokens = tokens;

  if (tokens.length >= 2 && HONORIFIC_PREFIXES.has(tokens[0].toLowerCase())) {
    prefix = tokens[0];
    nameTokens = tokens.slice(1);
  }

  const withPrefix = (val: string) =>
    (prefix ? `${prefix} ${val}` : val).slice(0, MAX_SYSTEM_SIGNATURE_LENGTH).trim();

  const suggestions: string[] = [];
  const add = (val: string) => {
    const clean = val.replace(/\s+/g, ' ').trim();
    if (clean && !suggestions.includes(clean)) {
      suggestions.push(clean);
    }
  };

  const first = nameTokens[0] || '';
  const second = nameTokens[1] || '';
  const last = nameTokens.length >= 3 ? nameTokens[nameTokens.length - 1] : '';

  if (first) {
    // 1. First name only (e.g., "سارة" or "د. خالد")
    add(withPrefix(first));
  }

  if (first && second) {
    // 2. First + second name (e.g., "سارة محمود" or "د. خالد حمدي")
    add(withPrefix(`${first} ${second}`));

    // 3. First name + initial of second name (e.g., "سارة م.")
    const secondInitial = second.charAt(0);
    if (secondInitial) {
      add(withPrefix(`${first} ${secondInitial}.`));
    }
  }

  if (first && last && last !== second) {
    // 4. First + last name (e.g., "سارة أحمد")
    add(withPrefix(`${first} ${last}`));
  }

  if (first && second) {
    // 5. First initial + second name (e.g., "س. محمود")
    const firstInitial = first.charAt(0);
    if (firstInitial) {
      add(withPrefix(`${firstInitial}. ${second}`));
    }
  }

  // If prefix wasn't in the name, also offer "أ. First" for Arabic names
  if (!prefix && first && /[\u0600-\u06FF]/.test(first)) {
    add(`أ. ${first}`);
  }

  return suggestions.slice(0, 6);
}
