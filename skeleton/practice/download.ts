import type { Downloader } from './panel';

/** The parts of the browser window a download needs. */
export interface DownloadWindow {
  readonly Blob: typeof Blob;
  readonly URL: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
}

/**
 * The browser Downloader: the text becomes a Blob, a temporary link points at it and is clicked, then both are dropped.
 * It makes no network request and stores nothing (Req 21.7, 21.9).
 */
export function createBrowserDownloader(win: DownloadWindow, doc: Document): Downloader {
  return (filename, mime, text) => {
    const url = win.URL.createObjectURL(new win.Blob([text], { type: mime }));
    const a = doc.createElement('a');
    a.href = url;
    a.download = filename;
    a.hidden = true;
    doc.body.append(a);
    a.click();
    a.remove();
    win.URL.revokeObjectURL(url);
  };
}
