/**
 * Tiny Persian-aware fuzzy matcher. No dependencies, no debounce, no index to
 * maintain: callers pass the current list and the function ranks it in one
 * synchronous pass. Matching is a subsequence match per token (like fzf), so
 * "شرک" finds "شرکت", "حمل و" finds "حمل‌ونقل", and Arabic/Persian letter
 * variants are treated as the same character.
 */

import { toEnglishDigits } from "./money.ts";

const FOLD: Record<string, string> = {
  ي: "ی",
  ى: "ی",
  ئ: "ی",
  ك: "ک",
  ة: "ه",
  ۀ: "ه",
  أ: "ا",
  إ: "ا",
  آ: "ا",
  ؤ: "و",
};

const DROP = /[\u064B-\u065F\u0670\u0640]/; // diacritics + tatweel

export interface FuzzyMatch {
  score: number;
  /** Indices in the original (un-normalized) text to highlight. */
  indices: number[];
}

function foldChar(ch: string): string {
  return FOLD[ch] ?? ch;
}

/**
 * Normalize for searching while keeping a map back to original indices, so the
 * picker can highlight the matched characters of "حمل‌ونقل" correctly even
 * though ZWNJ became a space.
 */
function normalizeWithMap(input: string): { text: string; map: number[] } {
  const chars = Array.from(toEnglishDigits(input));
  let text = "";
  const map: number[] = [];
  let previousSpace = true; // also trims leading space

  for (let index = 0; index < chars.length; index += 1) {
    const raw = chars[index]!;
    if (raw === "\u200c" || raw === "\u200d" || /\s/.test(raw)) {
      if (!previousSpace) {
        text += " ";
        map.push(index);
        previousSpace = true;
      }
      continue;
    }
    if (DROP.test(raw)) continue;
    const folded = foldChar(raw).toLowerCase();
    for (const part of Array.from(folded)) {
      text += part;
      map.push(index);
    }
    previousSpace = false;
  }

  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    map.pop();
  }
  return { text, map };
}

/** Normalized, comparable form of a string (also used for duplicate checks). */
export function normalizeSearch(input: string): string {
  return normalizeWithMap(input).text;
}

function isBoundary(text: string, index: number): boolean {
  if (index === 0) return true;
  const previous = text[index - 1]!;
  return previous === " " || previous === "-" || previous === "_" || previous === "·";
}

function matchToken(token: string, text: string): FuzzyMatch | null {
  if (!token) return { score: 0, indices: [] };

  const exact = text.indexOf(token);
  if (exact >= 0) {
    const indices: number[] = [];
    for (let i = exact; i < exact + token.length; i += 1) indices.push(i);
    let score = 100 + token.length * 4;
    if (exact === 0) score += 40;
    else if (isBoundary(text, exact)) score += 24;
    return { score, indices };
  }

  let best: FuzzyMatch | null = null;
  for (let start = 0; start < text.length; start += 1) {
    if (text[start] !== token[0]) continue;
    const indices = [start];
    let cursor = start + 1;
    let complete = true;
    for (let qi = 1; qi < token.length; qi += 1) {
      let found = -1;
      for (let ti = cursor; ti < text.length; ti += 1) {
        if (text[ti] === token[qi]) {
          found = ti;
          break;
        }
      }
      if (found === -1) {
        complete = false;
        break;
      }
      indices.push(found);
      cursor = found + 1;
    }
    if (!complete) continue;

    let score = token.length * 4;
    for (let i = 0; i < indices.length; i += 1) {
      const index = indices[i]!;
      if (isBoundary(text, index)) score += i === 0 ? 18 : 12;
      if (i > 0) {
        const gap = index - indices[i - 1]! - 1;
        score += gap === 0 ? 10 : -Math.min(gap, 6);
      }
    }
    score -= Math.min(indices[0]!, 8);
    if (!best || score > best.score) best = { score, indices };
  }
  return best;
}

/** Score one query against one label. Returns null when the query does not match. */
export function matchText(query: string, text: string): FuzzyMatch | null {
  const normalizedQuery = normalizeSearch(query);
  if (!normalizedQuery) return { score: 0, indices: [] };

  const haystack = normalizeWithMap(text);
  const tokens = normalizedQuery.split(" ").filter(Boolean);
  let score = 0;
  const matched = new Set<number>();

  for (const token of tokens) {
    const result = matchToken(token, haystack.text);
    if (!result) return null;
    score += result.score;
    for (const index of result.indices) matched.add(index);
  }

  const whole = haystack.text.indexOf(normalizedQuery);
  if (whole >= 0) {
    score += 30;
    for (let i = whole; i < whole + normalizedQuery.length; i += 1) matched.add(i);
  }

  const indices = [...matched]
    .map((index) => haystack.map[index])
    .filter((index): index is number => index !== undefined);
  return { score, indices: [...new Set(indices)].sort((a, b) => a - b) };
}

export interface FuzzyResult<T> extends FuzzyMatch {
  item: T;
}

/** Rank items by how well their label matches the query. */
export function filterFuzzy<T>(
  items: T[],
  query: string,
  labelOf: (item: T) => string,
): FuzzyResult<T>[] {
  if (!normalizeSearch(query)) {
    return items.map((item) => ({ item, score: 0, indices: [] }));
  }
  const results: FuzzyResult<T>[] = [];
  for (const item of items) {
    const match = matchText(query, labelOf(item));
    if (match) results.push({ item, ...match });
  }
  return results.sort((a, b) => b.score - a.score);
}
