# Research notes — awareness nudges & recording completeness

Short working notes behind the Summary/Inbox awareness cards and the flow model.

## Spending awareness / spending less

- **Timely feedback beats retrospective review.** The expense-tracking study
  (University of Wisconsin–Madison, _Optimizing Expense Tracking for Financial
  Self-regulation_) finds that recording immediately or on the same day is associated with fewer
  financial worries than infrequent, end-of-month catch-up.
- **Forgetting is the main barrier.** In the same survey, forgetting was reported by more than
  half of respondents (53.72%) as the reason a transaction was not logged. Reminders are the
  direct countermeasure.
- **Tailored personal comparisons work; generic advice is weak.** A financial-diaries experiment
  with app nudges (Journal of Economic Behavior & Organization, 2023) showed tailored information
  about one's own past spending/budget raised budget awareness, while effects on shopping behavior
  were modest. Implication: compare the user with their own previous month/day, not with generic
  ideals, and do not overclaim behavior change.
- **Autonomy matters.** Reviews of financial nudges (e.g. _Do people like financial nudges?_,
  Judgment and Decision Making, 2025; _Nudging: Progress to date and future directions_, 2021)
  stress that transparent, non-coercive prompts are more acceptable than shaming or blocking.
  Wording should inform ("این ماه ۱۸٪ بیشتر از ماه قبل…") and offer an action, not moralize.

### What we implemented

- Inbox daily strip: today's living expense, or a gentle "امروز هنوز چیزی ثبت نشده" reminder with
  a one-tap **ثبت** action.
- Summary monthly nudge: current month compared with the same days of last month (so a partial
  month is not compared with a full one), today vs daily average, pending count, savings rate.
- Flows separate **living expense** from **giving**, **investment**, **debt** and **transfer**, so a
  gold purchase or khums does not look like overspending on food/transport; the numbers stay
  honest and the nudge is about actual consumption.

## Recording completeness ("حتماً ثبت کن")

- Automatic capture removes the biggest friction; the review queue must stay nearly zero-friction
  (Inbox: one card, thumb-sized chips, next transaction already in place).
- Keep the pending badge visible; show pending count inside the monthly nudge as well.
- When a day has no recorded transaction, show a non-blocking reminder instead of an empty state —
  small cash purchases are the ones SMS capture cannot see.
- Avoid nagging loops: one reminder per surface, no modal, easy to ignore; backup staleness already
  follows the same gentle pattern.

## Sources

- Y. Zhang (2023), _Optimizing Expense Tracking for Financial Self-regulation_ (UW–Madison).
  https://asset.library.wisc.edu/1711.dl/63XZYPDLKMY638S/R/file-908a3.pdf
- _Can a mobile-app-based behavioral intervention teach financial skills to youth?_ (JEBO, 2023).
  https://www.sciencedirect.com/science/article/abs/pii/S0167268123002950
- _Do people like financial nudges?_ (Judgment and Decision Making, 2025).
  https://www.cambridge.org/core/journals/judgment-and-decision-making/article/do-people-like-financial-nudges/FAD288E8CFEFAC08CF1D596618108AC9
- _Nudging: Progress to date and future directions_ (PMC, 2021).
  https://pmc.ncbi.nlm.nih.gov/articles/PMC7946162/
