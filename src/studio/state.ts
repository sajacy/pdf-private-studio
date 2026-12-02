import type { LoadedPdf } from './pdf/loader';

export type StudioMode = 'compare' | 'form' | 'export' | 'reorder' | 'combine';

export interface StudioState {
  mode: StudioMode;
  primaryPdf: LoadedPdf | null;
  comparePdf: LoadedPdf | null;
  combineDocs: LoadedPdf[];
}

export const studioState: StudioState = {
  mode: 'compare',
  primaryPdf: null,
  comparePdf: null,
  combineDocs: []
};

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
