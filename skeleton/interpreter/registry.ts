import type { Interpreter } from '../types/judging';

export interface InterpreterRegistry {
  register<S>(appId: string, interpreter: Interpreter<S>): void;
  /** The state type is the App's own, so callers get `unknown` here. */
  get(appId: string): Interpreter<unknown> | undefined;
  has(appId: string): boolean;
}

/** Creates an isolated registry (tests use one per case). */
export function createInterpreterRegistry(): InterpreterRegistry {
  const map = new Map<string, Interpreter<unknown>>();
  return {
    register(appId, interpreter) {
      if (map.has(appId)) throw new Error(`An interpreter is already registered for "${appId}"`);
      const types = interpreter.eventTypes;
      if (types.length === 0) throw new Error(`Interpreter "${appId}" declares no event types`);
      const seen = new Set<string>();
      for (const type of types) {
        if (typeof type !== 'string' || type.trim().length === 0) throw new Error(`Interpreter "${appId}" declares an invalid event type ${JSON.stringify(type)}`);
        if (seen.has(type)) throw new Error(`Interpreter "${appId}" declares the event type "${type}" more than once`);
        seen.add(type);
      }
      map.set(appId, interpreter as unknown as Interpreter<unknown>);
    },
    get: (appId) => map.get(appId),
    has: (appId) => map.has(appId),
  };
}

const defaultRegistry = createInterpreterRegistry();

/** Stores an Interpreter under the App id with its declared event types (Req 12.2 to 12.4). */
export function registerInterpreter<S>(appId: string, interpreter: Interpreter<S>): void {
  defaultRegistry.register(appId, interpreter);
}

export function getInterpreter(appId: string): Interpreter<unknown> | undefined {
  return defaultRegistry.get(appId);
}
