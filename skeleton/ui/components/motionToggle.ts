import type { MotionStore } from '../../ambient/motion';
import type { BarControl } from './topbar';

/** Said when the device asks for less motion, so the learner knows why the toggle cannot switch motion on. */
export const MOTION_REDUCED_REASON = 'Motion is off because your device asks for less motion';

/**
 * The Motion on/off top bar control for the current store state. It is a toggle: `pressed` means motion is on, and the
 * icon changes with it, so state is not colour alone. Under reduced motion it reads "Motion off", carries the reason as
 * its hint, and a press does nothing: the toggle can turn motion off but never on against the device (Req 5.6).
 * Build it again (`TopBar.add`) when the store changes.
 */
export function motionBarControl(store: MotionStore): BarControl {
  const on = store.get() === 'on';
  return {
    id: 'motion',
    label: on ? 'Motion on' : 'Motion off',
    icon: 'motion-on',
    offIcon: 'motion-off',
    pressed: on,
    ...(store.canTurnOn() ? {} : { hint: MOTION_REDUCED_REASON }),
    onClick: () => {
      if (!store.canTurnOn()) return;
      store.setUser(store.get() !== 'on');
    },
  };
}
