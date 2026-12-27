/**
 * Monthly report math for the Summary screen. Everything is computed from the
 * same transactions and splits the rest of the app uses — no stored aggregates.
 */

import { addMonths, endOfMonth, getDate, getDaysInMonth, startOfMonth } from "date-fns-jalali";
import type { Direction, Project, Split, Tag, Transaction } from "../db/types.ts";
import { realExpense, totalOpenClaims } from "./split.ts";

export interface MonthRange {
  offset: number;
  /** Inclusive epoch ms. */
  from: number;
  /** Exclusive epoch ms. */
  to: number;
  daysInMonth: number;
  /** Today's Jalali day number when this is the current month, otherwise null. */
  todayDay: number | null;
}

export function monthRange(now: number, offset: number): MonthRange {
  const start = startOfMonth(now);
  const anchor = addMonths(start, offset);
  const from = anchor.getTime();
  const to = endOfMonth(anchor).getTime() + 1;
  const currentStart = start.getTime();
  return {
    offset,
    from,
    to,
    daysInMonth: getDaysInMonth(anchor),
    todayDay: from === currentStart ? getDate(now) : null,
  };
}

export interface DayBucket {
  day: number;
  ts: number;
  /** Rial. */
  expense: number;
  /** Rial. */
  income: number;
  count: number;
}

export interface CategoryTotal {
  id: string;
  label: string;
  color: string;
  /** Rial, real expense (claims excluded). */
  amount: number;
  count: number;
}

export interface LargestExpense {
  id: string;
  label: string;
  /** Rial. */
  amount: number;
  realAmount: number;
  occurredAt: number;
  direction: Direction;
}

export interface MonthlyReport {
  range: MonthRange;
  totals: {
    income: number;
    expense: number;
    realExpense: number;
    net: number;
    openClaims: number;
  };
  daily: DayBucket[];
  byProject: CategoryTotal[];
  byTag: CategoryTotal[];
  largest: LargestExpense[];
  count: number;
  pending: number;
  averageDaily: number;
}

export interface TrendPoint {
  offset: number;
  from: number;
  expense: number;
  income: number;
}

export function buildMonthlyReport(input: {
  transactions: Transaction[];
  splits: Split[];
  projects: Project[];
  tags: Tag[];
  now: number;
  offset: number;
}): MonthlyReport {
  const { transactions, splits, projects, tags, now, offset } = input;
  const range = monthRange(now, offset);
  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
  const mine = (tx: Transaction) => realExpense(tx, splitByTx.get(tx.id));
  const directionByTx = new Map(transactions.map((tx) => [tx.id, tx.direction]));
  const directionOf = (id: string) => directionByTx.get(id);

  const active = transactions.filter(
    (tx) =>
      tx.occurredAt >= range.from &&
      tx.occurredAt < range.to &&
      tx.status !== "ignored" &&
      !(tx.source === "sms" && tx.parseConfidence === 0),
  );
  const outgoing = active.filter((tx) => tx.direction === "out");
  const incoming = active.filter((tx) => tx.direction === "in");

  const income = sum(incoming, (tx) => tx.amount);
  const expense = sum(outgoing, (tx) => tx.amount);
  const real = sum(outgoing, mine);

  const daily: DayBucket[] = Array.from({ length: range.daysInMonth }, (_, index) => ({
    day: index + 1,
    ts: 0,
    expense: 0,
    income: 0,
    count: 0,
  }));
  for (const tx of active) {
    const day = getDate(tx.occurredAt);
    const bucket = daily[day - 1];
    if (!bucket) continue;
    bucket.count += 1;
    if (tx.direction === "in") bucket.income += tx.amount;
    else bucket.expense += mine(tx);
  }
  // A stable timestamp for each day lets the chart label the selected bar.
  for (const bucket of daily) {
    bucket.ts = jalaliDayTs(range, bucket.day);
  }

  const byProject = [
    ...projects.map((project) => ({
      id: project.id,
      label: project.title,
      color: project.color,
      amount: sum(
        outgoing.filter((tx) => tx.projectId === project.id),
        mine,
      ),
      count: outgoing.filter((tx) => tx.projectId === project.id).length,
    })),
    {
      id: "__none__",
      label: "بدون پروژه",
      color: "var(--color-ink-faint)",
      amount: sum(
        outgoing.filter((tx) => tx.projectId === null),
        mine,
      ),
      count: outgoing.filter((tx) => tx.projectId === null).length,
    },
  ]
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const byTag = tags
    .map((tag) => {
      const rows = outgoing.filter((tx) => tx.tagIds.includes(tag.id));
      return {
        id: tag.id,
        label: tag.title,
        color: tag.color,
        amount: sum(rows, mine),
        count: rows.length,
      };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const projectTitle = new Map(projects.map((project) => [project.id, project.title]));
  const largest = [...outgoing]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((tx) => ({
      id: tx.id,
      label: describe(tx, projectTitle),
      amount: tx.amount,
      realAmount: mine(tx),
      occurredAt: tx.occurredAt,
      direction: tx.direction,
    }));

  const elapsedDays = Math.min(range.daysInMonth, range.todayDay ?? range.daysInMonth);

  return {
    range,
    totals: {
      income,
      expense,
      realExpense: real,
      net: income - real,
      openClaims: totalOpenClaims(splits, directionOf),
    },
    daily,
    byProject,
    byTag,
    largest,
    count: active.length,
    pending: active.filter((tx) => tx.status === "pending").length,
    averageDaily: elapsedDays > 0 ? Math.round(real / elapsedDays) : 0,
  };
}

/** Real expense and income for the last `count` months ending with the current month. */
export function buildTrend(
  transactions: Transaction[],
  splits: Split[],
  now: number,
  count = 6,
): TrendPoint[] {
  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
  const mine = (tx: Transaction) => realExpense(tx, splitByTx.get(tx.id));
  const active = transactions.filter(
    (tx) => tx.status !== "ignored" && !(tx.source === "sms" && tx.parseConfidence === 0),
  );
  const points: TrendPoint[] = [];
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const range = monthRange(now, offset);
    const rows = active.filter((tx) => tx.occurredAt >= range.from && tx.occurredAt < range.to);
    points.push({
      offset,
      from: range.from,
      expense: sum(
        rows.filter((tx) => tx.direction === "out"),
        mine,
      ),
      income: sum(
        rows.filter((tx) => tx.direction === "in"),
        (tx) => tx.amount,
      ),
    });
  }
  return points;
}

function jalaliDayTs(range: MonthRange, day: number): number {
  const start = new Date(range.from);
  // Find the timestamp whose Jalali day number is `day` by walking from the
  // month start. Months are at most 31 days, so this stays trivial.
  for (let step = 0; step <= 31; step += 1) {
    const candidate = start.getTime() + step * 86_400_000;
    if (candidate >= range.to) break;
    if (getDate(candidate) === day) return candidate;
  }
  return range.from;
}

function sum<T>(rows: T[], value: (row: T) => number): number {
  return rows.reduce((total, row) => total + value(row), 0);
}

function describe(tx: Transaction, projects: Map<string, string>): string {
  const parts = [tx.counterparty, tx.note, tx.projectId ? projects.get(tx.projectId) : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? [...new Set(parts)].join(" · ") : "بدون عنوان";
}
