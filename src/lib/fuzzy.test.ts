import { expect, test } from "vite-plus/test";
import { filterFuzzy, matchText, normalizeSearch } from "./fuzzy.ts";

test("normalizes Persian and Arabic letters, digits and ZWNJ", () => {
  expect(normalizeSearch("كاركت ۱۲")).toBe("کارکت 12");
  expect(normalizeSearch("حمل‌ونقل")).toBe("حمل ونقل");
  expect(normalizeSearch("  شرکت   من  ")).toBe("شرکت من");
});

test("matches a subsequence and ranks closer matches first", () => {
  const items = ["حمل‌ونقل", "خرید", "شرکت", "شرکت شخصی"];
  expect(filterFuzzy(items, "شرک", (item) => item).map((row) => row.item)).toEqual([
    "شرکت",
    "شرکت شخصی",
  ]);
  expect(filterFuzzy(["خوراک", "خرید"], "خر", (item) => item).map((row) => row.item)).toEqual([
    "خرید",
    "خوراک",
  ]);
});

test("handles multi-token queries and Arabic variants", () => {
  expect(matchText("شركت شخص", "شرکت شخصی")).not.toBeNull();
  expect(matchText("حمل و", "حمل‌ونقل")).not.toBeNull();
  expect(matchText("ناهار", "حمل‌ونقل")).toBeNull();
});

test("returns original indices for highlighting", () => {
  const match = matchText("ونقل", "حمل‌ونقل");
  expect(match?.indices).toEqual([4, 5, 6, 7]);
});

test("empty query keeps the original order", () => {
  expect(filterFuzzy(["ب", "الف"], "", (item) => item).map((row) => row.item)).toEqual([
    "ب",
    "الف",
  ]);
});
