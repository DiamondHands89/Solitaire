// Solver jobs shared by the worker and the main-thread fallback.
import { solve } from './solver.js';

export function runSolverJob(job) {
  if (job.kind === 'solve') return solve(job.input, { maxNodes: job.maxNodes });
  if (job.kind === 'rewind') {
    // inputs are history positions, oldest first: test from newest back.
    // Positions that differ only by stock draws are the same to the solver
    // (in draw-1), so each distinct position is tested once.
    const t0 = Date.now();
    const tried = new Set();
    for (let i = job.inputs.length - 1; i >= 0; i--) {
      const inp = job.inputs[i];
      const key = JSON.stringify([inp.found, inp.cols, inp.talon, inp.draw === 3 ? inp.w : 0]);
      if (tried.has(key)) continue;
      tried.add(key);
      const r = solve(inp, { maxNodes: job.maxNodes });
      if (r.status === 'win') return { index: i, path: r.path };
      if (Date.now() - t0 > job.maxMs) break;
    }
    return { index: -1 };
  }
  return null;
}
