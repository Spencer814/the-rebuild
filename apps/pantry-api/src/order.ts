/** Positions are stored with gaps, so moving one item writes one row. */
export const GAP = 1024;

export interface Placed {
  id: string;
  position: number;
}

export type Plan = { ok: true; writes: Placed[] } | { ok: false };

/** The position for a new last item. */
export function positionAfter(current: readonly Placed[]): number {
  let max = 0;
  for (const p of current) if (p.position > max) max = p.position;
  return max + GAP;
}

/**
 * Works out the fewest rows to write so that `current` ends up in the order `wanted`.
 * `wanted` must hold exactly the ids of `current`, each once; otherwise nothing is planned.
 */
export function planOrder(current: readonly Placed[], wanted: readonly string[]): Plan {
  if (wanted.length !== current.length) return { ok: false };
  const byId = new Map<string, number>();
  for (const p of current) byId.set(p.id, p.position);
  if (byId.size !== current.length) return { ok: false };
  const seen = new Set<string>();
  const positions: number[] = [];
  for (const id of wanted) {
    const at = byId.get(id);
    if (at === undefined || seen.has(id)) return { ok: false };
    seen.add(id);
    positions.push(at);
  }

  // Items that are already in rising order keep their rows untouched.
  const keep = longestRising(positions);
  const next: number[] = positions.slice();
  let fits = true;
  let i = 0;
  while (i < next.length && fits) {
    if (keep.has(i)) {
      i += 1;
      continue;
    }
    // A run of moved items between two kept ones: spread it evenly in the gap.
    let end = i;
    while (end < next.length && !keep.has(end)) end += 1;
    const low = i === 0 ? 0 : (next[i - 1] as number);
    const run = end - i;
    const high = end === next.length ? low + GAP * (run + 1) : (next[end] as number);
    const step = Math.floor((high - low) / (run + 1));
    if (step < 1) {
      fits = false;
      break;
    }
    for (let k = 0; k < run; k += 1) next[i + k] = low + step * (k + 1);
    i = end;
  }

  // No room left between two neighbors: number the whole list again.
  if (!fits) for (let k = 0; k < next.length; k += 1) next[k] = GAP * (k + 1);

  const writes: Placed[] = [];
  for (let k = 0; k < wanted.length; k += 1) {
    if (next[k] !== positions[k]) writes.push({ id: wanted[k] as string, position: next[k] as number });
  }
  return { ok: true, writes };
}

/** Indexes of one longest strictly rising run of values, not necessarily adjacent. */
function longestRising(values: readonly number[]): Set<number> {
  const tails: number[] = []; // tails[len - 1] = index of the smallest last value of a rising run of that length
  const before: number[] = new Array<number>(values.length).fill(-1);
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i] as number;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((values[tails[mid] as number] as number) < v) lo = mid + 1;
      else hi = mid;
    }
    before[i] = lo > 0 ? (tails[lo - 1] as number) : -1;
    tails[lo] = i;
  }
  const keep = new Set<number>();
  let at = tails.length > 0 ? (tails[tails.length - 1] as number) : -1;
  while (at !== -1) {
    keep.add(at);
    at = before[at] as number;
  }
  return keep;
}
