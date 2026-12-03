export type PdfSource = 'upload' | 'url' | 'tab' | 'drive';

export interface LoadedPdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  source: PdfSource;
  url?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  size?: string;
}

export interface DriveLinkInfo {
  id: string;
  kind: 'drive' | 'gdoc';
}

function makeId(): string {
  return `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function extractDriveFileInfo(rawUrl: string): DriveLinkInfo | null {
  try {
    const url = new URL(rawUrl);
    if (url.hostname.includes('docs.google.com')) {
      const docMatch = url.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch) return { id: docMatch[1], kind: 'gdoc' };
    }
    if (!url.hostname.includes('drive.google.com') && !url.hostname.includes('docs.google.com')) {
      return null;
    }
    const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch) return { id: fileMatch[1], kind: 'drive' };
    const idParam = url.searchParams.get('id');
    if (idParam) return { id: idParam, kind: 'drive' };
    return null;
  } catch {
    return null;
  }
}

export function extractDriveFileId(rawUrl: string): string | null {
  return extractDriveFileInfo(rawUrl)?.id ?? null;
}

export function filenameFromUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const segment = url.pathname.split('/').filter(Boolean).pop() || 'document.pdf';
    return segment.toLowerCase().endsWith('.pdf') ? decodeURIComponent(segment) : `${decodeURIComponent(segment)}.pdf`;
  } catch {
    return 'document.pdf';
  }
}

export function assertPdfBytes(bytes: Uint8Array, label = 'file'): void {
  if (bytes.length < 5) {
    throw new Error(`The loaded ${label} is empty or too small to be a valid PDF.`);
  }
  const header = String.fromCharCode(...bytes.slice(0, 5));
  if (header !== '%PDF-') {
    throw new Error(`The loaded ${label} does not appear to be a valid PDF (missing %PDF- header).`);
  }
}

export async function loadFromFile(file: File): Promise<LoadedPdf> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  assertPdfBytes(bytes, file.name);
  return {
    id: makeId(),
    name: file.name,
    bytes,
    source: 'upload'
  };
}

async function fetchPdfBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Failed to fetch PDF (HTTP ${response.status} ${response.statusText})`);
  }
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

export class HostPermissionError extends Error {
  constructor(
    public readonly origin: string,
    public readonly targetUrl: string,
    public readonly source: PdfSource
  ) {
    super(`Permission is required to fetch PDF from ${origin}`);
    this.name = 'HostPermissionError';
  }
}

export const ALL_WEBSITES_ORIGINS = ['https://*/*', 'http://*/*'];

export async function hasAllWebsitesPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
    return false;
  }
  return chrome.permissions.contains({ origins: ALL_WEBSITES_ORIGINS });
}

export async function requestAllWebsitesPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    return false;
  }
  return chrome.permissions.request({ origins: ALL_WEBSITES_ORIGINS });
}

export async function revokeAllWebsitesPermission(): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.remove) {
    return false;
  }
  return chrome.permissions.remove({ origins: ALL_WEBSITES_ORIGINS });
}

export async function loadFromUrl(
  rawUrl: string,
  source: PdfSource = 'url',
  options: { requestPermission?: boolean } = {}
): Promise<LoadedPdf> {
  const driveInfo = extractDriveFileInfo(rawUrl);
  const targetUrl = driveInfo
    ? driveInfo.kind === 'gdoc'
      ? `https://docs.google.com/document/d/${encodeURIComponent(driveInfo.id)}/export?format=pdf`
      : `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveInfo.id)}`
    : rawUrl;

  let bytes: Uint8Array;
  try {
    bytes = await fetchPdfBytes(targetUrl);
  } catch (err) {
    if (typeof chrome !== 'undefined' && chrome.permissions) {
      const origin = `${new URL(targetUrl).origin}/*`;
      if (options.requestPermission) {
        const granted = await chrome.permissions.request({ origins: [origin] });
        if (granted) {
          bytes = await fetchPdfBytes(targetUrl);
        } else {
          throw err;
        }
      } else if (chrome.permissions.contains) {
        const hasPerm = await chrome.permissions.contains({ origins: [origin] });
        if (!hasPerm) {
          throw new HostPermissionError(origin, rawUrl, source);
        }
        throw err;
      } else {
        throw new HostPermissionError(origin, rawUrl, source);
      }
    } else {
      throw err;
    }
  }

  assertPdfBytes(bytes, filenameFromUrl(rawUrl));
  return {
    id: makeId(),
    name: filenameFromUrl(rawUrl),
    bytes,
    source,
    url: rawUrl
  };
}

export function getDriveAppId(): string {
  if (typeof chrome === 'undefined' || !chrome.runtime?.getManifest) return '';
  const manifest = chrome.runtime.getManifest() as chrome.runtime.ManifestV3 & {
    oauth2?: { client_id?: string };
  };
  const clientId = manifest.oauth2?.client_id ?? '';
  const match = clientId.match(/^(\d+)-/);
  return match ? match[1] : '';
}

export const PICKER_BRIDGE_URL = 'https://sajacy.github.io/pdf-private-studio/picker.html';

export async function requestDriveToken(): Promise<string> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
    throw new Error('Google Drive OAuth is only available inside the Chrome Extension environment.');
  }

  const granted = await chrome.permissions.request({ permissions: ['identity'] });
  if (!granted) {
    throw new Error('Identity permission was declined. You can still paste a public Google Drive link.');
  }

  const manifest = chrome.runtime.getManifest() as chrome.runtime.ManifestV3 & {
    oauth2?: { client_id?: string; scopes?: string[] };
  };
  const clientId = manifest.oauth2?.client_id;
  if (!clientId) {
    throw new Error(
      'Google Drive OAuth client_id is not configured in manifest.json yet. See README.md for setup, or paste a Drive share link in "Open URL".'
    );
  }

  const redirectUri = chrome.identity.getRedirectURL();
  const scopes = manifest.oauth2?.scopes?.length
    ? manifest.oauth2.scopes.join(' ')
    : 'https://www.googleapis.com/auth/drive.file';

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set('scope', scopes);
  authUrl.searchParams.set('include_granted_scopes', 'true');

  return new Promise<string>((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive: true },
      (redirectUrl) => {
        if (chrome.runtime.lastError || !redirectUrl) {
          reject(
            new Error(chrome.runtime.lastError?.message || 'Failed to obtain Google OAuth token')
          );
          return;
        }
        try {
          const parsed = new URL(redirectUrl);
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          const error = hashParams.get('error') || parsed.searchParams.get('error');
          if (error) {
            const desc =
              hashParams.get('error_description') ||
              parsed.searchParams.get('error_description') ||
              error;
            reject(new Error(`Google OAuth error: ${desc}`));
            return;
          }
          const token = hashParams.get('access_token');
          if (!token) {
            reject(new Error('Google OAuth response did not include an access token.'));
            return;
          }
          resolve(token);
        } catch {
          reject(new Error('Invalid OAuth redirect URL returned by browser.'));
        }
      }
    );
  });
}

export async function listDrivePdfs(token: string, query = ''): Promise<DriveFileItem[]> {
  const escaped = query.replace(/'/g, "\\'");
  const mimeFilter = [
    "mimeType='application/pdf'",
    "mimeType='application/vnd.google-apps.document'",
    "mimeType='application/msword'",
    "mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document'"
  ].join(' or ');
  const qParts = [`(${mimeFilter})`, 'trashed=false'];
  if (escaped.trim()) {
    qParts.push(`name contains '${escaped.trim()}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,mimeType,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '30'
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error(`Google Drive API error (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files ?? [];
}

export async function downloadDrivePdf(
  fileId: string,
  fileName: string,
  token: string,
  mimeType = 'application/pdf'
): Promise<LoadedPdf> {
  const isGoogleDoc = mimeType === 'application/vnd.google-apps.document';
  const isBinaryWord =
    mimeType === 'application/msword' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (isBinaryWord) {
    throw new Error(
      `"${fileName}" is a binary Word (.doc/.docx) file. Open it in Google Docs in Drive so it can be exported as PDF.`
    );
  }

  const endpoint = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;

  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error(`Failed to download from Google Drive (HTTP ${res.status})`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const pdfName = fileName.toLowerCase().endsWith('.pdf')
    ? fileName
    : `${fileName.replace(/\.docx?$/i, '')}.pdf`;
  assertPdfBytes(bytes, pdfName);
  return {
    id: makeId(),
    name: pdfName,
    bytes,
    source: 'drive'
  };
}
