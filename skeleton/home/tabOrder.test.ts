import { describe, expect, it } from 'vitest';
import { HOME_TAB_ORDER } from './tabOrder';

describe('home tab order (P34 constant part)', () => {
  it('is Bones, both doors left to right, the bell, the Motion toggle, the sound toggle, About (the brief)', () => {
    expect([...HOME_TAB_ORDER]).toEqual(['bones', 'door:1', 'door:2', 'bell', 'motion', 'sound', 'about']);
  });
});
