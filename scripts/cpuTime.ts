/**
 * How long `run` takes, in milliseconds of this process's own CPU time, for tests that bound how long work takes.
 * Vitest runs each test file in a process of its own, so other work on the machine, other test files included, doesn't
 * count, as it does on the clock. A test of something with a budget on the clock should give it no limit, or what's
 * measured is the machine.
 */
export function cpuTime(run: () => void): number {
  const start = process.cpuUsage();
  run();
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1000;
}
