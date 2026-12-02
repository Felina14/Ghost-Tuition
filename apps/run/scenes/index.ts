import type { TapPoint } from '../../../skeleton/index';
import { ROLES } from '../setup/steps';
import type { Role } from '../setup/steps';
import { DEFAULT_TAPS } from './defaults';

/** The size every sample scene is drawn at (the `width` and `height` of its SVG). */
export const SCENE_WIDTH = 640;
export const SCENE_HEIGHT = 480;

/** One of the three original Halloween scenes, drawn as SVG for this project. */
export interface SampleScene {
  readonly id: string;
  readonly title: string;
  /** What the scene shows, in words, for people who cannot see the picture. */
  readonly description: string;
  readonly svg: string;
  readonly taps: Readonly<Record<Role, TapPoint>>;
}

// The SVG files are read as text at build time. They are drawings made for this project: no third-party image.
const files = import.meta.glob<string>('./*.svg', { query: '?raw', import: 'default', eager: true });

const META: readonly { readonly id: string; readonly title: string; readonly description: string }[] = [
  { id: 'haunted-house-hill', title: 'Haunted House Hill', description: 'A little house on a hill. A sheet ghost stands in front, a bat flies by, and a striped pumpkin sits in the grass.' },
  { id: 'graveyard-gate', title: 'Graveyard Gate', description: 'An iron gate in a quiet graveyard. A skeleton cat sits by it, a spider hangs from a thread, and a lantern glows.' },
  { id: 'moonlit-pumpkin-patch', title: 'Moonlit Pumpkin Patch', description: 'A pumpkin field under a full moon. A scarecrow stands guard, a crow sits on a post, and a golden pumpkin shines.' },
];

export const SAMPLE_SCENES: readonly SampleScene[] = META.map((m) => ({
  ...m,
  svg: files[`./${m.id}.svg`] ?? '',
  taps: DEFAULT_TAPS[m.id] as Readonly<Record<Role, TapPoint>>,
}));

/** The scene's default taps in the order the setup asks for them: hero, monster, treasure. */
export function sceneTaps(scene: SampleScene): readonly TapPoint[] {
  return ROLES.map((r) => scene.taps[r]);
}
