// The abacus's own screen (true-skeleton task 4): its work view, its Look bar layout and its chrome, registered as one `stageArt`. The board styling is
// this App's own stylesheet; the Skeleton keeps only the generic Look bar chrome.
import type { StageArt } from '../../../skeleton/index';
import './board.css';
import { LOOK_STAGE_CHROME, lookStageLayout } from './lookLayout';
import { mountWork } from './view';

export const boardStageArt: StageArt = { mountWork, layout: lookStageLayout, chrome: LOOK_STAGE_CHROME };
