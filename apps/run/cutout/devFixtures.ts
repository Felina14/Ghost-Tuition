import type { TapPoint } from './types';

/** One image for the dev-only check page: generated SVG drawn for this project, so no third-party image is used. */
export interface CheckFixture {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly svg: string;
  readonly tap: TapPoint;
}

const head = (extra = ''): string => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"${extra}>`;

/** Fixed images and tap points (`CHECK_TAPS` are the `tap` fields). Two clean subjects, and one tiny subject that should trigger the fallback. */
export const CHECK_FIXTURES: readonly CheckFixture[] = [
  {
    id: 'pumpkin',
    title: 'Pumpkin on plain ground',
    note: 'A clear subject: a mask is expected.',
    tap: { x: 0.5, y: 0.56 },
    svg: `${head()}<rect width="640" height="480" fill="#3b4a6b"/><rect y="360" width="640" height="120" fill="#2b3350"/><ellipse cx="320" cy="270" rx="130" ry="105" fill="#ff8f2e"/><ellipse cx="270" cy="270" rx="55" ry="100" fill="#ff7a00" opacity=".6"/><ellipse cx="370" cy="270" rx="55" ry="100" fill="#ff7a00" opacity=".6"/><rect x="305" y="145" width="30" height="45" rx="10" fill="#4f8a3a"/><path d="M270 250 l25 -25 l25 25z M340 250 l25 -25 l25 25z" fill="#1a1033"/><path d="M270 305 q50 40 100 0" stroke="#1a1033" stroke-width="12" fill="none" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'ghost',
    title: 'Ghost in the night sky',
    note: 'A bright subject on a dark gradient: a mask is expected.',
    tap: { x: 0.5, y: 0.5 },
    svg: `${head()}<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17123a"/><stop offset="1" stop-color="#0d0b1e"/></linearGradient></defs><rect width="640" height="480" fill="url(#g)"/><circle cx="90" cy="80" r="3" fill="#f4efe4"/><circle cx="500" cy="60" r="3" fill="#f4efe4"/><circle cx="560" cy="150" r="2" fill="#f4efe4"/><path d="M230 380 V230 a90 90 0 0 1 180 0 V380 l-30 -28 l-30 28 l-30 -28 l-30 28 l-30 -28z" fill="#f4efe4"/><circle cx="290" cy="235" r="14" fill="#1a1033"/><circle cx="350" cy="235" r="14" fill="#1a1033"/><ellipse cx="320" cy="285" rx="20" ry="14" fill="#1a1033"/></svg>`,
  },
  {
    id: 'bat',
    title: 'Tiny bat over hills',
    note: 'A very small subject: the fallback (tiny mask) is likely.',
    tap: { x: 0.78, y: 0.14 },
    svg: `${head()}<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1b5c"/><stop offset="1" stop-color="#d9776b"/></linearGradient></defs><rect width="640" height="480" fill="url(#s)"/><path d="M0 380 q120 -110 260 -30 t380 -20 V480 H0z" fill="#1a1033"/><path d="M0 430 q160 -70 320 -10 t320 -10 V480 H0z" fill="#0d0b1e"/><path d="M490 65 q10 -14 22 0 q10 -10 20 2 q-8 4 -12 12 q-6 -4 -10 0 q-4 -4 -10 0 q-4 -8 -12 -12z" fill="#0d0b1e"/></svg>`,
  },
];
