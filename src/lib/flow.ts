/**
 * Flow is the accounting nature of a transaction, separate from what it was for
 * (project/tags). Only `expense` and `giving` reduce net worth on the spending
 * side; `investment`, `debt` and `transfer` move value between buckets and must
 * not be counted as living expenses.
 */

import type { TxFlow } from "../db/types.ts";
import { normalizeSearch } from "./fuzzy.ts";

export const FLOWS: TxFlow[] = [
  "expense",
  "income",
  "giving",
  "investment",
  "debt",
  "transfer",
  "adjustment",
];

export const FLOW_META: Record<TxFlow, { label: string; hint: string; color: string }> = {
  expense: { label: "هزینه", hint: "خرج زندگی", color: "#4B6FE0" },
  income: { label: "درآمد", hint: "حقوق و درآمد واقعی", color: "#4BE0A6" },
  giving: { label: "بخشش", hint: "خمس، زکات، صدقه، صله، هدیه", color: "#E04B7A" },
  investment: { label: "سرمایه‌گذاری", hint: "طلا، ارز، سهام، پس‌انداز", color: "#9B4BE0" },
  debt: { label: "بدهی و تسویه", hint: "وام، قرض، تسویه با اشخاص", color: "#E0764B" },
  transfer: { label: "انتقال", hint: "بین حساب‌های خودم", color: "#4BB2E0" },
  adjustment: { label: "عودت و اصلاح", hint: "برگشت وجه، اصلاح اشتباه", color: "#8B8B9E" },
};

export function isFlow(value: unknown): value is TxFlow {
  return typeof value === "string" && (FLOWS as string[]).includes(value);
}

export function defaultFlowFor(direction: "in" | "out"): TxFlow {
  return direction === "in" ? "income" : "expense";
}

/** Legacy tags that already told us the nature of a transaction. */
const GIVING_WORDS = ["وجوهات", "خمس", "زکات", "صدقه", "صله", "هدیه", "کفاره", "نذر"];
const INVESTMENT_WORDS = ["سرمایه"];
const DEBT_WORDS = ["وام", "قرض", "بدهی", "گوساله"];

/** Extra legacy debt markers that are not the word "وام" itself. */
const DEBT_TAGS = ["گوساله"];

function hasWord(titles: string[], words: string[]): boolean {
  return titles.some((title) => words.some((word) => title.includes(word)));
}

/**
 * Infer a flow for rows imported before the field existed. Tags are the primary
 * signal; direction is the fallback. An incoming transaction linked to a person
 * split is a settlement, not income.
 */
export function inferFlow(
  tx: {
    direction: "in" | "out";
    tagIds: string[];
    splitId?: string | null;
  },
  tagTitles: Iterable<string>,
): TxFlow {
  const titles = [...tagTitles].map((title) => normalizeSearch(title));
  const giving = hasWord(titles, GIVING_WORDS);
  const investment = hasWord(titles, INVESTMENT_WORDS);
  const debtWord = hasWord(titles, DEBT_WORDS);
  const debtTag = hasWord(titles, DEBT_TAGS);
  // A clothing purchase financed by an instalment plan still has a consumption
  // tag next to "وام"; the purchase is an expense, only the repayment is debt.
  const debtOnly =
    debtTag ||
    (debtWord && titles.every((title) => DEBT_WORDS.some((word) => title.includes(word))));

  if (tx.direction === "in") {
    if (tx.splitId) return "debt"; // an incoming repayment assigned to a person
    if (giving) return "giving";
    return "income";
  }

  if (giving) return "giving";
  if (investment) return "investment";
  if (debtOnly) return "debt";
  return "expense";
}
