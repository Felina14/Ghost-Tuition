import { BENCH_DURATION_MS, FPS_WINDOW_MS, TARGET_MIN_FPS } from '../constants';
import { minFpsOverRun } from './fps';

/** True for a URL query string that asks for the benchmark: `?bench=1`. */
export function isBenchMode(search: string): boolean {
  return new URLSearchParams(search).get('bench') === '1';
}

export interface BenchReport {
  readonly durationMs: number;
  readonly frames: number;
  /** Lowest rate over every sliding 5-second window, or null if the run was shorter than one window. */
  readonly minFps: number | null;
  readonly meanFps: number;
  /** True when the run covered the full benchmark duration and the minimum is at least TARGET_MIN_FPS. */
  readonly pass: boolean;
}

export function benchReport(timestamps: readonly number[]): BenchReport {
  const first = timestamps[0] ?? 0;
  const last = timestamps[timestamps.length - 1] ?? 0;
  const durationMs = Math.max(0, last - first);
  const minFps = minFpsOverRun(timestamps, FPS_WINDOW_MS);
  return {
    durationMs,
    frames: timestamps.length,
    minFps,
    meanFps: durationMs > 0 ? ((timestamps.length - 1) * 1000) / durationMs : 0,
    pass: minFps !== null && minFps >= TARGET_MIN_FPS && durationMs >= BENCH_DURATION_MS,
  };
}

export function formatBenchReport(r: BenchReport): string {
  const f = (n: number | null): string => (n === null ? 'n/a' : n.toFixed(1));
  return [
    `Benchmark: ${(r.durationMs / 1000).toFixed(1)} s, ${r.frames} frames`,
    `Minimum over any ${FPS_WINDOW_MS / 1000}-second window: ${f(r.minFps)} fps (target ${TARGET_MIN_FPS})`,
    `Mean: ${f(r.meanFps)} fps`,
    r.pass ? 'Result: PASS' : 'Result: FAIL or incomplete',
  ].join('\n');
}

/** Collects frame timestamps for the `?bench=1` run. Record the printed report in the README. */
export function createBenchRecorder(): { record(t: number): void; done(): boolean; report(): BenchReport } {
  const stamps: number[] = [];
  return {
    record: (t) => void stamps.push(t),
    done: () => stamps.length > 0 && (stamps[stamps.length - 1] as number) - (stamps[0] as number) >= BENCH_DURATION_MS,
    report: () => benchReport(stamps),
  };
}
