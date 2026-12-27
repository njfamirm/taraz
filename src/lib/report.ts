/**
 * The AI-ready export (PRD 4.6).
 *
 * Two renderings of one report: Markdown for reading in a chat, compact JSON for
 * precise analysis. Both are self-describing — they state their unit, their
 * calendar, and what "real expense" means — so the model never has to guess, and
 * both are stripped of raw SMS text, card tails and account ids. Titles and
 * notes the user wrote stay, because that is where the meaning is.
 */

import { format as formatJalali } from "date-fns-jalali";
import type { Person, Project, Split, Tag, Transaction, TxFlow } from "../db/types.ts";
import { rialToToman } from "./money.ts";
import { FLOWS, FLOW_META } from "./flow.ts";
import { openClaims as openClaimsFor, realExpense } from "./split.ts";

export interface ReportInput {
  transactions: Transaction[];
  splits: Split[];
  projects: Project[];
  tags: Tag[];
  people: Person[];
  from: number;
  /** Exclusive. */
  to: number;
}

export interface Breakdown {
  label: string;
  expense: number;
  count: number;
}

export interface FlowBreakdown {
  flow: TxFlow;
  label: string;
  /** Net outflow in Toman (out − in). */
  amount: number;
  count: number;
}

export interface Report {
  period: { fromJalali: string; toJalali: string };
  totals: {
    income: number;
    expense: number;
    realExpense: number;
    giving: number;
    investment: number;
    debt: number;
    transfers: number;
    adjustments: number;
    net: number;
  };
  byProject: Breakdown[];
  byTag: Breakdown[];
  byFlow: FlowBreakdown[];
  /** One entry per day that had activity: [jalali date, income, expense]. */
  daily: { date: string; income: number; expense: number }[];
  openClaims: { person: string; amount: number }[];
  largest: {
    date: string;
    amount: number;
    direction: "in" | "out";
    flow: TxFlow;
    label: string;
  }[];
  quality: { transactions: number; pending: number };
}

const LARGEST_COUNT = 10;

function jalali(ts: number): string {
  return formatJalali(ts, "yyyy/MM/dd");
}

/** Everything in the report is Toman, rounded — the model reads money, not Rial. */
function toman(rial: number): number {
  return rialToToman(rial);
}

export function buildReport(input: ReportInput): Report {
  const { splits, projects, tags, people, from, to } = input;
  const inRange = input.transactions.filter(
    (tx) =>
      tx.occurredAt >= from &&
      tx.occurredAt < to &&
      tx.status !== "ignored" &&
      // Legacy unreadable rows are not transactions and must never be counted.
      !(tx.source === "sms" && tx.parseConfidence === 0),
  );
  const splitByTx = new Map(splits.map((split) => [split.transactionId, split]));
  const mine = (tx: Transaction) => realExpense(tx, splitByTx.get(tx.id));

  const expenseRows = inRange.filter((tx) => tx.flow === "expense");
  const outgoing = expenseRows.filter((tx) => tx.direction === "out");
  const incomingExpense = expenseRows.filter((tx) => tx.direction === "in");
  const incomeTotal =
    sum(
      inRange.filter((tx) => tx.flow === "income" && tx.direction === "in"),
      (tx) => tx.amount,
    ) -
    sum(
      inRange.filter((tx) => tx.flow === "income" && tx.direction === "out"),
      (tx) => tx.amount,
    );
  const expenseTotal = sum(outgoing, (tx) => tx.amount) - sum(incomingExpense, (tx) => tx.amount);
  const realTotal = sum(outgoing, mine) - sum(incomingExpense, (tx) => tx.amount);
  const netOutflow = (flow: TxFlow) =>
    sum(
      inRange.filter((tx) => tx.flow === flow),
      (tx) => (tx.direction === "in" ? -tx.amount : tx.amount),
    );
  const giving = netOutflow("giving");
  const investment = netOutflow("investment");
  const debt = netOutflow("debt");
  const transfers = netOutflow("transfer");
  const adjustments =
    sum(
      inRange.filter((tx) => tx.flow === "adjustment" && tx.direction === "in"),
      (tx) => tx.amount,
    ) -
    sum(
      inRange.filter((tx) => tx.flow === "adjustment" && tx.direction === "out"),
      (tx) => tx.amount,
    );

  const byProject = projects
    .map((project) =>
      breakdown(
        project.title,
        outgoing.filter((tx) => tx.projectId === project.id),
        mine,
      ),
    )
    .concat(
      breakdown(
        "بدون پروژه",
        outgoing.filter((tx) => tx.projectId === null),
        mine,
      ),
    )
    .filter((row) => row.count > 0)
    .sort((a, b) => b.expense - a.expense);

  const byTag = tags
    .map((tag) =>
      breakdown(
        tag.title,
        outgoing.filter((tx) => tx.tagIds.includes(tag.id)),
        mine,
      ),
    )
    .filter((row) => row.count > 0)
    .sort((a, b) => b.expense - a.expense);

  const byFlow: FlowBreakdown[] = FLOWS.map((flow) => {
    const rows = inRange.filter((tx) => tx.flow === flow);
    return {
      flow,
      label: FLOW_META[flow].label,
      amount: toman(netOutflow(flow)),
      count: rows.length,
    };
  }).filter((row) => row.count > 0);

  const days = new Map<string, { income: number; expense: number }>();
  for (const tx of inRange) {
    const key = jalali(tx.occurredAt);
    const day = days.get(key) ?? { income: 0, expense: 0 };
    if (tx.flow === "income" && tx.direction === "in") day.income += toman(tx.amount);
    else if (tx.flow === "expense") {
      day.expense += toman(tx.direction === "out" ? mine(tx) : -tx.amount);
    }
    days.set(key, day);
  }

  // Claims are a running balance, not a period figure: what is open is open
  // regardless of when the transaction behind it happened. Incoming deposits
  // assigned to a person subtract from what they owe.
  const directionByTx = new Map(input.transactions.map((tx) => [tx.id, tx.direction]));
  const directionOf = (transactionId: string) => directionByTx.get(transactionId);
  const openClaims = people
    .map((person) => ({
      person: person.name,
      amount: toman(openClaimsFor(splits, person.id, directionOf)),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const projectTitle = new Map(projects.map((p) => [p.id, p.title]));
  const tagTitle = new Map(tags.map((t) => [t.id, t.title]));
  const largest = [...inRange]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, LARGEST_COUNT)
    .map((tx) => ({
      date: jalali(tx.occurredAt),
      amount: toman(tx.amount),
      direction: tx.direction,
      flow: tx.flow,
      label: describe(tx, projectTitle, tagTitle),
    }));

  return {
    period: { fromJalali: jalali(from), toJalali: jalali(to - 1) },
    totals: {
      income: toman(incomeTotal),
      expense: toman(expenseTotal),
      realExpense: toman(realTotal),
      giving: toman(giving),
      investment: toman(investment),
      debt: toman(debt),
      transfers: toman(transfers),
      adjustments: toman(adjustments),
      net: toman(incomeTotal - realTotal - giving + adjustments),
    },
    byProject,
    byTag,
    byFlow,
    daily: [...days.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, day]) => ({ date, ...day })),
    openClaims,
    largest,
    quality: {
      transactions: inRange.length,
      pending: inRange.filter((tx) => tx.status === "pending").length,
    },
  };
}

function breakdown(
  label: string,
  rows: Transaction[],
  mine: (tx: Transaction) => number,
): Breakdown {
  return { label, expense: toman(sum(rows, mine)), count: rows.length };
}

function sum<T>(rows: T[], value: (row: T) => number): number {
  return rows.reduce((total, row) => total + value(row), 0);
}

/** A human label built only from what the user wrote or chose. */
function describe(
  tx: Transaction,
  projects: Map<string, string>,
  tags: Map<string, string>,
): string {
  const parts = [
    tx.note,
    tx.counterparty,
    tx.projectId ? projects.get(tx.projectId) : null,
    ...tx.tagIds.map((id) => tags.get(id) ?? null),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? [...new Set(parts)].join(" · ") : "بدون توضیح";
}

const PREAMBLE = [
  "همه‌ی مبالغ به **تومان** است.",
  "تاریخ‌ها **شمسی (جلالی)** هستند.",
  '"هزینه‌ی واقعی" یعنی هزینه‌ی زندگی پس از کم کردن طلب‌ها؛ خرید طلا/سرمایه‌گذاری، بخشش (خمس، صدقه، صله، هدیه)، بدهی/وام و انتقال بین حساب‌ها هزینه‌ی زندگی نیستند.',
  '"بخشش" و "سرمایه‌گذاری" و "بدهی" جریان‌های جدا هستند؛ "خالص" = درآمد − هزینه‌ی واقعی − بخشش + عودت‌ها.',
];

export function renderMarkdown(report: Report): string {
  const lines: string[] = [];
  lines.push(`# گزارش مالی ${report.period.fromJalali} تا ${report.period.toJalali}`, "");
  lines.push(...PREAMBLE.map((line) => `- ${line}`), "");

  lines.push("## جمع کل", "");
  lines.push("| عنوان | تومان |", "| --- | --- |");
  lines.push(`| درآمد | ${report.totals.income} |`);
  lines.push(`| هزینه‌ی زندگی (ناخالص) | ${report.totals.expense} |`);
  lines.push(`| هزینه‌ی زندگی (واقعی) | ${report.totals.realExpense} |`);
  lines.push(`| بخشش | ${report.totals.giving} |`);
  lines.push(`| سرمایه‌گذاری | ${report.totals.investment} |`);
  lines.push(`| بدهی و وام | ${report.totals.debt} |`);
  lines.push(`| انتقال بین حساب‌ها | ${report.totals.transfers} |`);
  lines.push(`| عودت/اصلاح | ${report.totals.adjustments} |`);
  lines.push(`| خالص | ${report.totals.net} |`, "");

  lines.push(...table("به تفکیک پروژه", report.byProject));
  lines.push(...table("به تفکیک برچسب", report.byTag));
  if (report.byFlow.length > 0) {
    lines.push("## به تفکیک ماهیت", "");
    lines.push("| ماهیت | خروجی خالص (تومان) | تعداد |", "| --- | --- | --- |");
    lines.push(...report.byFlow.map((row) => `| ${row.label} | ${row.amount} | ${row.count} |`));
    lines.push("");
  }

  if (report.daily.length > 0) {
    lines.push("## روزانه", "");
    lines.push("| تاریخ | درآمد | هزینه |", "| --- | --- | --- |");
    lines.push(...report.daily.map((day) => `| ${day.date} | ${day.income} | ${day.expense} |`));
    lines.push("");
  }

  if (report.openClaims.length > 0) {
    lines.push("## طلب‌های باز", "");
    lines.push("| شخص | تومان |", "| --- | --- |");
    lines.push(...report.openClaims.map((row) => `| ${row.person} | ${row.amount} |`));
    lines.push("");
  }

  if (report.largest.length > 0) {
    lines.push("## بزرگ‌ترین تراکنش‌ها", "");
    lines.push("| تاریخ | جهت | تومان | شرح |", "| --- | --- | --- | --- |");
    lines.push(
      ...report.largest.map(
        (tx) =>
          `| ${tx.date} | ${tx.direction === "in" ? "ورودی" : "خروجی"} | ${tx.amount} | ${tx.label} |`,
      ),
    );
    lines.push("");
  }

  lines.push("## کیفیت داده", "");
  lines.push(
    `- ${report.quality.transactions} تراکنش در این بازه`,
    `- ${report.quality.pending} تراکنش هنوز دسته‌بندی نشده`,
    "",
  );

  return lines.join("\n");
}

function table(title: string, rows: Breakdown[]): string[] {
  if (rows.length === 0) return [];
  return [
    `## ${title}`,
    "",
    "| عنوان | هزینه‌ی واقعی (تومان) | تعداد |",
    "| --- | --- | --- |",
    ...rows.map((row) => `| ${row.label} | ${row.expense} | ${row.count} |`),
    "",
  ];
}

export function renderJson(report: Report): string {
  return JSON.stringify(
    {
      schema: "taraz.report.v2",
      unit: "toman",
      calendar: "jalali",
      definitions: {
        realExpense:
          "living expense: user's own share, reimbursable claims excluded; excludes investment, giving, debt and transfers",
        net: "income - realExpense - giving + adjustments",
        giving: "khums, zakat, charity, sileh, gifts (net outflow)",
        investment: "gold, currency, stocks, savings (asset transfer, not an expense)",
      },
      ...report,
    },
    null,
    0,
  );
}
