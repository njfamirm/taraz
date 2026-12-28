# Bank SMS patterns — identification notes

Sources: the user's three real samples (2026-12-27) and the MIT-licensed golden corpus in
[`Abolfazlrwm/bank-sms-ir`](https://github.com/Abolfazlrwm/bank-sms-ir) (`spec/banks.json`,
`spec/corpus/mellat.json`).

| Sample shape                                                                      | Bank                               | Signals                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `حساب110140045` / `برداشت3,200,000` / `مانده3,660,284` / `05/10/05-14:51`         | **بانک ملت (Bank Mellat)**         | Glued labels (`حساب…`, `برداشت…`, `مانده…`) and two-digit slash stamp `yy/mm/dd-HH:mm`. Exact same shape as corpus case `mellat-glued-labels` (`05/06/14-09:41`). Date-only `05/04/31` also occurs (corpus `mellat-6104-interest`). |
| `ملل` / `پايا` / account / `-450,000,000` / `م: 556,217,052` / `1405/10/06-10:35` | **مؤسسه اعتباری ملل (Melal)**      | Header line `ملل`, Paya transfer, standalone signed amount (sign decides direction), short `م:` balance label, 4-digit date with hyphen.                                                                                            |
| `برداشت46,164,200` / `مانده4,536,624` / `051002-16:21` / `کارت1148*` / `bki. ir`  | **بانک کشاورزی (Bank Keshavarzi)** | `bki.ir` footer and compact `yyMMdd-HH:mm` stamp.                                                                                                                                                                                   |

Parser notes:

- Senders are ignored for parsing (text decides), consistent with PRD 4.2.
- The three bank profiles now carry body-shape `detect` markers so `bankKey` resolves to
  `mellat`, `mellal`, `keshavarzi` instead of `generic`; `generic` patterns still cover any
  conventional message.
- Direction can come from a standalone signed amount (`-` out / `+` in) when no direction verb
  exists.
- «انتقال به <card>» is outgoing from the sender's account; explicit incoming wording such as
  «به حساب شما» wins as the longer, more specific phrase. Transfers default to flow `transfer`
  instead of counting as living expense.
- Before amount matching, masked cards (`627760*3029`), card tails, and `رمز`/reference numbers are
  masked out, and an explicit «مبلغ …» label takes priority over earlier transfer/card words.
