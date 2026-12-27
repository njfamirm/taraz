import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { Person, Share, Split, SplitMode, Transaction } from "../db/types.ts";
import { computeShares, validateSplit, type ShareInput } from "../lib/split.ts";
import { formatToman, parseTomanInput } from "../lib/money.ts";
import { createPerson, setSplit, updateTransaction } from "../db/repo.ts";
import { pickColor } from "../lib/colors.ts";
import { FuzzyPicker, type PickerItem } from "./FuzzyPicker.tsx";

const MODE_LABELS: Record<SplitMode, string> = {
  "full-claim": "کامل به عهده‌ی دیگری",
  equal: "دنگی",
  percent: "درصدی",
  exact: "مبلغ دقیق",
};

const ME = "__me__";

/** Editing state: which people take part, and their percent/exact value. */
interface Row {
  personId: string | null;
  value: string;
}

export function SplitEditor({
  tx,
  split,
  people,
  onClose,
}: {
  tx: Transaction;
  split: Split | undefined;
  people: Person[];
  onClose: () => void;
}) {
  const [mode, setMode] = useState<SplitMode>(
    split?.mode ?? (tx.direction === "in" ? "full-claim" : "equal"),
  );
  const [rows, setRows] = useState<Row[]>(() =>
    initialRows(split, split?.mode ?? (tx.direction === "in" ? "full-claim" : "equal")),
  );
  const [error, setError] = useState<string | null>(null);
  const isIncoming = tx.direction === "in";

  const participants = useMemo<ShareInput[]>(
    () =>
      rows.map((row) => ({
        personId: row.personId,
        value:
          mode === "exact"
            ? (parseTomanInput(row.value) ?? 0)
            : Number(row.value.replace(/[^\d.]/g, "")) || 0,
      })),
    [rows, mode],
  );

  const preview = useMemo<Share[]>(() => {
    try {
      return computeShares(mode, tx.amount, participants);
    } catch {
      return [];
    }
  }, [mode, tx.amount, participants]);

  function addParticipant(personId: string | null) {
    setRows((current) => {
      if (mode === "full-claim") {
        return personId === null ? [] : [{ personId, value: "" }];
      }
      return current.some((row) => row.personId === personId)
        ? current.filter((row) => row.personId !== personId)
        : [...current, { personId, value: "" }];
    });
  }

  async function createAndAdd(title: string) {
    const personId = await createPerson({
      name: title,
      color: pickColor(people.length),
      kind: "person",
    });
    setRows((current) =>
      mode === "full-claim" ? [{ personId, value: "" }] : [...current, { personId, value: "" }],
    );
  }

  async function save() {
    const problem = validateSplit(mode, tx.amount, participants);
    if (problem) {
      setError(problem);
      return;
    }
    await setSplit(tx.id, { mode, shares: computeShares(mode, tx.amount, participants) });
    if (isIncoming) await updateTransaction(tx.id, { flow: "debt" });
    onClose();
  }

  const pickerItems: PickerItem[] = [
    ...(mode === "full-claim" ? [] : [{ id: ME, title: "خودم", kind: "من" }]),
    ...people.map((person) => ({
      id: person.id,
      title: person.name,
      color: person.color,
    })),
  ];

  const nameOf = (personId: string | null) =>
    personId === null ? "خودم" : (people.find((person) => person.id === personId)?.name ?? "؟");

  return (
    <div className="space-y-3 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/60">
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(MODE_LABELS) as SplitMode[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setMode(key);
              setRows((current) =>
                key === "full-claim"
                  ? current.filter((r) => r.personId !== null).slice(0, 1)
                  : current,
              );
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold ${
              mode === key
                ? "bg-[var(--color-brand)] text-white"
                : "bg-white text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300"
            }`}
          >
            {MODE_LABELS[key]}
          </button>
        ))}
      </div>

      {isIncoming && (
        <p className="text-xs text-[var(--color-positive)]">
          واریز به هر شخص از طلب بازش کم می‌شود.
        </p>
      )}

      <ul className="space-y-1">
        {rows.map((row) => {
          const share = preview.find((item) => item.personId === row.personId);
          return (
            <li key={row.personId ?? "me"} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addParticipant(row.personId)}
                className="flex flex-1 items-center justify-between rounded-lg bg-[var(--color-brand)]/10 px-3 py-2 text-right text-sm font-bold"
              >
                <span>{nameOf(row.personId)}</span>
                <span className="flex items-center gap-2 text-xs font-normal tabular-nums text-neutral-500">
                  {share && formatToman(share.amount)}
                  <X size={13} />
                </span>
              </button>
              {mode === "percent" || mode === "exact" ? (
                <input
                  value={row.value}
                  onChange={(e) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.personId === row.personId ? { ...item, value: e.target.value } : item,
                      ),
                    )
                  }
                  inputMode="numeric"
                  placeholder={mode === "percent" ? "٪" : "تومان"}
                  className="w-24 rounded-lg border border-neutral-300 px-2 py-2 text-sm tabular-nums dark:border-neutral-700 dark:bg-neutral-900"
                />
              ) : null}
            </li>
          );
        })}
      </ul>

      <FuzzyPicker
        items={pickerItems}
        selectedIds={rows.map((row) => row.personId ?? ME)}
        onPick={(item) => addParticipant(item.id === ME ? null : item.id)}
        onCreate={createAndAdd}
        closeOnPick={false}
        placeholder="جست‌وجو یا افزودن شخص…"
        createLabel={(query) => `افزودن شخص «${query}»`}
      />

      <p className="text-xs text-neutral-500">
        مبلغ تراکنش: {formatToman(tx.amount, { unit: true })}
        {!isIncoming && (
          <>
            {" "}
            · سهم شما:{" "}
            {formatToman(preview.find((s) => s.personId === null)?.amount ?? 0, { unit: true })}
          </>
        )}
      </p>

      {error && <p className="text-xs text-red-500">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={save}
          className="flex-1 rounded-lg bg-[var(--color-brand)] py-2 text-sm font-bold text-white"
        >
          ذخیره‌ی تقسیم
        </button>
        {split && (
          <button
            type="button"
            onClick={async () => {
              await setSplit(tx.id, null);
              onClose();
            }}
            className="rounded-lg bg-white px-3 py-2 text-sm dark:bg-neutral-900"
          >
            حذف
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-white px-3 py-2 text-sm dark:bg-neutral-900"
        >
          انصراف
        </button>
      </div>
    </div>
  );
}

function initialRows(split: Split | undefined, mode: SplitMode): Row[] {
  if (!split) return mode === "full-claim" ? [] : [{ personId: null, value: "" }];
  return split.shares.map((share) => ({
    personId: share.personId,
    value: String(Math.round(share.amount / 10)),
  }));
}
