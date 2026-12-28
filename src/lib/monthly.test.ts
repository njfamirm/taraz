import { expect, test } from "vite-plus/test";
import type { Project, Split, Tag, Transaction } from "../db/types.ts";
import { parseSms } from "./sms.ts";
import {
  buildMonthlyReport,
  buildOverviewReport,
  buildTodaySummary,
  buildTrend,
  monthRange,
} from "./monthly.ts";

const NOW = new Date(2026, 11, 27).getTime(); // 1405/10/06
const DAY = 86_400_000;

function tx(
  patch: Partial<Transaction> & Pick<Transaction, "id" | "amount" | "occurredAt">,
): Transaction {
  const direction = patch.direction ?? "out";
  return {
    direction,
    flow: direction === "in" ? "income" : "expense",
    balanceAfter: null,
    accountId: null,
    counterparty: null,
    rawText: null,
    rawSender: null,
    source: "manual",
    status: "categorized",
    projectId: null,
    tagIds: [],
    note: null,
    splitId: null,
    parseConfidence: 1,
    createdAt: patch.occurredAt,
    updatedAt: patch.occurredAt,
    ...patch,
  };
}

const range = monthRange(NOW, 0);

const project: Project = {
  id: "p1",
  title: "شرکت",
  color: "#000",
  kind: "client",
  defaultReimbursable: true,
  archived: false,
};
const tag: Tag = { id: "t1", title: "خوراک", color: "#f00", archived: false };

const transactions = [
  tx({
    id: "a",
    amount: 2_000_000,
    occurredAt: range.from + 3_600_000,
    projectId: "p1",
    tagIds: ["t1"],
  }),
  tx({
    id: "b",
    amount: 500_000,
    occurredAt: range.from + DAY,
    tagIds: ["t1"],
  }),
  tx({ id: "in", amount: 1_000_000, direction: "in", occurredAt: range.from + 2 * DAY }),
  // Non-living-expense flows: none of these belong in living expense.
  tx({
    id: "gold",
    amount: 3_000_000,
    flow: "investment",
    occurredAt: range.from,
    tagIds: ["t1"],
  }),
  tx({
    id: "khums",
    amount: 1_500_000,
    flow: "giving",
    occurredAt: range.from + DAY,
    tagIds: ["t1"],
  }),
  tx({
    id: "loan",
    amount: 2_500_000,
    flow: "debt",
    occurredAt: range.from + DAY,
  }),
  tx({
    id: "transfer",
    amount: 4_000_000,
    flow: "transfer",
    occurredAt: range.from + DAY,
  }),
  tx({ id: "ignored", amount: 9_000_000, status: "ignored", occurredAt: range.from }),
  tx({ id: "old", amount: 7_000_000, occurredAt: range.from - DAY }),
];

const splits: Split[] = [
  {
    id: "s1",
    transactionId: "a",
    mode: "full-claim",
    shares: [{ personId: "h1", amount: 2_000_000, settledAt: null, settlementNote: null }],
  },
];

const input = { transactions, splits, projects: [project], tags: [tag] };

test("monthRange knows the Jalali month length and today's day", () => {
  expect(range.daysInMonth).toBe(30);
  expect(range.todayDay).toBe(6);
  expect(monthRange(NOW, -1).todayDay).toBeNull();
});

test("monthly totals separate living expense, giving, investment and debt", () => {
  const report = buildMonthlyReport({ ...input, now: NOW, offset: 0 });
  expect(report.count).toBe(7);
  expect(report.totals.income).toBe(1_000_000);
  expect(report.totals.expense).toBe(2_500_000);
  expect(report.totals.realExpense).toBe(500_000);
  expect(report.totals.giving).toBe(1_500_000);
  expect(report.totals.investment).toBe(3_000_000);
  expect(report.totals.debt).toBe(2_500_000);
  expect(report.totals.transfers).toBe(4_000_000);
  expect(report.totals.net).toBe(1_000_000 - 500_000 - 1_500_000);
  expect(report.savingsRate).toBe(-100);
});

test("daily buckets put each transaction on its Jalali day and keep flows apart", () => {
  const report = buildMonthlyReport({ ...input, now: NOW, offset: 0 });
  expect(report.daily[0]?.expense).toBe(0); // full-claim day has 0 real expense
  expect(report.daily[0]?.count).toBe(2); // full-claim + gold; ignored/old excluded
  expect(report.daily[1]?.expense).toBe(500_000);
  expect(report.daily[2]?.income).toBe(1_000_000);
});

test("breakdowns only include living expense, not investment or giving", () => {
  const report = buildMonthlyReport({ ...input, now: NOW, offset: 0 });
  expect(report.byTag).toEqual([
    { id: "t1", label: "خوراک", color: "#f00", amount: 500_000, count: 2 },
  ]);
  const trend = buildTrend(transactions, splits, NOW, 6);
  expect(trend).toHaveLength(6);
  expect(trend.at(-1)?.expense).toBe(500_000);
  expect(trend.at(-1)?.income).toBe(1_000_000);
});

test("all-months overview covers the full range and groups by month", () => {
  const earlier = tx({
    id: "prev",
    amount: 900_000,
    occurredAt: monthRange(NOW, -1).from + 3_600_000,
  });
  const overview = buildOverviewReport({
    ...input,
    transactions: [...transactions, earlier],
  });
  expect(overview.months).toHaveLength(2);
  expect(overview.months[1]?.totals.realExpense).toBe(500_000);
  expect(overview.months[0]?.totals.realExpense).toBe(7_900_000); // old + earlier
  expect(overview.totals.realExpense).toBe(8_400_000);
  expect(overview.averageMonthlyExpense).toBe(4_200_000);
});

test("today summary only counts today's living expense", () => {
  const today = buildTodaySummary({
    transactions: [tx({ id: "today", amount: 300_000, occurredAt: NOW + 1000 })],
    splits: [],
    now: NOW,
  });
  expect(today.expense).toBe(300_000);
  expect(today.count).toBe(1);
});

test("an outgoing SMS transfer does not inflate today's living expense", () => {
  const parsed = parseSms({
    id: "sms",
    sender: "1000",
    body: "بانک کشاورزی انتقال به 627760*3029 مبلغ 82,000,000 رمز 9918201",
    receivedAt: NOW,
  });
  expect(parsed).toMatchObject({ amount: 82_000_000, direction: "out", flow: "transfer" });
  const today = buildTodaySummary({
    transactions: [
      tx({
        id: "transfer",
        amount: parsed!.amount,
        direction: parsed!.direction,
        flow: parsed!.flow,
        occurredAt: NOW,
      }),
    ],
    splits: [],
    now: NOW,
  });
  expect(today.expense).toBe(0);
  expect(today.count).toBe(1);
});
