/**
 * Report math for the Summary screen. Everything is computed from transactions
 * and splits — no stored aggregates. Flows decide what counts as living expense
 * versus giving/investment/debt/transfer, so buying gold does not inflate the
 * cost of living.
 */

import {
  addMonths,
  endOfDay,
  endOfMonth,
  getDate,
  getDaysInMonth,
  startOfDay,
  startOfMonth,
} from "date-fns-jalali";
import type { Direction, Project, Split, Tag, Transaction, TxFlow } from "../db/types.ts";
import { FLOWS, FLOW_META } from "./flow.ts";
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
  /** Rial, real living expense for the day. */
  expense: number;
  /** Rial, real income for the day. */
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

export interface FlowBreakdown {
  flow: TxFlow;
  label: string;
  color: string;
  /** Net outflow in Rial: out − in for this flow. */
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

export interface FlowTotals {
  /** Rial. Income flow, incoming minus outgoing. */
  income: number;
  /** Rial. Gross living expense (claims not removed). */
  expense: number;
  /** Rial. Living expense after removing claims. */
  realExpense: number;
  /** Rial. Giving flow net outflow (خمس، صدقه، صله، هدیه). */
  giving: number;
  /** Rial. Investment flow net outflow (طلا، ارز، سهام…). */
  investment: number;
  /** Rial. Debt/loan flow net outflow. */
  debt: number;
  /** Rial. Own-account transfer net outflow (excluded from reports). */
  transfers: number;
  /** Rial. Refund/adjustment inflow net of outflow. */
  adjustments: number;
  /** Rial. Net worth change: income − living expense − giving + adjustments. */
  net: number;
  /** Rial. Open claims across all time (not period-bound). */
  openClaims: number;
}

export interface MonthlyReport {
  range: MonthRange;
  totals: FlowTotals;
  daily: DayBucket[];
  byProject: CategoryTotal[];
  byTag: CategoryTotal[];
  byFlow: FlowBreakdown[];
  largest: LargestExpense[];
  count: number;
  pending: number;
  averageDaily: number;
  /** net / income, as a percentage; null when there is no income. */
  savingsRate: number | null;
}

export interface MonthSummary {
  from: number;
  to: number;
  totals: FlowTotals;
  count: number;
  pending: number;
}

export interface OverviewReport {
  from: number | null;
  to: number | null;
  months: MonthSummary[];
  totals: FlowTotals;
  byProject: CategoryTotal[];
  byTag: CategoryTotal[];
  byFlow: FlowBreakdown[];
  largest: LargestExpense[];
  count: number;
  pending: number;
  averageMonthlyExpense: number;
  savingsRate: number | null;
}

export interface TrendPoint {
  offset: number;
  from: number;
  expense: number;
  income: number;
}

export interface TodaySummary {
  expense: number;
  income: number;
  count: number;
}

export interface ReportInput {
  transactions: Transaction[];
  splits: Split[];
  projects: Project[];
  tags: Tag[];
}

function isCountable(tx: Transaction): boolean {
  return tx.status !== "ignored" && !(tx.source === "sms" && tx.parseConfidence === 0);
}

function sum<T>(rows: T[], value: (row: T) => number): number {
  return rows.reduce((total, row) => total + value(row), 0);
}

function netOutflow(rows: Transaction[], flow: TxFlow): number {
  return sum(
    rows.filter((tx) => tx.flow === flow),
    (tx) => (tx.direction === "in" ? -tx.amount : tx.amount),
  );
}

function summarize(
  active: Transaction[],
  splits: Split[],
  projects: Project[],
  tags: Tag[],
  openClaims: number,
) {
  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
  const mine = (tx: Transaction) => realExpense(tx, splitByTx.get(tx.id));

  const expenseRows = active.filter((tx) => tx.flow === "expense");
  const expenseOut = expenseRows.filter((tx) => tx.direction === "out");
  const expenseIn = expenseRows.filter((tx) => tx.direction === "in");

  const realExpenseTotal = sum(expenseOut, mine) - sum(expenseIn, (tx) => tx.amount);
  const expenseGross = sum(expenseOut, (tx) => tx.amount) - sum(expenseIn, (tx) => tx.amount);
  const incomeTotal =
    sum(
      active.filter((tx) => tx.flow === "income" && tx.direction === "in"),
      (tx) => tx.amount,
    ) -
    sum(
      active.filter((tx) => tx.flow === "income" && tx.direction === "out"),
      (tx) => tx.amount,
    );
  const adjustments =
    sum(
      active.filter((tx) => tx.flow === "adjustment" && tx.direction === "in"),
      (tx) => tx.amount,
    ) -
    sum(
      active.filter((tx) => tx.flow === "adjustment" && tx.direction === "out"),
      (tx) => tx.amount,
    );
  const giving = netOutflow(active, "giving");
  const investment = netOutflow(active, "investment");
  const debt = netOutflow(active, "debt");
  const transfers = netOutflow(active, "transfer");
  const net = incomeTotal - realExpenseTotal - giving + adjustments;

  const totals: FlowTotals = {
    income: incomeTotal,
    expense: expenseGross,
    realExpense: realExpenseTotal,
    giving,
    investment,
    debt,
    transfers,
    adjustments,
    net,
    openClaims,
  };

  const byProject = [
    ...projects.map((project) => {
      const rows = expenseOut.filter((tx) => tx.projectId === project.id);
      return {
        id: project.id,
        label: project.title,
        color: project.color,
        amount: sum(rows, mine),
        count: rows.length,
      };
    }),
    {
      id: "__none__",
      label: "بدون پروژه",
      color: "var(--color-ink-faint)",
      amount: sum(
        expenseOut.filter((tx) => tx.projectId === null),
        mine,
      ),
      count: expenseOut.filter((tx) => tx.projectId === null).length,
    },
  ]
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const byTag = tags
    .map((tag) => {
      const rows = expenseOut.filter((tx) => tx.tagIds.includes(tag.id));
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

  const byFlow: FlowBreakdown[] = FLOWS.map((flow) => {
    const rows = active.filter((tx) => tx.flow === flow);
    return {
      flow,
      label: FLOW_META[flow].label,
      color: FLOW_META[flow].color,
      amount: netOutflow(active, flow),
      count: rows.length,
    };
  }).filter((row) => row.count > 0);

  const projectTitle = new Map(projects.map((project) => [project.id, project.title]));
  const largest = [...expenseOut]
    .map((tx) => ({
      id: tx.id,
      label: describe(tx, projectTitle),
      amount: tx.amount,
      realAmount: mine(tx),
      occurredAt: tx.occurredAt,
      direction: tx.direction,
    }))
    .filter((row) => row.realAmount > 0)
    .sort((a, b) => b.realAmount - a.realAmount)
    .slice(0, 5);

  return { totals, byProject, byTag, byFlow, largest };
}

export function buildMonthlyReport(
  input: ReportInput & { now: number; offset: number },
): MonthlyReport {
  const { transactions, splits, projects, tags, now, offset } = input;
  const range = monthRange(now, offset);
  const directionByTx = new Map(transactions.map((tx) => [tx.id, tx.direction]));
  const directionOf = (id: string) => directionByTx.get(id);
  const active = transactions.filter(
    (tx) => tx.occurredAt >= range.from && tx.occurredAt < range.to && isCountable(tx),
  );
  const summary = summarize(active, splits, projects, tags, totalOpenClaims(splits, directionOf));

  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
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
    if (tx.flow === "expense") {
      bucket.expense += tx.direction === "out" ? realExpense(tx, splitByTx.get(tx.id)) : -tx.amount;
    } else if (tx.flow === "income") {
      bucket.income += tx.direction === "in" ? tx.amount : -tx.amount;
    }
  }
  for (const bucket of daily) bucket.ts = jalaliDayTs(range, bucket.day);

  const elapsedDays = Math.min(range.daysInMonth, range.todayDay ?? range.daysInMonth);
  const totals = summary.totals;
  return {
    range,
    totals,
    daily,
    byProject: summary.byProject,
    byTag: summary.byTag,
    byFlow: summary.byFlow,
    largest: summary.largest,
    count: active.length,
    pending: active.filter((tx) => tx.status === "pending").length,
    averageDaily: elapsedDays > 0 ? Math.round(totals.realExpense / elapsedDays) : 0,
    savingsRate: totals.income > 0 ? Math.round((totals.net / totals.income) * 100) : null,
  };
}

export function buildOverviewReport(input: ReportInput): OverviewReport {
  const { transactions, splits, projects, tags } = input;
  const directionByTx = new Map(transactions.map((tx) => [tx.id, tx.direction]));
  const directionOf = (id: string) => directionByTx.get(id);
  const countable = transactions.filter(isCountable);
  const openClaims = totalOpenClaims(splits, directionOf);

  if (countable.length === 0) {
    const empty = summarize([], splits, projects, tags, openClaims);
    return {
      from: null,
      to: null,
      months: [],
      totals: empty.totals,
      byProject: [],
      byTag: [],
      byFlow: [],
      largest: [],
      count: 0,
      pending: 0,
      averageMonthlyExpense: 0,
      savingsRate: null,
    };
  }

  const times = countable.map((tx) => tx.occurredAt);
  const firstMonth = startOfMonth(Math.min(...times));
  const lastMonth = startOfMonth(Math.max(...times));
  const months: MonthSummary[] = [];
  for (
    let cursor = firstMonth;
    cursor.getTime() <= lastMonth.getTime();
    cursor = addMonths(cursor, 1)
  ) {
    const from = cursor.getTime();
    const to = endOfMonth(cursor).getTime() + 1;
    const rows = countable.filter((tx) => tx.occurredAt >= from && tx.occurredAt < to);
    const summary = summarize(rows, splits, projects, tags, openClaims);
    months.push({
      from,
      to,
      totals: summary.totals,
      count: rows.length,
      pending: rows.filter((tx) => tx.status === "pending").length,
    });
  }

  const from = firstMonth.getTime();
  const to = endOfMonth(lastMonth).getTime() + 1;
  const overall = summarize(countable, splits, projects, tags, openClaims);
  return {
    from,
    to,
    months,
    totals: overall.totals,
    byProject: overall.byProject,
    byTag: overall.byTag,
    byFlow: overall.byFlow,
    largest: overall.largest,
    count: countable.length,
    pending: countable.filter((tx) => tx.status === "pending").length,
    averageMonthlyExpense: Math.round(overall.totals.realExpense / months.length),
    savingsRate:
      overall.totals.income > 0
        ? Math.round((overall.totals.net / overall.totals.income) * 100)
        : null,
  };
}

/** Real living expense and income for the last `count` months ending with the current month. */
export function buildTrend(
  transactions: Transaction[],
  splits: Split[],
  now: number,
  count = 6,
): TrendPoint[] {
  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
  const active = transactions.filter(isCountable);
  const points: TrendPoint[] = [];
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const range = monthRange(now, offset);
    const rows = active.filter((tx) => tx.occurredAt >= range.from && tx.occurredAt < range.to);
    points.push({
      offset,
      from: range.from,
      expense: sum(
        rows.filter((tx) => tx.flow === "expense" && tx.direction === "out"),
        (tx) => realExpense(tx, splitByTx.get(tx.id)),
      ),
      income: sum(
        rows.filter((tx) => tx.flow === "income" && tx.direction === "in"),
        (tx) => tx.amount,
      ),
    });
  }
  return points;
}

export function buildTodaySummary(input: {
  transactions: Transaction[];
  splits: Split[];
  now: number;
}): TodaySummary {
  const from = startOfDay(input.now).getTime();
  const to = endOfDay(input.now).getTime() + 1;
  const splitByTx = new Map(input.splits.map((split) => [split.transactionId, split]));
  const rows = input.transactions.filter(
    (tx) => isCountable(tx) && tx.occurredAt >= from && tx.occurredAt < to,
  );
  return {
    expense: sum(
      rows.filter((tx) => tx.flow === "expense" && tx.direction === "out"),
      (tx) => realExpense(tx, splitByTx.get(tx.id)),
    ),
    income: sum(
      rows.filter((tx) => tx.flow === "income" && tx.direction === "in"),
      (tx) => tx.amount,
    ),
    count: rows.length,
  };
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

function describe(tx: Transaction, projects: Map<string, string>): string {
  const parts = [tx.counterparty, tx.note, tx.projectId ? projects.get(tx.projectId) : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? [...new Set(parts)].join(" · ") : "بدون عنوان";
}
