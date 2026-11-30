// Runs the solver off the main thread so hints and rewinds never jank the UI.
import { runSolverJob } from './solverJobs.js';

self.onmessage = (e) => {
  const { id, ...job } = e.data;
  self.postMessage({ id, result: runSolverJob(job) });
};
