export const PALETTE = ["#4B6FE0", "#E0764B", "#4BB2E0", "#9B4BE0", "#E04B7A", "#4BE0A6"];

/** Deterministic accent for a new project, tag or person. */
export function pickColor(seed: number): string {
  return PALETTE[seed % PALETTE.length]!;
}
