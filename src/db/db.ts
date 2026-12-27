import Dexie, { type EntityTable } from "dexie";
import type { Account, Person, Project, Setting, Split, Tag, Transaction } from "./types.ts";
import { migrateData } from "../lib/migrate.ts";

export class TarazDB extends Dexie {
  transactions!: EntityTable<Transaction, "id">;
  accounts!: EntityTable<Account, "id">;
  projects!: EntityTable<Project, "id">;
  tags!: EntityTable<Tag, "id">;
  people!: EntityTable<Person, "id">;
  splits!: EntityTable<Split, "id">;
  settings!: EntityTable<Setting, "key">;

  constructor() {
    super("taraz");
    this.version(1).stores({
      transactions:
        "id, occurredAt, status, direction, accountId, projectId, splitId, *tagIds, [rawSender+occurredAt]",
      accounts: "id, bankKey, last4, archived",
      projects: "id, kind, archived",
      tags: "id, title, archived",
      people: "id, kind",
      splits: "id, transactionId",
      settings: "key",
    });
    // Parsing is code, not user-editable rules (PRD 4.2), so the table it would
    // have lived in is gone. Dexie needs the drop declared to remove it.
    this.version(2).stores({ parseRules: null });
    // Category rules are gone too (see 4.4): SMS gets filed by hand, so there is
    // no rule set to keep, and the table goes with it.
    this.version(3).stores({ categoryRules: null });
    // Unreadable SMS were once kept as zero-amount pending rows. They are not
    // transactions and must not be counted, so clear the ones already stored.
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table("transactions")
          .filter(
            (row: { source?: string; parseConfidence?: number }) =>
              row.source === "sms" && row.parseConfidence === 0,
          )
          .delete();
      });
    // Flow ("what kind of money movement is this") arrived after the first
    // backups. This upgrade also cleans OTP/unreadable rows and assigns flows
    // to existing transactions, using the same routine as backup import.
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        const transactions = await tx.table("transactions").toArray();
        const tags = await tx.table("tags").toArray();
        const splits = await tx.table("splits").toArray();
        const migrated = migrateData({ transactions, tags, splits });
        await tx.table("transactions").clear();
        await tx.table("transactions").bulkPut(migrated.transactions);
        await tx.table("splits").clear();
        await tx.table("splits").bulkPut(migrated.splits);
      });
  }
}

export const db = new TarazDB();
