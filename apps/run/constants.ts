// Photo Run's own constants: the model loader, the still-image picker and the playfield. They moved out of the Skeleton with their code (true-skeleton 3.1 to 3.3).

// The segmenter loader (apps/run/mediapipe).

/** Pinned @mediapipe/tasks-vision version for the wasm files. A test checks it equals the installed package version. */
export const MEDIAPIPE_VERSION = '1.2.3';
/** The delegate for the interactive segmenter. One cut per tap does not need the GPU, and the CPU delegate avoids GPU context loss on low-end phones. */
export const SEGMENTER_DELEGATE = 'CPU';

// The playfield (apps/run/play/playfield.ts).

/** Widest a playfield is when its caller sets no `maxWidth`, in CSS pixels. 960 is the value the playfield always had, so existing callers do not change size. */
export const PLAYFIELD_DEFAULT_MAX_WIDTH_PX = 960;
/** Aspect ratio (width over height) the preview box assumes until the video reports its size. 4:3 is the most common webcam shape, and a box that is a little wrong for a moment is better than one that jumps. */
export const STREAM_ASPECT_FALLBACK = 4 / 3;
/** Caps the canvas backing store on high-density displays, so a full-width road does not cost more fill than a phone can draw at 20 frames per second. 1.5 is the cap the Skeleton's own canvases use. */
export const PLAYFIELD_MAX_DPR = 1.5;

// The still-image picker (apps/run/stillImage).

/** Longest side, in pixels, of a chosen photo. 1280 is sharp enough for a backdrop on a 1280 px stage, and it bounds memory for a 12-megapixel phone photo. */
export const PHOTO_MAX_SIDE_PX = 1280;
