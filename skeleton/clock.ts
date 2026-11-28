/** Source of time in milliseconds. Browser code uses `systemClock`; tests use a fake. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => performance.now() };
