import type { FractureResult, Request, Response, Shape } from "./protocol";
import type { MeshSource, PieceMesh, SeedPattern, V3 } from "./shell";

type Pending = { resolve: (r: never) => void; reject: (e: Error) => void };
type WithoutReq<T> = T extends { req: number } ? Omit<T, "req"> : never;

/** Talks to the fracture worker. Nothing here ever blocks a frame. */
export class FractureClient {
  private readonly worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private readonly pending = new Map<number, Pending>();
  private next = 1;
  /** Things you just hit go first; stocking up for later can wait. */
  private readonly soon: Request[] = []; private readonly later: Request[] = []; private busy = 0;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Response>) => {
      const m = e.data, p = this.pending.get(m.req);
      this.pending.delete(m.req); this.busy--; this.pump();
      if (!p) return;
      if (m.type === "failed") p.reject(new Error(m.message));
      else p.resolve((m.type === "defined" ? m.piece : m.result) as never);
    };
    this.worker.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message));
      this.pending.clear();
    };
  }

  define(key: string, shape: Shape, mesh?: MeshSource, urgent = false): Promise<PieceMesh> { return this.ask({ type: "define", key, shape, ...(mesh && { mesh }) }, urgent); }
  fracture(source: string | number, pattern: SeedPattern, urgent = true): Promise<FractureResult> { return this.ask({ type: "fracture", source, pattern }, urgent); }
  slice(source: string | number, n: V3, d: number, hot: number): Promise<FractureResult> { return this.ask({ type: "slice", source, n, d, hot }, true); }
  release(ids: number[]): void { if (ids.length) this.worker.postMessage({ type: "release", ids } satisfies Request); }

  private pump(): void { while (this.busy < 2) { const m = this.soon.shift() ?? (this.busy < 1 ? this.later.shift() : undefined); if (!m) return; this.busy++; this.worker.postMessage(m); } }
  private ask<T>(m: WithoutReq<Request>, urgent: boolean): Promise<T> {
    const req = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(req, { resolve: resolve as Pending["resolve"], reject });
      (urgent ? this.soon : this.later).push({ ...m, req } as Request); this.pump();
    });
  }
}
