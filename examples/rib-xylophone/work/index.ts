// The work area of rib-xylophone, mounted by the lesson through `stageArt.mountWork`. Output only: it draws what the Interpreter commits and never judges.
// TODO: draw this app's own work here. Send any touch to the lesson with `host.input` or `host.press`.
import type { WorkHost, WorkState, WorkView } from '../../../skeleton/index';

export function mountWork(host: WorkHost): WorkView {
  const root = host.element.ownerDocument.createElement('p');
  root.className = 'bones-work-sample';
  host.element.append(root);
  return {
    update(state: WorkState) {
      root.textContent = JSON.stringify(state.committed);
    },
    destroy() {
      root.remove();
    },
  };
}
