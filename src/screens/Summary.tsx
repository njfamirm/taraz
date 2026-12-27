import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { format as formatJalali } from "date-fns-jalali";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  ReceiptText,
} from "lucide-react";
import type { Transaction } from "../db/types.ts";
import { listProjects, listSplits, listTags } from "../db/repo.ts";
import { formatToman, rialToToman, toPersianDigits } from "../lib/money.ts";
import { formatJalaliDate, formatJalaliMonth } from "../lib/date.ts";
import { buildMonthlyReport, buildTrend, type CategoryTotal } from "../lib/monthly.ts";
import { Export } from "./Export.tsx";

/** Monthly dashboard: numbers, one daily chart and a six-month trend. */
export function Summary({ transactions }: { transactions: Transaction[] }) {
  const [now] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<"expense" | "income">("expense");
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const splits = useLiveQuery(listSplits, [], []);
  const projects = useLiveQuery(listProjects, [], []);
  const tags = useLiveQuery(listTags, [], []);

  function changeMonth(next: number) {
    setOffset(next);
    setSelectedDay(null);
  }

  const report = useMemo(
    () => buildMonthlyReport({ transactions, splits, projects, tags, now, offset }),
    [transactions, splits, projects, tags, now, offset],
  );
  const trend = useMemo(
    () => buildTrend(transactions, splits, now, 6),
    [transactions, splits, now],
  );

  const monthLabel = formatJalaliMonth(report.range.from);
  const monthName = toPersianDigits(formatJalali(report.range.from, "MMMM"));
  const selectedBucket =
    report.daily.find((bucket) => bucket.day === selectedDay) ??
    (report.range.todayDay ? report.daily[report.range.todayDay - 1] : undefined);

  const values = report.daily.map((bucket) =>
    metric === "expense" ? bucket.expense : bucket.income,
  );
  const chartMax = Math.max(...values, 1);

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => changeMonth(offset - 1)}
          className="tap grid size-10 place-items-center rounded-full bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
          aria-label="ماه قبل‌تر"
        >
          <ChevronRight size={18} />
        </button>
        <div className="text-center">
          <h2 className="text-base font-bold">{monthLabel}</h2>
          <p className="num mt-0.5 text-[11px] text-[var(--color-ink-faint)]">
            {formatJalaliDate(report.range.from)} تا {formatJalaliDate(report.range.to - 1)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => changeMonth(offset + 1)}
          disabled={offset >= 0}
          className="tap grid size-10 place-items-center rounded-full bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-30"
          aria-label="ماه بعد‌تر"
        >
          <ChevronLeft size={18} />
        </button>
      </div>

      {/* Hero: the one number that matters this month. */}
      <section className="card overflow-hidden p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[var(--color-ink-soft)]">خالص ماه</p>
            <p
              className={`mt-1 flex items-baseline gap-1.5 whitespace-nowrap ${
                report.totals.net >= 0
                  ? "text-[var(--color-positive)]"
                  : "text-[var(--color-danger)]"
              }`}
            >
              <span className="num text-[28px] font-bold leading-none" dir="ltr">
                {formatToman(report.totals.net, { sign: true })}
              </span>
              <span className="text-xs font-bold">تومان</span>
            </p>
            <p className="mt-1 text-[11px] text-[var(--color-ink-faint)]">
              درآمد منهای هزینه‌ی واقعی (بدون طلب‌ها)
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
            <BarChart3 size={20} />
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Stat
            icon={<ArrowDownLeft size={15} />}
            label="درآمد"
            value={report.totals.income}
            tone="positive"
          />
          <Stat
            icon={<ArrowUpRight size={15} />}
            label="هزینه‌ی واقعی"
            value={report.totals.realExpense}
          />
          <Stat label="هزینه‌ی ناخالص" value={report.totals.expense} />
          <Stat
            icon={<HandCoins size={15} />}
            label="طلب باز"
            value={report.totals.openClaims}
            tone="brand"
          />
        </div>
      </section>

      {report.count === 0 ? (
        <section className="card flex flex-col items-center gap-2 p-8 text-center">
          <BarChart3 size={34} className="text-[var(--color-ink-faint)]" />
          <p className="font-bold">این ماه تراکنشی ثبت نشده</p>
          <p className="text-xs text-[var(--color-ink-soft)]">
            با ثبت یا دسته‌بندی تراکنش‌ها، گزارش و نمودار همین‌جا ساخته می‌شود.
          </p>
        </section>
      ) : (
        <>
          <section className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">نمودار روزانه</h3>
                <p className="text-[11px] text-[var(--color-ink-faint)]">
                  {selectedBucket
                    ? `${toPersianDigits(String(selectedBucket.day))} ${monthName} · ${
                        metric === "expense" ? "هزینه‌ی واقعی" : "درآمد"
                      } ${formatToman(metric === "expense" ? selectedBucket.expense : selectedBucket.income, { unit: true })}`
                    : "برای دیدن عدد هر روز روی میله بزن"}
                </p>
              </div>
              <div className="flex rounded-full bg-[var(--color-raised)] p-0.5 text-[11px]">
                {(
                  [
                    ["expense", "هزینه"],
                    ["income", "درآمد"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMetric(key)}
                    className={`rounded-full px-2.5 py-1 font-bold ${
                      metric === key
                        ? "bg-[var(--color-surface)] text-[var(--color-brand)] shadow-sm"
                        : "text-[var(--color-ink-faint)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative mt-4 h-36">
              <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                {[0, 1, 2, 3].map((line) => (
                  <span key={line} className="h-px w-full bg-[var(--color-line)]/70" />
                ))}
              </div>
              <div className="relative flex h-full items-end gap-[2px]">
                {report.daily.map((bucket) => {
                  const value = metric === "expense" ? bucket.expense : bucket.income;
                  const height = Math.max(value > 0 ? 4 : 1, Math.round((value / chartMax) * 100));
                  const isSelected = selectedBucket?.day === bucket.day;
                  const isToday = report.range.todayDay === bucket.day;
                  return (
                    <button
                      key={bucket.day}
                      type="button"
                      onClick={() => setSelectedDay(bucket.day)}
                      title={`${toPersianDigits(String(bucket.day))} ${monthName}`}
                      className="group flex h-full flex-1 items-end focus:outline-none"
                      aria-label={`روز ${toPersianDigits(String(bucket.day))}`}
                    >
                      <span
                        style={{ height: `${height}%` }}
                        className={`w-full rounded-t-[3px] transition-[background-color,opacity] duration-150 ${
                          value > 0
                            ? isSelected
                              ? metric === "expense"
                                ? "bg-[var(--color-brand)]"
                                : "bg-[var(--color-positive)]"
                              : isToday
                                ? "bg-[var(--color-brand)]/70"
                                : metric === "expense"
                                  ? "bg-[var(--color-brand)]/35 group-hover:bg-[var(--color-brand)]/60"
                                  : "bg-[var(--color-positive)]/35 group-hover:bg-[var(--color-positive)]/60"
                            : isSelected
                              ? "bg-[var(--color-line)]"
                              : "bg-[var(--color-raised)]"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="num mt-1.5 flex justify-between px-0.5 text-[10px] text-[var(--color-ink-faint)]">
              <span>۱</span>
              <span>۱۰</span>
              <span>۲۰</span>
              <span>{toPersianDigits(String(report.range.daysInMonth))}</span>
            </div>
          </section>

          {report.byTag.length > 0 && (
            <Breakdown
              title="هزینه به تفکیک برچسب"
              rows={report.byTag}
              total={report.totals.realExpense}
            />
          )}

          {report.byProject.length > 0 && (
            <Breakdown
              title="هزینه به تفکیک پروژه"
              rows={report.byProject}
              total={report.totals.realExpense}
            />
          )}
        </>
      )}

      <section className="card p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">روند ۶ ماه اخیر</h3>
          <span className="text-[11px] text-[var(--color-ink-faint)]">هزینه‌ی واقعی</span>
        </div>
        <div className="mt-3 flex h-28 items-end gap-2">
          {trend.map((point) => {
            const max = Math.max(...trend.map((row) => row.expense), 1);
            const height = Math.max(
              point.expense > 0 ? 6 : 2,
              Math.round((point.expense / max) * 100),
            );
            const active = point.offset === offset;
            return (
              <button
                key={point.offset}
                type="button"
                onClick={() => changeMonth(point.offset)}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                aria-label={formatJalaliMonth(point.from)}
              >
                <span className="num text-[9px] text-[var(--color-ink-faint)]">
                  {point.expense > 0 ? compactToman(point.expense) : ""}
                </span>
                <span
                  style={{ height: `${height}%` }}
                  className={`w-full max-w-9 rounded-t-lg transition-colors ${
                    active
                      ? "bg-[var(--color-brand)]"
                      : "bg-[var(--color-brand)]/25 hover:bg-[var(--color-brand)]/45"
                  }`}
                />
                <span
                  className={`text-[10px] ${
                    active ? "font-bold text-[var(--color-brand)]" : "text-[var(--color-ink-faint)]"
                  }`}
                >
                  {toPersianDigits(formatJalali(point.from, "MMMM"))}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {report.count > 0 && (
        <section className="card p-4">
          <div className="flex items-center gap-2">
            <ReceiptText size={16} className="text-[var(--color-brand)]" />
            <h3 className="text-sm font-bold">گزارش ماه</h3>
          </div>
          <dl className="mt-3 divide-y divide-[var(--color-line)] text-sm">
            <ReportRow label="تعداد تراکنش" value={toPersianDigits(String(report.count))} />
            <ReportRow
              label="میانگین هزینه‌ی روزانه"
              value={formatToman(report.averageDaily, { unit: true })}
            />
            <ReportRow
              label="دسته‌بندی‌نشده"
              value={`${toPersianDigits(String(report.pending))} تراکنش`}
            />
          </dl>

          {report.largest.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold text-[var(--color-ink-soft)]">
                بزرگ‌ترین هزینه‌های ماه
              </p>
              <ul className="space-y-1.5">
                {report.largest.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-[var(--color-ink-soft)]">
                      {row.label}
                      <span className="num ms-1 text-[10px] text-[var(--color-ink-faint)]">
                        {formatJalaliDate(row.occurredAt)}
                      </span>
                    </span>
                    <span className="num shrink-0 font-bold">{formatToman(row.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <Export transactions={transactions} />
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon?: React.ReactNode;
  label: string;
  value: number;
  tone?: "positive" | "brand";
}) {
  return (
    <div className="rounded-2xl bg-[var(--color-raised)] p-3">
      <p className="flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)]">
        {icon}
        {label}
      </p>
      <p
        className={`num mt-1 text-sm font-bold ${
          tone === "positive"
            ? "text-[var(--color-positive)]"
            : tone === "brand"
              ? "text-[var(--color-brand)]"
              : ""
        }`}
      >
        {formatToman(value, { unit: true })}
      </p>
    </div>
  );
}

function Breakdown({
  title,
  rows,
  total,
}: {
  title: string;
  rows: CategoryTotal[];
  total: number;
}) {
  return (
    <section className="card p-4">
      <h3 className="text-sm font-bold">{title}</h3>
      <ul className="mt-3 space-y-3">
        {rows.map((row) => {
          const percent = total > 0 ? Math.round((row.amount / total) * 100) : 0;
          return (
            <li key={row.id}>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: row.color }}
                  />
                  <span className="truncate font-bold">{row.label}</span>
                  <span className="shrink-0 text-[10px] text-[var(--color-ink-faint)]">
                    {toPersianDigits(String(row.count))} تراکنش
                  </span>
                </span>
                <span className="num shrink-0 font-bold">
                  {formatToman(row.amount)}
                  <span className="ms-1 text-[10px] font-normal text-[var(--color-ink-faint)]">
                    {toPersianDigits(String(percent))}٪
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--color-raised)]">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${Math.max(percent, 2)}%`, background: row.color }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReportRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-xs text-[var(--color-ink-soft)]">{label}</dt>
      <dd className="num text-xs font-bold">{value}</dd>
    </div>
  );
}

/** Short Toman label for chart tops, e.g. ۱٫۲م or ۴۵۰ه. */
function compactToman(rial: number): string {
  const toman = rialToToman(rial);
  if (toman >= 1_000_000) {
    const value = toman / 1_000_000;
    return `${toPersianDigits(value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, ""))}م`;
  }
  if (toman >= 1000) return `${toPersianDigits(String(Math.round(toman / 1000)))}ه`;
  return toPersianDigits(String(toman));
}
