/**
 * Where the Photo Run work area puts things in the room the lesson gives it (`WorkView.resize`). Pure, so the sizes are tested without a
 * browser. The road keeps 16:10 and is as large as the room allows with its button row directly under it; the setup fits the picture
 * choice, or the photo with its sticker tray beside it, and the Play row, into the same room.
 */

/** Width over height of the road (photo-run-polish Req 3.2). */
export const ROAD_ASPECT = 16 / 10;
/** Widest the road gets, in CSS pixels (photo-run-polish Req 3.3). */
export const ROAD_MAX_W = 1120;
/** Height of the row under the road: a 56 px primary button and an 8 px gap above it. */
export const RUN_ACTION_ROW_PX = 64;
/** Height of the Play row under the setup: the same 56 px button and its gap. */
export const SETUP_PLAY_ROW_PX = 64;
/** Height of the one-line prompt at the top of the setup (1.125rem text at 1.5 line height, plus its gap). */
export const SETUP_PROMPT_PX = 36;
/** Height kept under a scene picture for its title and its two-line description, in px. */
export const SCENE_TEXT_PX = 96;
/** Width of the sticker tray beside the photo on a wide room, in px: a 64 px sticker, its note and the "Tap again" button. */
export const TRAY_W_PX = 260;
/** Gap between parts, in px (the 16 px spacing token). */
export const GAP_PX = 16;
/** Below this room width the setup stacks (photo above the tray, scenes two by two) instead of side by side. */
export const SETUP_COMPACT_W_PX = 640;

export interface Size {
  readonly w: number;
  readonly h: number;
}

/** The road and its button row in a room of `w` by `h`: the largest 16:10 road that leaves the row under it. */
export function runStageLayout(w: number, h: number): { readonly field: Size; readonly rowH: number } {
  const availH = Math.max(1, h - RUN_ACTION_ROW_PX);
  const fw = Math.max(1, Math.min(w, availH * ROAD_ASPECT, ROAD_MAX_W));
  return { field: { w: Math.floor(fw), h: Math.floor(fw / ROAD_ASPECT) }, rowH: RUN_ACTION_ROW_PX };
}

export interface SetupLayout {
  /** True for a narrow room: things stack. */
  readonly compact: boolean;
  /** Most the photo may take. */
  readonly photo: Size;
  readonly trayW: number;
  /** Tallest a scene picture may be. */
  readonly thumbH: number;
  /** Height of the setup part (the room less the Play row). */
  readonly setupH: number;
}

/** The setup in a room of `w` by `h`. Pure. */
export function setupLayout(w: number, h: number, photoAspect = ROAD_ASPECT): SetupLayout {
  const compact = w < SETUP_COMPACT_W_PX;
  const setupH = Math.max(1, h - SETUP_PLAY_ROW_PX);
  const body = Math.max(1, setupH - SETUP_PROMPT_PX);
  const cols = compact ? 2 : 4;
  const cardW = (w - (cols - 1) * GAP_PX) / cols;
  const rows = compact ? 2 : 1;
  const thumbH = Math.max(24, Math.min(cardW / photoAspect, (body - (rows - 1) * GAP_PX) / rows - SCENE_TEXT_PX));
  const trayW = compact ? w : TRAY_W_PX;
  const photoRoomW = compact ? w : Math.max(1, w - TRAY_W_PX - GAP_PX);
  // Compact: the photo takes the upper part, the tray (one row of three small stickers) the rest.
  const photoRoomH = compact ? Math.max(1, body - 120 - GAP_PX) : body;
  const pw = Math.min(photoRoomW, photoRoomH * photoAspect);
  return { compact, photo: { w: Math.floor(pw), h: Math.floor(pw / photoAspect) }, trayW, thumbH: Math.floor(thumbH), setupH };
}
