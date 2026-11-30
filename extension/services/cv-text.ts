import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface TextChunk {
  x: number;
  y: number;
  width: number;
  text: string;
}

/**
 * Extract plain text locally in the browser. No CV content leaves the device here.
 * Works for PDF, DOCX and TXT; other types fail with a readable error.
 */
export async function extractCvText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return extractPdf(file);
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return extractDocx(file);
  if (name.endsWith('.txt') || file.type.startsWith('text/')) return (await file.text()).trim();
  throw new Error('Unsupported file type. Please upload a PDF, DOCX or TXT file.');
}

async function extractPdf(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // MV3 CSP forbids remote worker fetches; pdf.js loads its worker from the extension bundle.
  const task = pdfjs.getDocument({
    data: bytes,
    useWorkerFetch: false,
    useSystemFonts: true,
  });
  const document = await task.promise;

  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const chunks: TextChunk[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      chunks.push({
        x: item.transform[4],
        y: item.transform[5],
        width: item.width || 0,
        text: item.str,
      });
    }
    pages.push(renderChunks(chunks, page.getViewport({ scale: 1 }).width));
    page.cleanup();
  }
  await task.destroy();
  return pages.join('\n').trim();
}

/** Rebuild lines from positioned text fragments, with a simple two-column fallback. */
function renderChunks(chunks: TextChunk[], pageWidth: number): string {
  if (!chunks.length) return '';
  const xs = chunks.map((chunk) => chunk.x).sort((a, b) => a - b);
  let splitX = 0;
  let largestGap = 0;
  for (let i = 1; i < xs.length; i += 1) {
    const current = xs[i] ?? 0;
    const previous = xs[i - 1] ?? 0;
    const gap = current - previous;
    if (gap > largestGap) {
      largestGap = gap;
      splitX = (current + previous) / 2;
    }
  }
  const hasColumns = largestGap > pageWidth * 0.18 && splitX > pageWidth * 0.35 && splitX < pageWidth * 0.7;

  if (hasColumns) {
    const left = chunks.filter((chunk) => chunk.x < splitX);
    const right = chunks.filter((chunk) => chunk.x >= splitX);
    return [renderLines(left), renderLines(right)].filter(Boolean).join('\n');
  }
  return renderLines(chunks);
}

function renderLines(chunks: TextChunk[]): string {
  const rows = new Map<number, TextChunk[]>();
  for (const chunk of chunks) {
    const y = Math.round(chunk.y / 3) * 3;
    const row = rows.get(y) ?? [];
    row.push(chunk);
    rows.set(y, row);
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) => {
      const ordered = row.sort((a, b) => a.x - b.x);
      let line = '';
      let previousEnd: number | null = null;
      for (const chunk of ordered) {
        if (previousEnd !== null && chunk.x - previousEnd > 2) line += ' ';
        line += chunk.text;
        previousEnd = chunk.x + chunk.width;
      }
      return line.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}

async function extractDocx(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const documentXml = zip.file('word/document.xml');
  if (!documentXml) throw new Error('This DOCX file does not contain a document body.');
  const xml = await documentXml.async('string');
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  const paragraphs = [...parsed.getElementsByTagName('w:p')];
  const lines = paragraphs.map((paragraph) => {
    let line = '';
    for (const node of [...paragraph.getElementsByTagName('*')]) {
      if (node.nodeName === 'w:t') line += node.textContent ?? '';
      else if (node.nodeName === 'w:tab') line += '\t';
      else if (node.nodeName === 'w:br') line += '\n';
    }
    return line.trim();
  });
  return lines.filter(Boolean).join('\n');
}
