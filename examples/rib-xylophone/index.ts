// Registration of rib-xylophone with the Skeleton. Code only. The host entry loads every apps/*/index.ts, so nothing else needs editing.
import { registerApp } from '../../skeleton/index';
import './theme.css';
import { interpreter, onAppEvent } from './checker';
import { mountWork } from './work/index';

registerApp('rib-xylophone', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  stageArt: { mountWork },
});
