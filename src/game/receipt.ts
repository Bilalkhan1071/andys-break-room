import type { ItemDef } from "../data/items";
export interface Line { name: string; count: number; total: number; quip: string }

/** The bill. Nobody has ever paid it. */
export class Receipt {
  readonly lines = new Map<string, Line>();
  private readonly seen = new Set<number>();
  /** `root` identifies the original item, so ten bits of one television are still one television. */
  add(def: ItemDef | null, price: number, root: number): void {
    if (!def || price <= 0) return; const l = this.lines.get(def.name);
    const first = !this.seen.has(root); this.seen.add(root);
    if (l) { if (first) l.count++; l.total += price; } else this.lines.set(def.name, { name: def.name, count: 1, total: price, quip: def.quips[Math.floor(Math.random() * def.quips.length)] });
  }
  get total(): number { let t = 0; for (const l of this.lines.values()) t += l.total; return t; }
  clear(): void { this.lines.clear(); this.seen.clear(); }
}
