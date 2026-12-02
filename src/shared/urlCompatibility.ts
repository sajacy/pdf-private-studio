export type CompatibleUrlKind = 'pdf' | 'gdoc' | 'drive';

export interface CompatibleUrlMatch {
  kind: CompatibleUrlKind;
  label: string;
}

export function classifyCompatibleUrl(rawUrl: string): CompatibleUrlMatch | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'file:') {
      return null;
    }

    if (/\.pdf$/i.test(parsed.pathname) || /\.pdf(\?|#|$)/i.test(parsed.href)) {
      return { kind: 'pdf', label: 'PDF' };
    }

    if (parsed.hostname.includes('docs.google.com') && /\/document\/d\/[a-zA-Z0-9_-]+/.test(parsed.pathname)) {
      return { kind: 'gdoc', label: 'Google Doc → PDF' };
    }

    if (
      parsed.hostname.includes('drive.google.com') &&
      (/\/file\/d\/[a-zA-Z0-9_-]+/.test(parsed.pathname) || parsed.searchParams.has('id'))
    ) {
      return { kind: 'drive', label: 'Drive File' };
    }

    return null;
  } catch {
    return null;
  }
}

export function isCompatibleUrl(rawUrl: string): boolean {
  return classifyCompatibleUrl(rawUrl) !== null;
}
