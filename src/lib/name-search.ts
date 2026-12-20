const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;
const TITLE_PREFIX_RE = /^(?:د\.?|د\/|دكتور|دكتوره|ا\.|م\.|dr\.?)\s+/i;

/**
 * Normalizes Arabic and Latin text for resilient name search:
 * lowercases, strips diacritics/tatweel, unifies alef/ta-marbuta/alef-maksura,
 * and collapses whitespace.
 */
export function normalizeSearchText(text: string | null | undefined): string {
  return String(text || '')
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripNameTitle(normalized: string): string {
  return normalized.replace(TITLE_PREFIX_RE, '').trim();
}

/**
 * Scores how closely a person's full name matches a search query,
 * giving strict priority to the FIRST name, then earlier name parts,
 * and ranking last-name / middle-of-word matches lower.
 *
 * Lower score = higher priority. Returns Infinity when there is no match.
 */
export function scoreNameMatch(
  name: string | null | undefined,
  rawQuery: string
): number {
  const q = normalizeSearchText(rawQuery);
  if (!q) return 0;

  const rawNorm = normalizeSearchText(name);
  if (!rawNorm) return Infinity;

  const stripped = stripNameTitle(rawNorm);
  const tokens = stripped.split(' ').filter(Boolean);
  const queryTokens = q.split(' ').filter(Boolean);

  if (queryTokens.length === 0) return 0;

  if (stripped === q || rawNorm === q) return 0;

  if (queryTokens.length === 1) {
    const qt = queryTokens[0];

    // Highest priority: exact match on first name
    if (tokens[0] === qt) return 1;
    // Next priority: first name starts with query
    if (tokens[0]?.startsWith(qt) || stripped.startsWith(qt) || rawNorm.startsWith(qt)) {
      return 2;
    }

    // Earlier name tokens (2nd name, 3rd name, ...) strictly beat last name
    let bestTokenRank = Infinity;
    for (let i = 1; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === qt) {
        bestTokenRank = Math.min(bestTokenRank, 10 + i * 2);
        break;
      }
      if (tok.startsWith(qt)) {
        bestTokenRank = Math.min(bestTokenRank, 11 + i * 2);
      }
    }
    if (bestTokenRank < Infinity) return bestTokenRank;

    // Substring inside first name still ranks ahead of substring inside later names
    if (tokens[0]?.includes(qt)) return 40;

    const subIdx = stripped.indexOf(qt);
    if (subIdx >= 0) return 50 + Math.min(subIdx, 40);

    const rawIdx = rawNorm.indexOf(qt);
    if (rawIdx >= 0) return 55 + Math.min(rawIdx, 40);

    return Infinity;
  }

  // Multi-word query (e.g. "احمد مح")
  if (stripped.startsWith(q) || rawNorm.startsWith(q)) return 2;

  // Check sequential token prefix match starting from the first name
  if (tokens.length >= queryTokens.length) {
    let startsAtFirst = true;
    for (let i = 0; i < queryTokens.length; i++) {
      if (!tokens[i].startsWith(queryTokens[i])) {
        startsAtFirst = false;
        break;
      }
    }
    if (startsAtFirst) return 3;
  }

  // Check if all query tokens match token prefixes anywhere in the name
  const matchIndices: number[] = [];
  let allPrefixMatch = true;
  for (const qt of queryTokens) {
    const idx = tokens.findIndex((tok) => tok.startsWith(qt));
    if (idx === -1) {
      allPrefixMatch = false;
      break;
    }
    matchIndices.push(idx);
  }
  if (allPrefixMatch) {
    // First query token matching first name gets top multi-word priority
    if (matchIndices[0] === 0) return 5;
    return 10 + matchIndices[0] * 2;
  }

  const phraseIdx = stripped.indexOf(q);
  if (phraseIdx >= 0) return 50 + Math.min(phraseIdx, 40);

  if (queryTokens.every((qt) => stripped.includes(qt) || rawNorm.includes(qt))) {
    return tokens[0]?.includes(queryTokens[0]) ? 58 : 65;
  }

  return Infinity;
}

/**
 * Scores a record against primary name fields (prioritizing first name)
 * and optional secondary fields (phone, file number, email, department, etc.).
 */
export function scoreRecordMatch(
  rawQuery: string,
  primaryNames: Array<string | null | undefined>,
  secondaryFields: Array<string | null | undefined> = []
): number {
  const q = normalizeSearchText(rawQuery);
  if (!q) return 0;

  let best = Infinity;
  for (let i = 0; i < primaryNames.length; i++) {
    const s = scoreNameMatch(primaryNames[i], q);
    if (s < Infinity) {
      // Slight tie-breaker bonus for the very first primary name (e.g. patient over doctor)
      const adjusted = s + i * 0.25;
      if (adjusted < best) best = adjusted;
    }
  }
  if (best < Infinity) return best;

  for (let i = 0; i < secondaryFields.length; i++) {
    const fieldNorm = normalizeSearchText(secondaryFields[i]);
    if (!fieldNorm) continue;
    if (fieldNorm === q) return 95;
    if (fieldNorm.startsWith(q)) return 98;
    if (fieldNorm.includes(q)) return 100 + i * 0.1;
  }

  // Fallback for multi-word queries spanning name + secondary field
  const queryTokens = q.split(' ').filter(Boolean);
  if (queryTokens.length > 1) {
    const combined = normalizeSearchText(
      [...primaryNames, ...secondaryFields].filter(Boolean).join(' ')
    );
    if (queryTokens.every((qt) => combined.includes(qt))) {
      return 110;
    }
  }

  return Infinity;
}

/**
 * Filters and stably ranks items by name search relevance,
 * prioritizing matches on the first name before middle/last names.
 */
export function filterAndRankByName<T>(
  items: readonly T[],
  rawQuery: string,
  getPrimaryNames: (item: T) => Array<string | null | undefined>,
  getSecondaryFields?: (item: T) => Array<string | null | undefined>,
  tieBreaker?: (a: T, b: T) => number
): T[] {
  const q = normalizeSearchText(rawQuery);
  if (!q) {
    return tieBreaker ? [...items].sort(tieBreaker) : [...items];
  }

  const scored: Array<{ item: T; score: number; index: number }> = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const score = scoreRecordMatch(
      q,
      getPrimaryNames(item),
      getSecondaryFields ? getSecondaryFields(item) : []
    );
    if (score < Infinity) {
      scored.push({ item, score, index });
    }
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (tieBreaker) {
      const tb = tieBreaker(a.item, b.item);
      if (tb !== 0) return tb;
    }
    return a.index - b.index;
  });

  return scored.map((entry) => entry.item);
}
