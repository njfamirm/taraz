# Taraz · تراز

**An offline-first personal finance tracker for Android, built for one user.**

Taraz reads Iranian bank SMS, turns each message into a structured transaction, and notifies you
the moment one arrives so you can tap the notification and register it in a couple of taps. It
tracks who owes whom (company purchases you fronted, bills split with friends) and exports a
compact, LLM-ready summary you can paste straight into a chat.

Everything stays on the device. No server, no account, no network dependency.

> The app's interface is Persian and RTL by design. This README and the project docs are English.

---

## Status

| Phase                                                        | State                                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| 1 — Foundation (Dexie schema, money/Jalali utils, RTL shell) | ✅ Done                                                         |
| 2 — Categorization (projects, tags, splits, claims)          | ✅ Done                                                         |
| 3 — Parsing (normalization pipeline, bank profiles)          | ✅ Done — parsing is code, by design; see PRD §4.2              |
| 4 — Native (Capacitor, SMS plugin, capture notifications)    | ✅ Inbox import, background receiver, and capture notifications |
| 5 — Output (summary, AI export, backup)                      | ✅ Done                                                         |

See [`docs/PRD.md`](docs/PRD.md) for the full product requirements and the reasoning behind each
decision.

## Categorizing, export, backup

**Categorizing is manual.** There is no rule engine: an SMS lands in the inbox as `pending`
and the user files it — project, tags, note, split — by hand. Guessing what a payment was for,
whether from the bank's wording or from a rule the user wrote months ago, is not something this
app does.

**Flows** separate money's nature from its category: every transaction has a `flow` — living
expense, income, **giving** (khums, zakat, charity, sileh, gifts), **investment** (gold, currency,
stocks), debt/settlement, transfer, or refund/adjustment. Only living expense and giving reduce
net worth on the spending side; buying gold is an asset swap, not an expense. Incoming deposits
assigned to a person reduce their claim and are marked debt/settlement, not income.

**Summary** is a flow-aware dashboard with a monthly view and an all-months view: net-worth change,
income, living expense, giving and investment cards, a nudge card comparing the month with the
same days last month, daily expense/income chart, six-month trend, all-months bar/table view,
project and tag breakdowns, monthly report, and a daily awareness strip in the Inbox that nudges
recording when the day has no entries. Research notes: [`docs/research/nudges.md`](docs/research/nudges.md).

**Categorization** uses fast Persian-aware fuzzy search pickers for projects, tags and people,
each with an inline «add» option — no detour through Settings. Editing a transaction or manual
entry lets you pick the flow directly.

**AI export** (Summary) copies one self-describing block — Markdown or compact JSON
(`taraz.report.v2`) — for this Jalali month, last month, all months, or a custom range. It declares
its unit, calendar and flow definitions, and carries totals (including giving/investment/debt
separately), by-flow breakdown, breakdowns by project and tag, daily series, open claims, the
largest transactions and the pending count. Raw SMS text, card tails and account ids are never in
it. Backups are `taraz.backup.v2`; importing a legacy v1 backup cleans invalid rows and migrates
flows automatically.

**Backup** (Settings) writes the whole database — transactions, accounts, projects, tags, people,
splits and settings — as one JSON file,
restored by replacing everything or merging by `id`. Manual, local, no cloud, with a nudge once a
backup is a month old.

## How SMS capture works

1. The `SmsReader` Capacitor plugin requests `READ_SMS` / `RECEIVE_SMS` / `POST_NOTIFICATIONS` and
   can read the device inbox.
2. The SMS tab groups the inbox by sender and shows only senders with at least one parseable
   message; you pick which senders to import. Importing a sender also **approves** it — from then
   on its new messages are captured in the background. Nothing else is ever read or stored.
3. `SmsCaptureReceiver` is declared in the manifest, so Android wakes it even with the app process
   dead. It drops anything not from an approved sender, appends the raw message to a small native
   queue, and posts a notification.
4. The notification announces the transaction (amount and direction, read natively for display
   only) and tapping it opens the app.
5. On startup the app drains that queue: each message is normalized (Persian/Arabic digits → ASCII,
   character folding), parsed for amount, direction, balance, card tail, and a Jalali timestamp,
   then stored as a `pending` transaction. Only messages that match a bank transaction pattern are
   counted: OTP/security-code messages (`رمز پویا`, verification codes, …) and anything that fails
   to parse are dropped even when the sender is an approved bank number. The declared unit decides Rial vs Toman; all storage is
   integer Rial. Messages are deduplicated by same sender + same body within 60 seconds, and raw
   text is always retained on accepted transactions so a better rule can re-parse it later.
6. If the tap came from a notification, the app opens that transaction's detail sheet directly.
7. While the app is in the foreground the background path stands down — the in-process receiver
   feeds the WebView live, so there is no duplicate notification.

**What a transaction was for is never guessed from the SMS.** A bank message says how much moved
and in which direction; that is all the parser takes from it. Categorization is the user's.

**Adding a bank** is adding a profile to [`src/lib/banks.ts`](src/lib/banks.ts) — the words that
bank uses for money leaving and arriving, and any pattern of its own — plus its real messages to
the parser fixtures. The parser itself does not change. Blu, Post Bank, Bank Mellat, Melal
(Paya) and Keshavarzi are recognised today, while anything else conventional parses on the shared
patterns alone — which is a fine outcome rather than a failure. Identification notes:
[`docs/research/bank-patterns.md`](docs/research/bank-patterns.md).

**There is no regex editor in the app, and there will not be one.** A person banks with a handful
of institutions whose formats change once in a blue moon. Writing a regex on a phone keyboard, in
RTL, to fix a bank you use once a month is worse than adding four lines and a real message as a
test fixture, reviewed and shipped in the next build — and it cannot break the user's only copy of
their ledger with a typo.

A profile says nothing about who sent the message: every pattern is tried against every message and
the text decides. Senders are phone numbers that differ per user and change over time; **which
numbers may be read at all is a permission question**, handled by the approved-sender list, and it
is entirely separate from parsing.

**Categorizing from the notification shade is not possible, by design.** The ledger — accounts,
projects, tags — lives in IndexedDB inside the WebView. A notification action handled
natively can neither read nor write it, and routing the tap to JavaScript starts the app anyway.
The notification detects and hands off; registration happens in the app. See PRD §4.3.

## Tech stack

| Layer        | Choice                                                                            |
| ------------ | --------------------------------------------------------------------------------- |
| Toolchain    | [Vite+](https://viteplus.dev) (`vp`) — dev, build, test, lint, format             |
| UI           | React 19 + TypeScript + React Compiler                                            |
| Styling      | Tailwind CSS v4                                                                   |
| Storage      | Dexie / IndexedDB                                                                 |
| Native shell | Capacitor 8 (Android only — iOS forbids SMS access)                               |
| Dates        | `date-fns-jalali`                                                                 |
| CI           | GitHub Actions — signed release APK, see [`docs/RELEASING.md`](docs/RELEASING.md) |

## Development

```bash
pnpm install
pnpm dev
```

Everything except SMS capture is fully verifiable in a browser: manual entry feeds the same
ledger, and the export and backup screens work with no Android build. Reading real messages
needs the APK, since the parser is fed by the native plugin.

```bash
pnpm exec vp check   # format, lint, typecheck
pnpm exec vp test    # unit tests
pnpm exec vp build   # production bundle
```

## Android build

```bash
pnpm android:sync    # vp build && cap sync android
pnpm android:open    # open the project in Android Studio
```

CI assembles a debug APK on every push to `main` and publishes it as a rolling `nightly`
pre-release. Distribution is sideloaded APK only — the `READ_SMS` permission makes Play Store
distribution impractical.

## Privacy

These constraints are non-negotiable and are enforced in code, not policy:

- Only messages from senders you explicitly confirm **and** that parse as bank transactions are
  stored; OTPs and unreadable messages are dropped (and legacy rows are cleaned on upgrade).
- No SMS content leaves the device by any automatic path.
- The AI export contains aggregates and transaction summaries — never raw SMS text, card numbers,
  or account identifiers.
- There is no analytics, no telemetry, and no network call in the app.

## Project layout

```
src/db/        Dexie schema, types, repositories — the contract everything else is a view over
src/lib/       money (integer Rial), Jalali dates, SMS parsing and ingestion, the split engine,
               the AI report, backup
src/native/    Capacitor plugin bridges
src/screens/   Inbox, Transactions, Claims, Summary, Export, Settings,
               SMS import, manual entry, transaction detail
android/       Capacitor Android shell and the native SmsReader plugin
site/          The GitHub Pages download page
docs/PRD.md    Product requirements
```

## License

Personal project, no license granted.
