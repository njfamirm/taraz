import { useMemo, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { filterFuzzy, normalizeSearch } from "../lib/fuzzy.ts";

export interface PickerItem {
  id: string;
  title: string;
  color?: string;
  /** Optional small label, e.g. "پروژه" or "برچسب". */
  kind?: string;
}

interface FuzzyPickerProps {
  items: PickerItem[];
  selectedIds?: string[];
  onPick: (item: PickerItem) => void;
  /** Return the created item so it can be shown immediately if selected. */
  onCreate?: (title: string) => Promise<void> | void;
  placeholder?: string;
  createLabel?: (query: string) => string;
  emptyLabel?: string;
  maxResults?: number;
  closeOnPick?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/**
 * Fast search-and-add combobox used everywhere a category is chosen. It ranks
 * in memory on every keystroke (no debounce), highlights matched letters, and
 * always offers "add «query»" when the query is not an existing title.
 */
export function FuzzyPicker({
  items,
  selectedIds = [],
  onPick,
  onCreate,
  placeholder = "جست‌وجو یا افزودن…",
  createLabel = (query) => `افزودن «${query}»`,
  emptyLabel = "چیزی پیدا نشد",
  maxResults = 7,
  closeOnPick = true,
  autoFocus = false,
  className = "",
}: FuzzyPickerProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const matches = useMemo(
    () => filterFuzzy(items, query, (item) => item.title).slice(0, maxResults),
    [items, query, maxResults],
  );
  const exact = useMemo(() => {
    const normalized = normalizeSearch(query);
    return (
      normalized.length > 0 && items.some((item) => normalizeSearch(item.title) === normalized)
    );
  }, [items, query]);
  const canCreate = Boolean(onCreate) && trimmed.length > 0 && !exact;
  const rowCount = matches.length + (canCreate ? 1 : 0);
  const activeRow = rowCount === 0 ? 0 : Math.min(active, rowCount - 1);
  const selected = new Set(selectedIds);

  async function chooseMatch(index: number) {
    const row = matches[index];
    if (!row) return;
    onPick(row.item);
    setQuery("");
    setOpen(!closeOnPick);
    setActive(0);
    // Close cleanly: blur so mobile keyboards dismiss and the next tap on the
    // input fires focus again (otherwise a focused, closed picker cannot reopen).
    if (closeOnPick) inputRef.current?.blur();
    else inputRef.current?.focus();
  }

  async function chooseCreate() {
    if (!onCreate || !trimmed || creating) return;
    setCreating(true);
    try {
      await onCreate(trimmed);
      setQuery("");
      setOpen(false);
      setActive(0);
      inputRef.current?.blur();
    } finally {
      setCreating(false);
    }
  }

  function chooseRow(index: number) {
    if (index < matches.length) void chooseMatch(index);
    else void chooseCreate();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (rowCount === 0 ? 0 : (current + 1) % rowCount));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (rowCount === 0 ? 0 : (current - 1 + rowCount) % rowCount));
    } else if (event.key === "Enter") {
      if (!open || rowCount === 0) return;
      event.preventDefault();
      chooseRow(activeRow);
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery("");
      inputRef.current?.blur();
    }
  }

  const showDropdown = open && (rowCount > 0 || trimmed.length > 0);

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <div className="flex items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--color-brand)] focus-within:ring-4 focus-within:ring-[var(--color-brand)]/10">
        <Search size={16} className="shrink-0 text-[var(--color-ink-faint)]" aria-hidden />
        <input
          ref={inputRef}
          value={query}
          autoFocus={autoFocus}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--color-ink-faint)]"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setActive(0);
              inputRef.current?.focus();
            }}
            className="grid size-6 shrink-0 place-items-center rounded-full text-[var(--color-ink-faint)]"
            aria-label="پاک کردن جست‌وجو"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {showDropdown ? (
        <ul
          role="listbox"
          className="pop-in absolute inset-x-0 top-full z-40 mt-2 max-h-64 overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1.5 shadow-xl shadow-black/10"
          onMouseDown={(event) => event.preventDefault()}
        >
          {matches.map((row, index) => {
            const isSelected = selected.has(row.item.id);
            const isActive = index === activeRow;
            return (
              <li key={row.item.id} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => void chooseMatch(index)}
                  onMouseEnter={() => setActive(index)}
                  className={`tap flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-right text-sm ${
                    isActive
                      ? "bg-[var(--color-raised)]"
                      : "hover:bg-[var(--color-raised)] active:bg-[var(--color-raised)]"
                  }`}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: row.item.color ?? "var(--color-ink-faint)" }}
                  />
                  <span className={`min-w-0 flex-1 truncate ${isSelected ? "font-bold" : ""}`}>
                    <Highlight text={row.item.title} indices={row.indices} />
                  </span>
                  {isSelected ? (
                    <Check size={15} className="shrink-0 text-[var(--color-brand)]" />
                  ) : row.item.kind ? (
                    <span className="shrink-0 text-[10px] text-[var(--color-ink-faint)]">
                      {row.item.kind}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}

          {canCreate ? (
            <li role="option" aria-selected={false}>
              <button
                type="button"
                disabled={creating}
                onClick={() => void chooseCreate()}
                onMouseEnter={() => setActive(matches.length)}
                className={`tap flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-right text-sm font-bold text-[var(--color-brand)] ${
                  activeRow === matches.length ? "bg-[var(--color-brand-soft)]" : ""
                }`}
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--color-brand-soft)]">
                  <Plus size={15} />
                </span>
                <span className="truncate">{createLabel(trimmed)}</span>
              </button>
            </li>
          ) : null}

          {rowCount === 0 ? (
            <li className="px-3 py-3 text-center text-xs text-[var(--color-ink-faint)]">
              {emptyLabel}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function Highlight({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <>{text}</>;
  const matched = new Set(indices);
  const chars = Array.from(text);
  return (
    <>
      {chars.map((char, index) =>
        matched.has(index) ? (
          <mark key={index} className="bg-transparent font-extrabold text-[var(--color-brand)]">
            {char}
          </mark>
        ) : (
          <span key={index}>{char}</span>
        ),
      )}
    </>
  );
}
