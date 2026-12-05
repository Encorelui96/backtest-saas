/**
 * The order of a batch's tests, in its e-mail and on its page (Gabin's choice, 2026-12-05): return divided by
 * max drawdown, what gains the most for the least damage. A test with fewer than 30 trades proves little: it
 * comes after all the others. A losing test can't be ranked by that ratio (a small drawdown would make a loss
 * look better than a bigger one): losers come after the winners, the smallest loss first.
 */

export const FEW_TRADES = 30;

export interface RankedFigures {
  returnPercent: number;
  /** As stored in a report: its size, whatever its sign. */
  maxDrawdownPercent: number;
  trades: number;
}

/** Return ÷ max drawdown; a drawdown under 1 % counts as 1 %, so a test with almost none doesn't take the lead on a ratio near infinity. */
export function scoreOf(r: RankedFigures): number {
  return r.returnPercent / Math.max(1, Math.abs(r.maxDrawdownPercent));
}

export const fewTrades = (r: RankedFigures) => r.trades < FEW_TRADES;

function compare(a: RankedFigures, b: RankedFigures): number {
  if (fewTrades(a) !== fewTrades(b)) return fewTrades(a) ? 1 : -1;
  const winA = a.returnPercent > 0;
  const winB = b.returnPercent > 0;
  if (winA !== winB) return winA ? -1 : 1;
  const by = winA ? scoreOf(b) - scoreOf(a) : b.returnPercent - a.returnPercent;
  return by || b.returnPercent - a.returnPercent;
}

/** The tests, best first; the input is left as it is. */
export function rankTests<T extends RankedFigures>(tests: readonly T[]): T[] {
  return [...tests].sort(compare);
}
