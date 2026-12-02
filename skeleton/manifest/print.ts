import { printIllustration, printPad, printReadout } from './keysPad';
import { printStep } from './steps';
import type { Citation, Item, ItemNotice, LessonManifest, Level, PassCriteria, SourceEntry } from '../types/lesson';
import { SOURCE_KEYS } from './validate';

function pass(p: PassCriteria): unknown {
  return 'consecutiveCorrect' in p
    ? { consecutiveCorrect: p.consecutiveCorrect }
    : { correctOf: { correct: p.correctOf.correct, attempts: p.correctOf.attempts } };
}

function citation(c: Citation): unknown {
  return { source: c.source, ...(c.url !== undefined ? { url: c.url } : {}), ...(c.variant !== undefined ? { variant: c.variant } : {}) };
}

function item(i: Item): unknown {
  return {
    id: i.id,
    label: i.label,
    ...(i.recording !== undefined ? { recording: i.recording } : {}),
    ...(i.recordings !== undefined ? { recordings: [...i.recordings] } : {}),
    ...(i.prompt !== undefined ? { prompt: i.prompt } : {}),
    ...(i.notices !== undefined ? { notices: i.notices.map((n: ItemNotice) => ({ icon: n.icon, text: n.text })) } : {}),
    ...(i.citation ? { citation: citation(i.citation) } : {}),
    ...(i.attemptWindowMs !== undefined ? { attemptWindowMs: i.attemptWindowMs } : {}),
    ...(i.requiredHands ? { requiredHands: [...i.requiredHands] } : {}),
    pass: pass(i.pass),
    ...(i.target ? { target: i.target } : {}),
    ...(i.steps ? { steps: i.steps.map(printStep) } : {}),
    ...(i.demo ? { demo: [...i.demo] } : {}),
    ...(i.illustration ? { illustration: printIllustration(i.illustration) } : {}),
  };
}

function level(l: Level): unknown {
  return { id: l.id, items: [...l.items], ...(l.unavailable !== undefined ? { unavailable: l.unavailable } : {}) };
}

/** Canonical lesson.json text: fixed key order, 2-space indent, trailing newline (Req 15.13). */
export function printManifest(m: LessonManifest): string {
  const doc = {
    id: m.id,
    title: m.title,
    description: m.description,
    ...(m.icon !== undefined ? { icon: m.icon } : {}),
    ...(m.doorArt !== undefined ? { doorArt: m.doorArt } : {}),
    ...(m.audience !== undefined ? { audience: m.audience } : {}),
    ...(m.route !== undefined ? { route: m.route } : {}),
    ...(m.infoSheet !== undefined ? { infoSheet: m.infoSheet } : {}),
    ...(m.cameraFreePath !== undefined ? { cameraFreePath: m.cameraFreePath } : {}),
    ...(m.hidden !== undefined ? { hidden: m.hidden } : {}),
    order: m.order,
    ...(m.featured !== undefined ? { featured: m.featured } : {}),
    landmarkers: [...m.landmarkers],
    ...(m.normalisation !== undefined ? { normalisation: m.normalisation } : {}),
    ...(m.requiredHands ? { requiredHands: [...m.requiredHands] } : {}),
    ...(m.requiresCitation !== undefined ? { requiresCitation: m.requiresCitation } : {}),
    ...(m.inputs ? { inputs: [...m.inputs] } : {}),
    ...(m.penHand !== undefined ? { penHand: m.penHand } : {}),
    ...(m.zones ? { zones: { bands: [...m.zones.bands], ...(m.zones.line ? { line: { at: m.zones.line.at, label: m.zones.line.label } } : {}), ...(m.zones.from !== undefined ? { from: m.zones.from } : {}), ...(m.zones.to !== undefined ? { to: m.zones.to } : {}) } } : {}),
    ...(m.speechLanguages ? { speechLanguages: [...m.speechLanguages] } : {}),
    ...(m.keys ? { keys: [...m.keys] } : {}),
    ...(m.pad ? { pad: printPad(m.pad) } : {}),
    ...(m.readout ? { readout: printReadout(m.readout) } : {}),
    ...(m.coach !== undefined ? { coach: m.coach } : {}),
    ...(m.practiceTest !== undefined ? { practiceTest: m.practiceTest } : {}),
    ...(m.airOptIn !== undefined ? { airOptIn: m.airOptIn } : {}),
    ...(m.keyHints ? { keyHints: [...m.keyHints] } : {}),
    ...(m.guideModes ? { guideModes: { ...m.guideModes } } : {}),
    ...(m.stepNoun !== undefined ? { stepNoun: m.stepNoun } : {}),
    supportLevels: [...m.supportLevels],
    ...(m.initialSupport !== undefined ? { initialSupport: m.initialSupport } : {}),
    ...(m.demoSpeeds ? { demoSpeeds: { ...m.demoSpeeds } } : {}),
    ...(m.lessonNotes ? { lessonNotes: [...m.lessonNotes] } : {}),
    ...(m.sources ? { sources: m.sources.map(printSource) } : {}),
    ...(m.noDemoText !== undefined ? { noDemoText: m.noDemoText } : {}),
    ...(m.minimalChrome !== undefined ? { minimalChrome: m.minimalChrome } : {}),
    items: m.items.map(item),
    levels: m.levels.map(level),
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** One source entry with its keys in the fixed order (title, author, publisher, year, url, note), absent fields left out, so print then parse is equal. */
function printSource(e: SourceEntry): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of SOURCE_KEYS) if (e[key] !== undefined) out[key] = e[key] as string;
  return out;
}
