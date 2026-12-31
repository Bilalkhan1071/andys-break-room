/** Which parts still hang together? Parts are numbers; bonds join pairs of them. Pure, so it can be tested. */
export function groupsOf(parts: readonly number[], bonds: readonly (readonly [number, number])[]): number[][] {
  const next = new Map<number, number[]>(parts.map((p) => [p, []]));
  for (const [a, b] of bonds) { if (next.has(a) && next.has(b)) { next.get(a)!.push(b); next.get(b)!.push(a); } }
  const seen = new Set<number>(), out: number[][] = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    const group: number[] = [], todo = [p]; seen.add(p);
    while (todo.length) { const x = todo.pop()!; group.push(x); for (const y of next.get(x)!) if (!seen.has(y)) { seen.add(y); todo.push(y); } }
    out.push(group);
  }
  return out.sort((a, b) => b.length - a.length);
}
