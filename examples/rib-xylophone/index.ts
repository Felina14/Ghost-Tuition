// Registration of rib-xylophone with the Skeleton. Code only. The host entry loads this file only with `?examples=1`. The app is its lesson file, its checker, its
// work area (`stageArt.mountWork`) and its theme; the Skeleton does the showing, judging, teaching and talking.
import { registerApp } from '../../skeleton/index';
import './theme.css';
import { interpreter, onAppEvent } from './checker';
import { demonstrate } from './demonstration';
import { ribStageArt } from './work/index';

registerApp('rib-xylophone', {
  interpreter,
  onAppEvent: (event, item) => onAppEvent(event, item),
  demonstrate,
  stageArt: ribStageArt,
});
