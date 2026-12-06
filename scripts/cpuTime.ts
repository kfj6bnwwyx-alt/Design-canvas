/** The CPU time this thread has had, in milliseconds; the whole process's where Node can't say (before 23.9). */
export function cpuNow(): number {
  const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage();
  return (user + system) / 1000;
}

/**
 * How long `run` takes, in milliseconds of this thread's own CPU time, for tests that bound how long work takes.
 * Vitest runs each test file in a process of its own, so other work on the machine, other test files included, doesn't
 * count, as it does on the clock. Nor do the process's other threads: the garbage collector's helpers and the compiler
 * work alongside on many cores at once, and counting them put a 1.5 s parse at 4 s. A test of something with a budget
 * on the clock should give it no limit, or what's measured is the machine.
 */
export function cpuTime(run: () => void): number {
  const start = cpuNow();
  run();
  return cpuNow() - start;
}
