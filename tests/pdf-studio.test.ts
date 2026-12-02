import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { diffLines, generateHtmlDiffReport, generateMarkdownDiffReport } from '../src/studio/pdf/diff';
import { exportPagesAsPdf, parsePageRange } from '../src/studio/pdf/exporter';
import { buildPdfFromPageSpecs, reorderSpecs } from '../src/studio/pdf/organizer';
import { applyFormAndAnnotations, inspectFormFields } from '../src/studio/pdf/form';
import { assertPdfBytes, extractDriveFileId, extractDriveFileInfo, filenameFromUrl } from '../src/studio/pdf/loader';
import { applyTheme, formatThemeButton, nextTheme } from '../src/shared/theme';
import { classifyCompatibleUrl, isCompatibleUrl } from '../src/shared/urlCompatibility';

async function createSamplePdf(pageCount: number, withForm = false): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 600]);
    page.drawText(`Sample Page ${i + 1}`, { x: 40, y: 520, size: 18 });
  }
  if (withForm) {
    const form = doc.getForm();
    const nameField = form.createTextField('full_name');
    nameField.setText('');
    nameField.addToPage(doc.getPages()[0], { x: 40, y: 440, width: 200, height: 24 });

    const agreeBox = form.createCheckBox('agree_terms');
    agreeBox.addToPage(doc.getPages()[0], { x: 40, y: 400, width: 18, height: 18 });
  }
  return doc.save();
}

describe('diffLines & reports', () => {
  it('detects added, removed, and equal lines', () => {
    const diff = diffLines(['alpha', 'beta', 'gamma'], ['alpha', 'beta-2', 'gamma', 'delta']);
    expect(diff.filter((d) => d.kind === 'removed').map((d) => d.text)).toEqual(['beta']);
    expect(diff.filter((d) => d.kind === 'added').map((d) => d.text)).toEqual(['beta-2', 'delta']);
    expect(diff.filter((d) => d.kind === 'equal').map((d) => d.text)).toEqual(['alpha', 'gamma']);
  });

  it('generates HTML and Markdown diff reports', () => {
    const report = {
      docAName: 'a.pdf',
      docBName: 'b.pdf',
      docAPages: 1,
      docBPages: 1,
      generatedAt: '2026-12-01T00:00:00Z',
      pages: [
        {
          pageNumber: 1,
          lines: [{ kind: 'added' as const, text: 'New clause', lineB: 1 }],
          addedCount: 1,
          removedCount: 0,
          pixelDiffPercent: 2.5
        }
      ]
    };

    const html = generateHtmlDiffReport(report);
    expect(html).toContain('PDF Comparison Report');
    expect(html).toContain('New clause');

    const md = generateMarkdownDiffReport(report);
    expect(md).toContain('+ New clause');
  });
});

describe('exporter', () => {
  it('parses page ranges accurately', () => {
    expect(parsePageRange('1-3, 5, 8-7', 10)).toEqual([1, 2, 3, 5, 7, 8]);
    expect(parsePageRange('', 4)).toEqual([1, 2, 3, 4]);
  });

  it('extracts selected pages into a new PDF', async () => {
    const src = await createSamplePdf(4);
    const out = await exportPagesAsPdf(src, [2, 4]);
    const loaded = await PDFDocument.load(out);
    expect(loaded.getPageCount()).toBe(2);
  });
});

describe('organizer (reorder & combine)', () => {
  it('reorders, rotates, and combines pages across documents', async () => {
    const pdfA = await createSamplePdf(2);
    const pdfB = await createSamplePdf(3);

    const combined = await buildPdfFromPageSpecs(
      [pdfA, pdfB],
      [
        { docIndex: 1, pageNumber: 3, rotationDelta: 90 },
        { docIndex: 0, pageNumber: 1, rotationDelta: 0 },
        { docIndex: 1, pageNumber: 1, rotationDelta: 180 }
      ]
    );

    const loaded = await PDFDocument.load(combined);
    expect(loaded.getPageCount()).toBe(3);
    expect(loaded.getPages()[0].getRotation().angle).toBe(90);
    expect(loaded.getPages()[2].getRotation().angle).toBe(180);
  });

  it('computes exact drop-before and drop-after insertion order', () => {
    expect(reorderSpecs(['A', 'B', 'C', 'D'], 0, 2, true)).toEqual(['B', 'A', 'C', 'D']);
    expect(reorderSpecs(['A', 'B', 'C', 'D'], 0, 2, false)).toEqual(['B', 'C', 'A', 'D']);
    expect(reorderSpecs(['A', 'B', 'C', 'D'], 3, 1, true)).toEqual(['A', 'D', 'B', 'C']);
    expect(reorderSpecs(['A', 'B', 'C', 'D'], 3, 1, false)).toEqual(['A', 'B', 'D', 'C']);
  });
});

describe('form inspection & filling', () => {
  it('inspects, fills, annotates, and flattens AcroForm fields', async () => {
    const src = await createSamplePdf(1, true);
    const fields = await inspectFormFields(src);
    expect(fields.map((f) => f.name)).toEqual(['full_name', 'agree_terms']);

    const filled = await applyFormAndAnnotations(
      src,
      { full_name: 'Ada Lovelace', agree_terms: true },
      [{ id: '1', pageNumber: 1, kind: 'text', text: 'Signed', xRatio: 0.2, yRatio: 0.8, fontSize: 12 }],
      true
    );

    const afterFlatten = await inspectFormFields(filled);
    expect(afterFlatten.length).toBe(0);
  });
});

describe('loader helpers', () => {
  it('extracts Google Drive file IDs and filenames', () => {
    expect(extractDriveFileId('https://drive.google.com/file/d/1AbC_dEfG-123/view?usp=sharing')).toBe(
      '1AbC_dEfG-123'
    );
    expect(extractDriveFileId('https://drive.google.com/open?id=XYZ987')).toBe('XYZ987');
    expect(extractDriveFileInfo('https://docs.google.com/document/d/DOC_123/edit')).toEqual({
      id: 'DOC_123',
      kind: 'gdoc'
    });
    expect(extractDriveFileId('https://example.com/test.pdf')).toBeNull();
    expect(filenameFromUrl('https://example.com/docs/annual-report.pdf?download=1')).toBe('annual-report.pdf');
  });

  it('validates PDF magic bytes', () => {
    expect(() => assertPdfBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).not.toThrow();
    expect(() => assertPdfBytes(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]))).toThrow();
  });
});

describe('theme preference', () => {
  it('cycles system -> light -> dark -> system and applies data-theme attribute', () => {
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');

    expect(formatThemeButton('system').text).toContain('System');
    expect(formatThemeButton('light').text).toContain('Light');
    expect(formatThemeButton('dark').text).toContain('Dark');

    const attrs = new Map<string, string>();
    const mockRoot = {
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      removeAttribute: (k: string) => attrs.delete(k)
    } as unknown as HTMLElement;

    applyTheme('dark', mockRoot);
    expect(attrs.get('data-theme')).toBe('dark');
    applyTheme('light', mockRoot);
    expect(attrs.get('data-theme')).toBe('light');
    applyTheme('system', mockRoot);
    expect(attrs.has('data-theme')).toBe(false);
  });
});

describe('URL compatibility detection', () => {
  it('detects PDFs, Google Docs, and Google Drive links consistently', () => {
    expect(classifyCompatibleUrl('https://example.com/report.pdf')?.kind).toBe('pdf');
    expect(classifyCompatibleUrl('https://example.com/report.PDF?download=1')?.kind).toBe('pdf');
    expect(classifyCompatibleUrl('https://docs.google.com/document/d/abc123_XYZ/edit')?.kind).toBe('gdoc');
    expect(classifyCompatibleUrl('https://drive.google.com/file/d/file_999/view')?.kind).toBe('drive');
    expect(isCompatibleUrl('https://example.com/index.html')).toBe(false);
    expect(isCompatibleUrl('chrome://extensions')).toBe(false);
  });
});
