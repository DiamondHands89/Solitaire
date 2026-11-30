// Promise API over the solver worker, with a main-thread fallback for
// WebViews that can't start module workers.
import { runSolverJob } from '../core/solverJobs.js';

export class SolverClient {
  constructor() {
    this.seq = 0;
    this.pending = new Map();
    try {
      this.worker = new Worker(new URL('../core/solver.worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        p.resolve(e.data.result);
      };
      this.worker.onerror = () => {
        this.worker = null;
        for (const [, p] of this.pending) p.resolve(runSolverJob(p.job));
        this.pending.clear();
      };
    } catch {
      this.worker = null;
    }
  }

  run(job) {
    if (!this.worker) return new Promise((r) => setTimeout(() => r(runSolverJob(job)), 0));
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve, job });
      this.worker.postMessage({ id, ...job });
    });
  }

  solve(input, maxNodes = 40000) {
    return this.run({ kind: 'solve', input, maxNodes });
  }

  rewind(inputs, { maxNodes = 30000, maxMs = 4000 } = {}) {
    return this.run({ kind: 'rewind', inputs, maxNodes, maxMs });
  }
}
