/**
 * Bank profiles: the per-bank half of SMS parsing.
 *
 * A profile is only a vocabulary — how this bank words a withdrawal, a deposit,
 * an amount. It deliberately says nothing about who sent the message: senders are
 * phone numbers that differ per user and change over time, and which numbers the
 * app may read is a permission question (the approved-sender list), not a parsing
 * one. Every profile is tried against every message; the text decides.
 *
 * Adding a bank is a profile here plus its real messages in the parser fixtures.
 */

export interface BankProfile {
  key: string;
  title: string;
  /** Words that mean money left the account. */
  out: string[];
  /** Words that mean money arrived. */
  in: string[];
  /** Words that identify an account-to-account transfer, not spending. */
  transfer?: string[];
  /** Amount patterns, tried in order. Group 1 = digits, group 2 = unit when present. */
  amount: RegExp[];
  /** Balance patterns, tried in order. Group 1 = digits. */
  balance: RegExp[];
  /**
   * Text-shape markers that identify the bank when the message body carries no
   * bank name (every pattern must match). Used for display, never as a filter.
   */
  detect?: RegExp[];
}

/** Wording common enough that no bank has to repeat it. */
export const GENERIC: BankProfile = {
  key: "generic",
  title: "عمومی",
  // "انتقال به" is the sender's own transfer to a destination card/account —
  // outgoing from this account unless the message explicitly says it landed in
  // "به حساب شما" / "به کارت شما" (handled as a longer incoming phrase).
  out: ["برداشت", "خرید", "پرداخت", "بدهکار", "کاهش", "کسر", "انتقال از", "انتقال به"],
  in: ["واریز", "بستانکار", "افزایش", "دریافت", "به حساب شما", "به کارت شما"],
  transfer: ["انتقال"],
  amount: [
    // "60,000,000 ریال از حساب شما پرید"
    /([\d,٬]{3,})\s*(ریال|تومان|تومن)/,
    // "مبلغ 82,000,000": explicit amount label wins over earlier transfer/card words.
    /مبلغ\D{0,12}?([\d,٬]{3,})(?:\s*(ریال|تومان|تومن))?/,
    // "برداشت: ۲۵۰,۰۰۰"
    /(?:برداشت|واریز|خرید|پرداخت|انتقال|بدهکار|بستانکار)\D{0,12}?([\d,٬]{3,})/,
  ],
  balance: [
    /(?:مانده|موجودی)\D{0,12}?([\d,٬]{3,})/,
    // Mellal writes the balance as "م: 556,217,052" on its own line.
    /(?:^|\n)[ \t]*م\s*:\s*([\d,٬]{3,})/,
  ],
};

/**
 * Bank Mellat glues labels to figures and uses a two-digit slash stamp:
 * `حساب… / برداشت… / مانده… / 05/06/14-09:41`.
 */
const MELLAT: BankProfile = {
  key: "mellat",
  title: "بانک ملت",
  out: [],
  in: [],
  amount: [],
  balance: [],
  detect: [/^\s*حساب\s*\d+\s*$/m, /^\s*(?:برداشت|واریز|مبلغ)\d/m],
};

/**
 * Mellal (Paya) messages have no direction verb — only a signed amount line
 * ("-450,000,000") and the short "م:" balance label.
 */
const MELLAL: BankProfile = {
  key: "mellal",
  title: "مؤسسه اعتباری ملل",
  out: [],
  in: [],
  amount: [],
  balance: [/(?:^|\n)[ \t]*م\s*:\s*([\d,٬]{3,})/],
  detect: [/^\s*ملل\s*$/m],
};

/**
 * Bank Keshavarzi signs its messages with the `bki.ir` footer.
 */
const KESHAVARZI: BankProfile = {
  key: "keshavarzi",
  title: "بانک کشاورزی",
  out: [],
  in: [],
  amount: [],
  balance: [],
  detect: [/بانک\s*کشاورزی|\bbki\s*\.?\s*ir\b/i],
};

const BLU: BankProfile = {
  key: "blu",
  title: "بلو",
  // Blu writes in slang: money "flies off" the account or "settles into" it.
  out: ["پرید"],
  in: ["نشست"],
  amount: [],
  balance: [],
};

/**
 * Post Bank states the amount on its own line, signed, with no label — and puts
 * the card number right after the word "برداشت", where a generic pattern would
 * happily read 1327 as five hundred thousand Rial. Its own pattern runs first.
 */
const POST: BankProfile = {
  key: "postbank",
  title: "پست بانک",
  out: [],
  in: [],
  // "-509,000" alone on a line. The sign is the amount's, not the direction's:
  // direction still comes from the wording, as everywhere else.
  amount: [/(?:^|\n)\s*[-+\u2212]([\d,\u066c]{3,})\s*(?:\n|$)/],
  balance: [],
};

export const BANKS: BankProfile[] = [BLU, MELLAT, MELLAL, POST, KESHAVARZI];

/**
 * Everything the parser knows, bank wording first so a bank can shadow a generic
 * pattern. One profile for every message — the sender is not consulted.
 */
export const ALL: BankProfile = {
  key: "all",
  title: "همه",
  out: [...BANKS.flatMap((bank) => bank.out), ...GENERIC.out],
  in: [...BANKS.flatMap((bank) => bank.in), ...GENERIC.in],
  transfer: [...BANKS.flatMap((bank) => bank.transfer ?? []), ...(GENERIC.transfer ?? [])],
  amount: [...BANKS.flatMap((bank) => bank.amount), ...GENERIC.amount],
  balance: [...BANKS.flatMap((bank) => bank.balance), ...GENERIC.balance],
};

/**
 * Which bank's own wording this message used, for display and for spotting format
 * drift. `generic` means it parsed on shared patterns alone — which is a fine
 * outcome, not a failure.
 */
export function bankKeyOf(text: string): string {
  const bank = BANKS.find(
    (profile) =>
      profile.out.some((word) => text.includes(word)) ||
      profile.in.some((word) => text.includes(word)) ||
      profile.amount.some((pattern) => pattern.test(text)) ||
      profile.balance.some((pattern) => pattern.test(text)) ||
      Boolean(profile.detect?.length && profile.detect.every((pattern) => pattern.test(text))),
  );
  return bank?.key ?? "generic";
}
