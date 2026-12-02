import { PDFDocument, degrees } from 'pdf-lib';

export interface PageSpec {
  docIndex: number;
  pageNumber: number; // 1-based
  rotationDelta: number; // 0, 90, 180, 270
}

export async function buildPdfFromPageSpecs(
  sources: Uint8Array[],
  specs: PageSpec[]
): Promise<Uint8Array> {
  if (specs.length === 0) {
    throw new Error('At least one page is required to build a PDF.');
  }

  const loadedDocs = await Promise.all(
    sources.map((bytes) => PDFDocument.load(bytes, { ignoreEncryption: true }))
  );
  const outDoc = await PDFDocument.create();

  for (const spec of specs) {
    const srcDoc = loadedDocs[spec.docIndex];
    if (!srcDoc) {
      throw new Error(`Invalid source document index: ${spec.docIndex}`);
    }
    const [copiedPage] = await outDoc.copyPages(srcDoc, [spec.pageNumber - 1]);
    if (spec.rotationDelta % 360 !== 0) {
      const currentAngle = copiedPage.getRotation().angle;
      copiedPage.setRotation(degrees((currentAngle + spec.rotationDelta + 360) % 360));
    }
    outDoc.addPage(copiedPage);
  }

  return outDoc.save();
}
