import { CAMERA_FPS, CAMERA_HEIGHT, CAMERA_WIDTH, GATE_WATCHDOG_MS } from '../constants';

export interface CameraConstraints {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

export const DEFAULT_CAMERA: CameraConstraints = { width: CAMERA_WIDTH, height: CAMERA_HEIGHT, fps: CAMERA_FPS };

export interface CameraHandle {
  /** Hidden, never mirrored in the DOM (design.md). */
  readonly video: HTMLVideoElement;
  /**
   * The open stream, for a decorative camera preview (visual-design design.md, "Camera preview"). The preview shows
   * the same stream, so no second camera request is made, and `stop()` ends it for both. Optional so test fakes
   * without a stream still satisfy the type.
   */
  readonly stream?: MediaStream;
  /** Stops every media track and removes the video element (Req 2.5). Safe to call twice. */
  stop(): void;
}

/** Opens the camera. Tests supply a fake; the browser uses `createBrowserCameraSource`. */
export interface CameraSource {
  open(constraints: CameraConstraints): Promise<CameraHandle>;
}

export type CameraFailure = 'denied' | 'no-camera' | 'error';

/** Maps a getUserMedia error to what the learner is told (Req 2.3, 2.4). */
export function classifyCameraError(error: unknown): CameraFailure {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-camera';
  return 'error';
}

export function createBrowserCameraSource(doc: Document, nav: Navigator): CameraSource {
  return {
    async open(c) {
      if (!nav.mediaDevices?.getUserMedia) throw Object.assign(new Error('Camera API unavailable'), { name: 'NotFoundError' });
      const stream = await nav.mediaDevices.getUserMedia({
        video: { width: c.width, height: c.height, frameRate: c.fps, facingMode: 'user' },
        audio: false,
      });
      const video = doc.createElement('video');
      video.hidden = true;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('aria-hidden', 'true');
      video.srcObject = stream;
      doc.body.appendChild(video);
      try {
        await video.play();
      } catch (error) {
        stream.getTracks().forEach((t) => t.stop());
        video.remove();
        throw error;
      }
      let stopped = false;
      return {
        video,
        stream,
        stop() {
          if (stopped) return;
          stopped = true;
          stream.getTracks().forEach((t) => t.stop());
          video.srcObject = null;
          video.remove();
        },
      };
    },
  };
}

/** Calls back once per new camera frame, with a monotonic timestamp in milliseconds. */
export interface FrameScheduler {
  request(callback: (timestampMs: number) => void): number;
  cancel(handle: number): void;
}

/**
 * Uses `requestVideoFrameCallback` where it exists, and otherwise `requestAnimationFrame` with a
 * `currentTime` change check so the same frame is never processed twice (design.md, "Frame loop").
 */
export function createVideoFrameScheduler(video: HTMLVideoElement, win: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'>): FrameScheduler {
  const v = video;
  const native = new Map<number, number>();
  let next = 1;
  const useRvfc = typeof v.requestVideoFrameCallback === 'function';
  let lastTime = -1;
  return {
    request(callback) {
      const id = next++;
      if (useRvfc) {
        native.set(id, v.requestVideoFrameCallback((now) => {
          native.delete(id);
          callback(now);
        }));
      } else {
        const tick = (now: number): void => {
          if (v.readyState >= 2 && v.currentTime !== lastTime) {
            lastTime = v.currentTime;
            native.delete(id);
            callback(now);
          } else native.set(id, win.requestAnimationFrame(tick));
        };
        native.set(id, win.requestAnimationFrame(tick));
      }
      return id;
    },
    cancel(handle) {
      const h = native.get(handle);
      if (h === undefined) return;
      native.delete(handle);
      if (useRvfc) v.cancelVideoFrameCallback(h);
      else win.cancelAnimationFrame(h);
    },
  };
}

export interface TimerHost {
  setInterval(fn: () => void, ms: number): number;
  clearInterval(handle: number): void;
}

export interface Watchdog {
  /** Tell the watchdog a frame arrived at time t. */
  noteFrame(t: number): void;
  start(): void;
  stop(): void;
}

/**
 * Injects a `tick` into the gate when no camera frame has arrived for GATE_WATCHDOG_MS, so a hidden
 * tab or stalled stream still ends in Tracking_Loss (design.md, "Session gate").
 */
export function createWatchdog(timers: TimerHost, now: () => number, onTick: (t: number) => void): Watchdog {
  let handle: number | null = null;
  let lastFrame = 0;
  return {
    noteFrame(t) {
      lastFrame = t;
    },
    start() {
      if (handle !== null) return;
      lastFrame = now();
      handle = timers.setInterval(() => {
        const t = now();
        if (t - lastFrame >= GATE_WATCHDOG_MS) onTick(t);
      }, GATE_WATCHDOG_MS);
    },
    stop() {
      if (handle !== null) timers.clearInterval(handle);
      handle = null;
    },
  };
}
