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
  PiggyBank,
  ReceiptText,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { Transaction } from "../db/types.ts";
import { listProjects, listSplits, listTags } from "../db/repo.ts";
import { formatToman, rialToToman, toPersianDigits } from "../lib/money.ts";
import { formatJalaliDate, formatJalaliMonth } from "../lib/date.ts";
import { FLOW_META } from "../lib/flow.ts";
import {
  buildMonthlyReport,
  buildOverviewReport,
  buildTrend,
  monthRange,
  type CategoryTotal,
  type MonthSummary,
} from "../lib/monthly.ts";
import { Export } from "./Export.tsx";

/** Monthly dashboard + an all-months view, flow-aware and nudge-oriented. */
export function Summary({ transactions }: { transactions: Transaction[] }) {
  const [now] = useState(() => Date.now());
  const [view, setView] = useState<"month" | "all">("month");
  const [offset, setOffset] = useState(0);
  const [metric, setMetric] = useState<"expense" | "income">("expense");
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const splits = useLiveQuery(listSplits, [], []);
  const projects = useLiveQuery(listProjects, [], []);
  const tags = useLiveQuery(listTags, [], []);

  function changeMonth(next: number) {
    setOffset(next);
    setSelectedDay(null);
    setView("month");
  }

  const report = useMemo(
    () => buildMonthlyReport({ transactions, splits, projects, tags, now, offset }),
    [transactions, splits, projects, tags, now, offset],
  );
  const previousReport = useMemo(
    () => buildMonthlyReport({ transactions, splits, projects, tags, now, offset: offset - 1 }),
    [transactions, splits, projects, tags, now, offset],
  );
  const overview = useMemo(
    () => buildOverviewReport({ transactions, splits, projects, tags }),
    [transactions, splits, projects, tags],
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

  // Compare the current month up to today with the same days of last month.
  const comparison = useMemo(() => {
    if (offset === 0) {
      const days = report.range.todayDay ?? 0;
      const current = report.daily.slice(0, days).reduce((sum, day) => sum + day.expense, 0);
      const previous = previousReport.daily
        .slice(0, days)
        .reduce((sum, day) => sum + day.expense, 0);
      return { current, previous, label: "ماه قبل تا همین روز" };
    }
    return {
      current: report.totals.realExpense,
      previous: previousReport.totals.realExpense,
      label: "ماه قبل",
    };
  }, [offset, report, previousReport]);

  const active = view === "month" ? report : null;
  const totals = view === "month" ? report.totals : overview.totals;
  const breakdownProjects = view === "month" ? report.byProject : overview.byProject;
  const breakdownTags = view === "month" ? report.byTag : overview.byTag;
  const largest = view === "month" ? report.largest : overview.largest;
  const count = view === "month" ? report.count : overview.count;
  const pending = view === "month" ? report.pending : overview.pending;
  const savingsRate = view === "month" ? report.savingsRate : overview.savingsRate;
  const empty = count === 0;

  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-[var(--color-surface)] p-1 text-xs">
        {(
          [
            ["month", "ماهانه"],
            ["all", "همه‌ی ماه‌ها"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`tap rounded-full py-2 font-bold ${
              view === key ? "bg-[var(--color-brand)] text-white" : "text-[var(--color-ink-soft)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "month" ? (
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
      ) : (
        <div className="text-center">
          <h2 className="text-base font-bold">
            {overview.from !== null ? formatJalaliMonth(overview.from) : "بدون داده"} تا{" "}
            {overview.to !== null ? formatJalaliMonth(overview.to - 1) : "—"}
          </h2>
          <p className="num mt-0.5 text-[11px] text-[var(--color-ink-faint)]">
            {toPersianDigits(String(overview.months.length))} ماه ·{" "}
            {toPersianDigits(String(overview.count))} تراکنش
          </p>
        </div>
      )}

      <section className="card overflow-hidden p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--color-ink-soft)]">
              {view === "month" ? "خالص ماه" : "خالص همه‌ی ماه‌ها"}
            </p>
            <p
              className={`mt-1 flex items-baseline gap-1.5 whitespace-nowrap ${
                totals.net >= 0 ? "text-[var(--color-positive)]" : "text-[var(--color-danger)]"
              }`}
            >
              <span className="num text-[28px] font-bold leading-none" dir="ltr">
                {formatToman(totals.net, { sign: true })}
              </span>
              <span className="text-xs font-bold">تومان</span>
            </p>
            <p className="mt-1 text-[11px] text-[var(--color-ink-faint)]">
              درآمد − هزینه‌ی زندگی − بخشش + عودت‌ها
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
            value={totals.income}
            tone="positive"
          />
          <Stat
            icon={<ArrowUpRight size={15} />}
            label="هزینه‌ی زندگی"
            value={totals.realExpense}
            hint="بدون طلب، طلا و بخشش"
          />
          <Stat
            icon={<HandCoins size={15} />}
            label="بخشش"
            value={totals.giving}
            tone="giving"
            hint={FLOW_META.giving.hint}
          />
          <Stat
            icon={<PiggyBank size={15} />}
            label="سرمایه‌گذاری"
            value={totals.investment}
            tone="investment"
            hint={FLOW_META.investment.hint}
          />
        </div>

        {(totals.debt > 0 || totals.transfers > 0 || totals.openClaims > 0) && (
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-[var(--color-ink-soft)]">
            {totals.openClaims > 0 && (
              <span className="rounded-full bg-[var(--color-raised)] px-2.5 py-1">
                طلب باز: <b className="num">{formatToman(totals.openClaims)}</b>
              </span>
            )}
            {totals.debt > 0 && (
              <span className="rounded-full bg-[var(--color-raised)] px-2.5 py-1">
                بدهی/وام: <b className="num">{formatToman(totals.debt)}</b>
              </span>
            )}
            {totals.transfers > 0 && (
              <span className="rounded-full bg-[var(--color-raised)] px-2.5 py-1">
                انتقال: <b className="num">{formatToman(totals.transfers)}</b>
              </span>
            )}
          </div>
        )}
      </section>

      {view === "month" ? (
        <NudgeCard
          comparison={comparison}
          today={
            offset === 0 && report.range.todayDay
              ? report.daily[report.range.todayDay - 1]
              : undefined
          }
          averageDaily={report.averageDaily}
          pending={pending}
          savingsRate={report.savingsRate}
        />
      ) : (
        <AllMonthsNudge overview={overview} savingsRate={savingsRate} />
      )}

      {empty ? (
        <section className="card flex flex-col items-center gap-2 p-8 text-center">
          <BarChart3 size={34} className="text-[var(--color-ink-faint)]" />
          <p className="font-bold">
            {view === "month" ? "این ماه تراکنشی ثبت نشده" : "هنوز تراکنشی ثبت نشده"}
          </p>
          <p className="text-xs text-[var(--color-ink-soft)]">
            با ثبت یا دسته‌بندی تراکنش‌ها، گزارش و نمودار همین‌جا ساخته می‌شود.
          </p>
        </section>
      ) : view === "month" && active ? (
        <>
          <section className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">نمودار روزانه</h3>
                <p className="text-[11px] text-[var(--color-ink-faint)]">
                  {selectedBucket
                    ? `${toPersianDigits(String(selectedBucket.day))} ${monthName} · ${
                        metric === "expense" ? "هزینه‌ی زندگی" : "درآمد"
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

          {breakdownTags.length > 0 && (
            <Breakdown
              title="هزینه‌ی زندگی به تفکیک برچسب"
              rows={breakdownTags}
              total={totals.realExpense}
            />
          )}

          {breakdownProjects.length > 0 && (
            <Breakdown
              title="هزینه‌ی زندگی به تفکیک پروژه"
              rows={breakdownProjects}
              total={totals.realExpense}
            />
          )}
        </>
      ) : (
        <>
          <MonthsCard
            months={overview.months}
            onOpenMonth={(from) => changeMonth(offsetForMonth(now, from))}
          />

          {breakdownTags.length > 0 && (
            <Breakdown
              title="هزینه‌ی زندگی به تفکیک برچسب"
              rows={breakdownTags}
              total={totals.realExpense}
            />
          )}
          {breakdownProjects.length > 0 && (
            <Breakdown
              title="هزینه‌ی زندگی به تفکیک پروژه"
              rows={breakdownProjects}
              total={totals.realExpense}
            />
          )}
        </>
      )}

      {view === "month" && !empty && (
        <section className="card p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">روند ۶ ماه اخیر</h3>
            <span className="text-[11px] text-[var(--color-ink-faint)]">هزینه‌ی زندگی</span>
          </div>
          <div className="mt-3 flex h-28 items-end gap-2">
            {trend.map((point) => {
              const max = Math.max(...trend.map((row) => row.expense), 1);
              const height = Math.max(
                point.expense > 0 ? 6 : 2,
                Math.round((point.expense / max) * 100),
              );
              const activePoint = point.offset === offset;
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
                      activePoint
                        ? "bg-[var(--color-brand)]"
                        : "bg-[var(--color-brand)]/25 hover:bg-[var(--color-brand)]/45"
                    }`}
                  />
                  <span
                    className={`text-[10px] ${
                      activePoint
                        ? "font-bold text-[var(--color-brand)]"
                        : "text-[var(--color-ink-faint)]"
                    }`}
                  >
                    {toPersianDigits(formatJalali(point.from, "MMMM"))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!empty && (
        <section className="card p-4">
          <div className="flex items-center gap-2">
            <ReceiptText size={16} className="text-[var(--color-brand)]" />
            <h3 className="text-sm font-bold">{view === "month" ? "گزارش ماه" : "گزارش کلی"}</h3>
          </div>
          <dl className="mt-3 divide-y divide-[var(--color-line)] text-sm">
            <ReportRow label="تعداد تراکنش" value={toPersianDigits(String(count))} />
            {view === "month" ? (
              <ReportRow
                label="میانگین هزینه‌ی روزانه"
                value={formatToman(report.averageDaily, { unit: true })}
              />
            ) : (
              <ReportRow
                label="میانگین ماهانه‌ی هزینه‌ی زندگی"
                value={formatToman(overview.averageMonthlyExpense, { unit: true })}
              />
            )}
            {savingsRate !== null && (
              <ReportRow label="نرخ پس‌انداز" value={`${toPersianDigits(String(savingsRate))}٪`} />
            )}
            <ReportRow label="دسته‌بندی‌نشده" value={`${toPersianDigits(String(pending))} تراکنش`} />
          </dl>

          {largest.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold text-[var(--color-ink-soft)]">
                {view === "month" ? "بزرگ‌ترین هزینه‌های ماه" : "بزرگ‌ترین هزینه‌های زندگی"}
              </p>
              <ul className="space-y-1.5">
                {largest.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-[var(--color-ink-soft)]">
                      {row.label}
                      <span className="num ms-1 text-[10px] text-[var(--color-ink-faint)]">
                        {formatJalaliDate(row.occurredAt)}
                      </span>
                    </span>
                    <span className="num shrink-0 font-bold">{formatToman(row.realAmount)}</span>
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

function NudgeCard({
  comparison,
  today,
  averageDaily,
  pending,
  savingsRate,
}: {
  comparison: { current: number; previous: number; label: string };
  today?: { day: number; expense: number; income: number; count: number };
  averageDaily: number;
  pending: number;
  savingsRate: number | null;
}) {
  const lines: {
    icon: React.ReactNode;
    text: string;
    tone: "positive" | "attention" | "neutral";
  }[] = [];

  if (comparison.previous > 0) {
    const change = Math.round(
      ((comparison.current - comparison.previous) / comparison.previous) * 100,
    );
    if (change <= -3) {
      lines.push({
        icon: <TrendingDown size={14} />,
        text: `${toPersianDigits(String(Math.abs(change)))}٪ کمتر از ${comparison.label} خرج زندگی داشتی`,
        tone: "positive",
      });
    } else if (change >= 3) {
      lines.push({
        icon: <TrendingUp size={14} />,
        text: `${toPersianDigits(String(change))}٪ بیشتر از ${comparison.label} خرج زندگی داشتی`,
        tone: "attention",
      });
    } else {
      lines.push({
        icon: <Sparkles size={14} />,
        text: `خرج زندگی‌ات مثل ${comparison.label} است`,
        tone: "neutral",
      });
    }
  } else if (comparison.current > 0) {
    lines.push({
      icon: <Sparkles size={14} />,
      text: `ماه قبل خرجی ثبت نشده بود؛ این ماه ${formatToman(comparison.current, { unit: true })} خرج زندگی داشتی`,
      tone: "neutral",
    });
  }

  if (today) {
    if (today.count === 0) {
      lines.push({
        icon: <Sparkles size={14} />,
        text: "امروز هنوز تراکنشی ثبت نشده؛ خرج کوچک را هم ثبت کن",
        tone: "attention",
      });
    } else if (today.expense > 0) {
      const ratio = averageDaily > 0 ? Math.round((today.expense / averageDaily) * 100) : null;
      lines.push({
        icon: ratio !== null && ratio > 110 ? <TrendingUp size={14} /> : <Sparkles size={14} />,
        text:
          ratio !== null
            ? `امروز ${formatToman(today.expense, { unit: true })} خرج زندگی داشتی؛ ${toPersianDigits(String(ratio))}٪ میانگین روزانه`
            : `امروز ${formatToman(today.expense, { unit: true })} خرج زندگی داشتی`,
        tone: ratio !== null && ratio > 130 ? "attention" : "neutral",
      });
    }
  }

  if (pending > 0) {
    lines.push({
      icon: <ReceiptText size={14} />,
      text: `${toPersianDigits(String(pending))} تراکنش در انتظار دسته‌بندی است`,
      tone: "attention",
    });
  }

  if (savingsRate !== null && lines.length === 0) {
    lines.push({
      icon: <PiggyBank size={14} />,
      text: `نرخ پس‌انداز این ماه ${toPersianDigits(String(savingsRate))}٪ است`,
      tone: savingsRate >= 0 ? "positive" : "attention",
    });
  }

  if (lines.length === 0) return null;

  return (
    <section className="card p-4">
      <div className="flex items-center gap-2">
        <Sparkles size={15} className="text-[var(--color-brand)]" />
        <h3 className="text-sm font-bold">یه نگاه به این ماه</h3>
      </div>
      <ul className="mt-2.5 space-y-2">
        {lines.map((line, index) => (
          <li
            key={index}
            className={`flex items-start gap-2 text-xs leading-5 ${
              line.tone === "positive"
                ? "text-[var(--color-positive)]"
                : line.tone === "attention"
                  ? "text-[var(--color-attention)]"
                  : "text-[var(--color-ink-soft)]"
            }`}
          >
            <span className="mt-0.5 shrink-0">{line.icon}</span>
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AllMonthsNudge({
  overview,
  savingsRate,
}: {
  overview: ReturnType<typeof buildOverviewReport>;
  savingsRate: number | null;
}) {
  const lines: string[] = [];
  if (overview.months.length > 0) {
    lines.push(
      `در ${toPersianDigits(String(overview.months.length))} ماه، ماهی ${formatToman(overview.averageMonthlyExpense, { unit: true })} هزینه‌ی زندگی داشتی`,
    );
  }
  if (overview.totals.investment > 0) {
    lines.push(
      `در این مدت ${formatToman(overview.totals.investment, { unit: true })} به سرمایه‌گذاری رفته — این هزینه‌ی زندگی نیست`,
    );
  }
  if (overview.totals.giving > 0) {
    lines.push(
      `بخشش: ${formatToman(overview.totals.giving, { unit: true })} (خمس، صدقه، صله، هدیه)`,
    );
  }
  if (savingsRate !== null) {
    lines.push(`نرخ پس‌انداز کلی: ${toPersianDigits(String(savingsRate))}٪`);
  }
  if (overview.pending > 0) {
    lines.push(`${toPersianDigits(String(overview.pending))} تراکنش در انتظار دسته‌بندی است`);
  }
  if (lines.length === 0) return null;
  return (
    <section className="card p-4">
      <div className="flex items-center gap-2">
        <Sparkles size={15} className="text-[var(--color-brand)]" />
        <h3 className="text-sm font-bold">نگاه کلی</h3>
      </div>
      <ul className="mt-2.5 space-y-2 text-xs leading-5 text-[var(--color-ink-soft)]">
        {lines.map((line, index) => (
          <li key={index} className="flex items-start gap-2">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--color-brand)]" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MonthsCard({
  months,
  onOpenMonth,
}: {
  months: MonthSummary[];
  onOpenMonth: (from: number) => void;
}) {
  const max = Math.max(...months.map((month) => month.totals.realExpense), 1);
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold">ماه‌به‌ماه</h3>
        <span className="text-[11px] text-[var(--color-ink-faint)]">هزینه‌ی زندگی</span>
      </div>
      <ul className="mt-3 space-y-2">
        {months.map((month) => {
          const percent = Math.round((month.totals.realExpense / max) * 100);
          return (
            <li key={month.from}>
              <button
                type="button"
                onClick={() => onOpenMonth(month.from)}
                className="tap flex w-full flex-col gap-1.5 rounded-xl px-1.5 py-2 text-right hover:bg-[var(--color-raised)]"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold">
                    {toPersianDigits(formatJalali(month.from, "MMMM yyyy"))}
                  </span>
                  <span className="num font-bold">
                    {formatToman(month.totals.realExpense, { unit: true })}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-raised)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-brand)]"
                    style={{ width: `${Math.max(percent, 2)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--color-ink-faint)]">
                  <span className="num">
                    {toPersianDigits(String(month.count))} تراکنش
                    {month.totals.giving > 0 && ` · بخشش ${formatToman(month.totals.giving)}`}
                    {month.totals.investment > 0 &&
                      ` · سرمایه‌گذاری ${formatToman(month.totals.investment)}`}
                  </span>
                  <span
                    className={`num font-bold ${
                      month.totals.net >= 0
                        ? "text-[var(--color-positive)]"
                        : "text-[var(--color-danger)]"
                    }`}
                  >
                    خالص {formatToman(month.totals.net, { sign: true })}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function offsetForMonth(now: number, from: number): number {
  for (let offset = 0; offset >= -240; offset -= 1) {
    if (monthRange(now, offset).from === from) return offset;
  }
  return 0;
}

function Stat({
  icon,
  label,
  value,
  tone,
  hint,
}: {
  icon?: React.ReactNode;
  label: string;
  value: number;
  tone?: "positive" | "giving" | "investment";
  hint?: string;
}) {
  const color =
    tone === "positive"
      ? "text-[var(--color-positive)]"
      : tone === "giving"
        ? "text-[var(--color-danger)]"
        : tone === "investment"
          ? "text-[var(--color-brand)]"
          : "";
  return (
    <div className="rounded-2xl bg-[var(--color-raised)] p-3">
      <p className="flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)]">
        {icon}
        {label}
      </p>
      <p className={`num mt-1 text-sm font-bold ${color}`}>{formatToman(value, { unit: true })}</p>
      {hint && <p className="mt-0.5 text-[10px] text-[var(--color-ink-faint)]">{hint}</p>}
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
