import { expect, test } from "vite-plus/test";
import { BACKUP_SCHEMA, backupFilename, parseBackup } from "./backup.ts";

const EMPTY = {
  schema: BACKUP_SCHEMA,
  exportedAt: 0,
  transactions: [],
  accounts: [],
  projects: [],
  tags: [],
  people: [],
  splits: [],
  settings: [],
};

test("a well-formed backup round-trips", () => {
  expect(parseBackup(JSON.stringify(EMPTY)).schema).toBe(BACKUP_SCHEMA);
});

test("junk fails loudly instead of half-importing", () => {
  expect(() => parseBackup("nope")).toThrow("JSON");
  expect(() => parseBackup('{"schema":"other"}')).toThrow("تراز");
  const { splits: _dropped, ...missing } = EMPTY;
  expect(() => parseBackup(JSON.stringify(missing))).toThrow("splits");
});

test("a v1 backup is cleaned and migrated to flows", () => {
  const legacy = {
    ...EMPTY,
    schema: "taraz.backup.v1",
    tags: [{ id: "t-giving", title: "صدقه", color: "#000", archived: false }],
    transactions: [
      {
        id: "old-unreadable",
        amount: 0,
        direction: "out",
        occurredAt: 1,
        status: "ignored",
        source: "sms",
        parseConfidence: 0,
        tagIds: [],
        rawText: "بلو\nتبلیغات",
      },
      {
        id: "otp",
        amount: 1_000,
        direction: "in",
        occurredAt: 2,
        status: "categorized",
        source: "sms",
        parseConfidence: 0.9,
        tagIds: [],
        rawText: "بلو\nبفرمایید رمز پویا\nخرید\nمبلغ: 1000 ریال\nرمز: 123",
      },
      {
        id: "giving",
        amount: 500_000,
        direction: "out",
        occurredAt: 3,
        status: "categorized",
        source: "sms",
        parseConfidence: 0.9,
        tagIds: ["t-giving"],
        rawText: "برداشت پول",
      },
    ],
  };
  const parsed = parseBackup(JSON.stringify(legacy));
  expect(parsed.schema).toBe(BACKUP_SCHEMA);
  expect(parsed.transactions.map((row) => row.id)).toEqual(["giving"]);
  expect(parsed.transactions[0]?.flow).toBe("giving");
});

test("the filename carries the date", () => {
  expect(backupFilename(Date.UTC(2025, 0, 9))).toBe("taraz-backup-2025-01-09.json");
});
