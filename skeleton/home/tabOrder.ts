/** The Tab order of the Home (the brief): Bones, both doors left to right, the bell, the Motion toggle, the sound toggle, About. Nothing else is focusable. */
export const HOME_TAB_ORDER = ['bones', 'door:1', 'door:2', 'bell', 'motion', 'sound', 'about'] as const;

export type HomeTabStop = (typeof HOME_TAB_ORDER)[number];
