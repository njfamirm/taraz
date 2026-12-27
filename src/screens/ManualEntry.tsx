import { useState } from "react";
import { X } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { createProject, createTag, createTransaction, listProjects, listTags } from "../db/repo.ts";
import type { Direction, TxFlow } from "../db/types.ts";
import { parseTomanInput } from "../lib/money.ts";
import { toDateTimeLocal } from "../lib/date.ts";
import { pickColor } from "../lib/colors.ts";
import { FLOWS, FLOW_META, defaultFlowFor } from "../lib/flow.ts";
import { FuzzyPicker } from "../components/FuzzyPicker.tsx";

export function ManualEntry({ onDone }: { onDone: () => void }) {
  const projects = useLiveQuery(listProjects, [], []);
  const tags = useLiveQuery(listTags, [], []);

  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<Direction>("out");
  const [flow, setFlow] = useState<TxFlow>("expense");
  const [counterparty, setCounterparty] = useState("");
  const [when, setWhen] = useState(() => toDateTimeLocal(Date.now()));
  const [note, setNote] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function addProject(title: string) {
    const id = await createProject({
      title,
      color: pickColor(projects.length),
      kind: "other",
      defaultReimbursable: false,
      archived: false,
    });
    setProjectId(id);
  }

  async function addTag(title: string) {
    const id = await createTag({ title, color: pickColor(tags.length), archived: false });
    setTagIds((current) => [...current, id]);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const rial = parseTomanInput(amount);
    if (rial === null || rial <= 0) {
      setError("مبلغ معتبر نیست");
      return;
    }
    await createTransaction({
      amount: rial,
      direction,
      flow,
      occurredAt: new Date(when).getTime(),
      counterparty: counterparty.trim() || null,
      note: note.trim() || null,
      projectId,
      tagIds,
      source: "manual",
    });
    onDone();
  }

  const selectedProject = projects.find((project) => project.id === projectId);
  const selectedTags = tags.filter((tag) => tagIds.includes(tag.id));

  return (
    <form onSubmit={submit} className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-2">
        {(["out", "in"] as const).map((dir) => (
          <button
            key={dir}
            type="button"
            onClick={() => {
              setDirection(dir);
              if (flow === "expense" || flow === "income") setFlow(defaultFlowFor(dir));
            }}
            className={`rounded-lg py-2 text-sm font-bold ${
              direction === dir
                ? "bg-[var(--color-brand)] text-white"
                : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
            }`}
          >
            {dir === "out" ? "برداشت" : "واریز"}
          </button>
        ))}
      </div>

      <div>
        <span className="text-xs text-neutral-500">ماهیت تراکنش</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {FLOWS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFlow(key)}
              style={flow === key ? { borderColor: FLOW_META[key].color } : undefined}
              className={`chip tap ${
                flow === key
                  ? "chip-brand border-2 bg-[var(--color-surface)] text-[var(--color-ink)]"
                  : ""
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: FLOW_META[key].color }} />
              {FLOW_META[key].label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[var(--color-ink-faint)]">{FLOW_META[flow].hint}</p>
      </div>

      <label className="block">
        <span className="text-xs text-neutral-500">مبلغ (تومان)</span>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="numeric"
          autoFocus
          className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-lg tabular-nums dark:border-neutral-700 dark:bg-neutral-800"
        />
      </label>

      <label className="block">
        <span className="text-xs text-neutral-500">طرف حساب</span>
        <input
          value={counterparty}
          onChange={(e) => setCounterparty(e.target.value)}
          className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
        />
      </label>

      <div>
        <span className="text-xs text-neutral-500">پروژه</span>
        <div className="mt-1 space-y-2">
          {selectedProject && (
            <button
              type="button"
              onClick={() => setProjectId(null)}
              style={{ borderColor: selectedProject.color }}
              className="inline-flex items-center gap-1 rounded-full border-2 px-3 py-1 text-xs font-bold"
            >
              <span className="size-2 rounded-full" style={{ background: selectedProject.color }} />
              {selectedProject.title}
              <X size={12} />
            </button>
          )}
          <FuzzyPicker
            items={projects.map((project) => ({
              id: project.id,
              title: project.title,
              color: project.color,
            }))}
            selectedIds={projectId ? [projectId] : []}
            onPick={(item) => setProjectId(projectId === item.id ? null : item.id)}
            onCreate={addProject}
            placeholder="جست‌وجو یا افزودن پروژه…"
            createLabel={(query) => `افزودن پروژه «${query}»`}
          />
        </div>
      </div>

      <div>
        <span className="text-xs text-neutral-500">برچسب‌ها</span>
        <div className="mt-1 space-y-2">
          {selectedTags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedTags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setTagIds((current) => current.filter((id) => id !== tag.id))}
                  style={{ borderColor: tag.color }}
                  className="inline-flex items-center gap-1 rounded-full border-2 px-3 py-1 text-xs font-bold"
                >
                  <span className="size-2 rounded-full" style={{ background: tag.color }} />
                  {tag.title}
                  <X size={12} />
                </button>
              ))}
            </div>
          )}
          <FuzzyPicker
            items={tags.map((tag) => ({ id: tag.id, title: tag.title, color: tag.color }))}
            selectedIds={tagIds}
            onPick={(item) =>
              setTagIds((current) =>
                current.includes(item.id)
                  ? current.filter((id) => id !== item.id)
                  : [...current, item.id],
              )
            }
            onCreate={addTag}
            closeOnPick={false}
            placeholder="جست‌وجو یا افزودن برچسب…"
            createLabel={(query) => `افزودن برچسب «${query}»`}
          />
        </div>
      </div>

      <label className="block">
        <span className="text-xs text-neutral-500">زمان</span>
        <input
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
        />
      </label>

      <label className="block">
        <span className="text-xs text-neutral-500">یادداشت</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-800"
        />
      </label>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          className="flex-1 rounded-lg bg-[var(--color-brand)] py-2.5 font-bold text-white"
        >
          ثبت
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-neutral-100 px-4 py-2.5 dark:bg-neutral-800"
        >
          انصراف
        </button>
      </div>
    </form>
  );
}
