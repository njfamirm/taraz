import { expect, test } from "vite-plus/test";
import type { Split, Tag } from "../db/types.ts";
import { inferFlow } from "./flow.ts";
import { migrateData, type LegacyTransaction } from "./migrate.ts";

const tags: Tag[] = [
  { id: "food", title: "خوراک", color: "#000", archived: false },
  { id: "giving", title: "صدقه", color: "#000", archived: false },
  { id: "khums", title: "وجوهات شرعی", color: "#000", archived: false },
  { id: "sileh", title: "صله", color: "#000", archived: false },
  { id: "gift", title: "هدیه", color: "#000", archived: false },
  { id: "invest", title: "سرمایه گذاری", color: "#000", archived: false },
  { id: "loan", title: "وام", color: "#000", archived: false },
  { id: "self", title: "به خودم رسیدن", color: "#000", archived: false },
  { id: "calf", title: "گوساله", color: "#000", archived: false },
];

function legacy(
  patch: Partial<LegacyTransaction> & Pick<LegacyTransaction, "id">,
): LegacyTransaction {
  const direction = patch.direction ?? "out";
  return {
    amount: 100_000,
    direction,
    occurredAt: 10,
    balanceAfter: null,
    accountId: null,
    counterparty: null,
    rawText: null,
    rawSender: null,
    source: "sms",
    status: "categorized",
    projectId: null,
    tagIds: [],
    note: null,
    splitId: null,
    parseConfidence: 0.9,
    createdAt: 10,
    updatedAt: 10,
    ...patch,
  };
}

test("inferFlow maps legacy tags to giving, investment and debt", () => {
  const flow = (direction: "in" | "out", tagIds: string[], splitId: string | null = null) =>
    inferFlow(
      { direction, tagIds, splitId },
      tagIds.map((id) => tags.find((tag) => tag.id === id)!.title),
    );
  expect(flow("out", ["khums"])).toBe("giving");
  expect(flow("out", ["sileh"])).toBe("giving");
  expect(flow("out", ["giving"])).toBe("giving");
  expect(flow("out", ["gift"])).toBe("giving");
  expect(flow("out", ["invest"])).toBe("investment");
  expect(flow("out", ["loan"])).toBe("debt");
  expect(flow("out", ["calf"])).toBe("debt");
  // A consumption purchase financed by instalments stays an expense.
  expect(flow("out", ["loan", "self"])).toBe("expense");
  expect(flow("in", ["sileh"])).toBe("giving");
  expect(flow("in", [])).toBe("income");
  expect(flow("in", [], "split-1")).toBe("debt");
});

test("migrateData drops unreadable and OTP rows and keeps recovered receipts", () => {
  const splits: Split[] = [
    {
      id: "s-keep",
      transactionId: "otp-active",
      mode: "full-claim",
      shares: [{ personId: "p", amount: 200_000, settledAt: null, settlementNote: null }],
    },
    {
      id: "s-orphan",
      transactionId: "otp-dropped",
      mode: "full-claim",
      shares: [{ personId: "p", amount: 100_000, settledAt: null, settlementNote: null }],
    },
  ];
  const rows: LegacyTransaction[] = [
    legacy({ id: "unreadable", amount: 0, parseConfidence: 0, rawText: "تبلیغات" }),
    legacy({
      id: "otp-active",
      amount: 200_000,
      splitId: "s-keep",
      tagIds: ["invest"],
      occurredAt: 1_000_000,
      rawText: "بلو\nبفرمایید رمز پویا\nخرید طلا\nمبلغ: 200,000 ریال\nرمز: 123",
    }),
    legacy({
      id: "real-receipt",
      status: "ignored",
      amount: 200_000,
      occurredAt: 1_000_000 + 60_000,
      rawText: "بلو\nبرداشت پول\n200,000 ریال از حساب شما پرید.",
    }),
    legacy({
      id: "otp-dropped",
      splitId: "s-orphan",
      rawText: "رمز پویا: 123456\nخرید 100,000 ریال",
    }),
  ];
  const migrated = migrateData({ transactions: rows, tags, splits });
  expect(migrated.transactions.map((row) => row.id)).toEqual(["otp-active"]);
  const kept = migrated.transactions[0]!;
  expect(kept.rawText).toContain("برداشت پول");
  expect(kept.flow).toBe("investment");
  expect(kept.splitId).toBe("s-keep");
  expect(migrated.splits.map((row) => row.id)).toEqual(["s-keep"]);
  expect(migrated.report).toMatchObject({
    recoveredOtp: 1,
    droppedOtp: 1,
    droppedUnreadable: 1,
    droppedOrphanSplits: 1,
  });
});
