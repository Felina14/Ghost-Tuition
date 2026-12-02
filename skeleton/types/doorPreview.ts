/** What the Skeleton gives an App's door preview: the opening to draw in and whether it may move. Nothing else: no camera, microphone, audio, socket or MediaPipe handle. */
export interface DoorPreviewHost {
  /** The opening inside the door. The preview adds its elements here. */
  readonly element: HTMLElement;
  /** True while motion is allowed (not reduced, not switched off, tab visible). Read it each time; do not cache it. */
  readonly motionAllowed: () => boolean;
}

/** A live, playable preview inside a Hub door. */
export interface DoorPreview {
  /** The door opened: begin running. */
  start(): void;
  /** The door closed: stop and release every timer and animation frame. */
  stop(): void;
  /** The door is gone: remove what the preview added. */
  dispose(): void;
}

/** An App's door preview factory, registered as `doorPreview`. */
export type DoorPreviewFactory = (host: DoorPreviewHost) => DoorPreview;
