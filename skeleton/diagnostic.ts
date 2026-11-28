/** Receives one formatted diagnostic line. The default sink is console.warn. */
export type DiagnosticSink = (line: string) => void;

let sink: DiagnosticSink = (line) => {
  console.warn(line);
};

/** Replaces the sink (tests use this to capture diagnostics). Returns the previous sink. */
export function setDiagnosticSink(next: DiagnosticSink): DiagnosticSink {
  const previous = sink;
  sink = next;
  return previous;
}

/**
 * Reports a problem in an App-supplied module, naming it (Req 11.7, 11.8, 26.2).
 * `scope` is the kind of module (for example "checker" or "interpreter"), `name` its identifier.
 */
export function diagnostic(scope: string, name: string, message: string): string {
  const line = `[bones] ${scope} "${name}": ${message}`;
  sink(line);
  return line;
}
