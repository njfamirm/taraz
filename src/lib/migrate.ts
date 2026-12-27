/**
 * Cleanup and forward migration for legacy backups and databases:
 * - OTP/security messages are never transactions. If an OTP row was active and
 *   its real "برداشت/واریز" counterpart sits in the ignored pile, the active
 *   row adopts the real message (keeping notes, tags and splits).
 * - Zero-amount / unreadable rows are removed.
 * - Every remaining transaction gets a `flow` (see flow.ts).
 * - Splits belonging to removed transactions are dropped.
 */

import type { Split, Tag, Transaction, TxFlow } from "../db/types.ts";
import { isOtpMessage } from "./sms.ts";
import { FLOWS, inferFlow, isFlow } from "./flow.ts";

export type LegacyTransaction = Omit<Transaction, "flow"> & { flow?: string };

export interface MigrationReport {
  transactionsBefore: number;
  transactionsAfter: number;
  recoveredOtp: number;
  droppedOtp: number;
  droppedUnreadable: number;
  droppedOrphanSplits: number;
  flows: Record<TxFlow, number>;
}

export interface MigratedData {
  transactions: Transaction[];
  splits: Split[];
  report: MigrationReport;
}

const MATCH_WINDOW_MS = 6 * 3_600_000;

function emptyFlowCounts(): Record<TxFlow, number> {
  return Object.fromEntries(FLOWS.map((flow) => [flow, 0])) as Record<TxFlow, number>;
}

export function migrateData(input: {
  transactions: LegacyTransaction[];
  tags: Tag[];
  splits: Split[];
}): MigratedData {
  const tagTitle = new Map(input.tags.map((tag) => [tag.id, tag.title]));
  const report: MigrationReport = {
    transactionsBefore: input.transactions.length,
    transactionsAfter: 0,
    recoveredOtp: 0,
    droppedOtp: 0,
    droppedUnreadable: 0,
    droppedOrphanSplits: 0,
    flows: emptyFlowCounts(),
  };

  const dropped = new Set<string>();
  const ignored = input.transactions.filter((tx) => tx.status === "ignored");
  const usedIgnored = new Set<string>();
  let next: LegacyTransaction[] = input.transactions.map((tx) => ({ ...tx }));

  // Active OTP purchase rows: swap in the real bank withdrawal/deposit when one
  // exists in the ignored pile, so the transaction survives with its tags.
  for (let i = 0; i < next.length; i += 1) {
    const tx = next[i]!;
    if (tx.status === "ignored" || !isOtpMessage(tx.rawText ?? "")) continue;
    const real = ignored.find(
      (candidate) =>
        !usedIgnored.has(candidate.id) &&
        candidate.status === "ignored" &&
        !isOtpMessage(candidate.rawText ?? "") &&
        candidate.amount > 0 &&
        candidate.parseConfidence > 0 &&
        candidate.amount === tx.amount &&
        candidate.direction === tx.direction &&
        Math.abs(candidate.occurredAt - tx.occurredAt) <= MATCH_WINDOW_MS,
    );
    if (!real) continue;
    usedIgnored.add(real.id);
    dropped.add(real.id);
    next[i] = {
      ...tx,
      rawText: real.rawText,
      rawSender: real.rawSender,
      occurredAt: real.occurredAt,
      balanceAfter: real.balanceAfter,
      parseConfidence: real.parseConfidence,
    };
    report.recoveredOtp += 1;
  }

  const kept: Transaction[] = [];
  for (const tx of next) {
    if (dropped.has(tx.id)) continue;
    if (isOtpMessage(tx.rawText ?? "")) {
      dropped.add(tx.id);
      report.droppedOtp += 1;
      continue;
    }
    if (!(tx.amount > 0) || !(tx.parseConfidence > 0)) {
      dropped.add(tx.id);
      report.droppedUnreadable += 1;
      continue;
    }
    const flow: TxFlow = isFlow(tx.flow)
      ? tx.flow
      : inferFlow(
          {
            direction: tx.direction,
            tagIds: tx.tagIds ?? [],
            splitId: tx.splitId ?? null,
          },
          (tx.tagIds ?? [])
            .map((id) => tagTitle.get(id))
            .filter((title): title is string => Boolean(title)),
        );
    report.flows[flow] += 1;
    kept.push({ ...tx, flow } as Transaction);
  }

  const txIds = new Set(kept.map((tx) => tx.id));
  const keptSplits = input.splits.filter((split) => {
    if (txIds.has(split.transactionId)) return true;
    report.droppedOrphanSplits += 1;
    return false;
  });
  const splitIds = new Set(keptSplits.map((split) => split.id));
  const transactions = kept.map((tx) =>
    tx.splitId && !splitIds.has(tx.splitId) ? { ...tx, splitId: null } : tx,
  );
  report.transactionsAfter = transactions.length;
  return { transactions, splits: keptSplits, report };
}
