import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, TextItem } from 'pdfjs-dist/types/src/display/api';
import type {
  BookIndex,
  BookManifest,
  IndexedPage,
  IndexingProgress,
} from './types';

let workerConfigured = false;
let customWorkerSrc: string | null = null;

export function setCustomPdfWorkerSrc(url: string): void {
  customWorkerSrc = url;
  workerConfigured = false;
}

export function ensurePdfWorkerConfigured(): void {
  if (workerConfigured) return;
  if (typeof window !== 'undefined') {
    if (customWorkerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = customWorkerSrc;
      workerConfigured = true;
      return;
    }
    try {
      if (typeof import.meta !== 'undefined' && import.meta.url) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();
      }
    } catch {
      // Em ambientes CommonJS (ex.: bundle do Obsidian), o PDF.js usa o fallback integrado
    }
  }
  workerConfigured = true;
}

export async function loadPdfDocument(
  pdfBytes: ArrayBuffer
): Promise<PDFDocumentProxy> {
  ensurePdfWorkerConfigured();
  // Clonar os bytes evita erro de ArrayBuffer desanexado quando o worker assume a transferência
  const cloned = new Uint8Array(pdfBytes.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: cloned,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function destroyPdfDocument(
  pdfDoc: PDFDocumentProxy
): Promise<void> {
  await pdfDoc.cleanup();
  await pdfDoc.loadingTask.destroy();
}

interface PositionedToken {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
}

function groupTokensIntoLines(tokens: PositionedToken[]): {
  text: string;
  headings: string[];
} {
  if (tokens.length === 0) {
    return { text: '', headings: [] };
  }

  // Calcular mediana de altura para detectar possíveis cabeçalhos de seção
  const heights = tokens
    .map((t) => t.height)
    .filter((h) => h > 4)
    .sort((a, b) => a - b);
  const medianHeight =
    heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 11;

  // Ordenar de cima para baixo (y maior em coordenadas PDF significa mais alto na página)
  const sorted = [...tokens].sort((a, b) => {
    const yDiff = b.y - a.y;
    if (Math.abs(yDiff) > Math.max(3, medianHeight * 0.42)) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const lines: PositionedToken[][] = [];
  for (const token of sorted) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([token]);
      continue;
    }
    const refY = lastLine[0].y;
    const tol = Math.max(3.5, Math.min(lastLine[0].height, token.height) * 0.45);
    if (Math.abs(token.y - refY) <= tol) {
      lastLine.push(token);
    } else {
      lines.push([token]);
    }
  }

  const lineStrings: string[] = [];
  const headings: string[] = [];

  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let lineText = '';
    let prevEnd = 0;
    let maxLineHeight = 0;

    for (let i = 0; i < line.length; i++) {
      const tok = line[i];
      if (tok.height > maxLineHeight) maxLineHeight = tok.height;

      if (i > 0) {
        const gap = tok.x - prevEnd;
        const spaceThreshold = Math.max(1.5, tok.height * 0.18);
        const alreadyEndsWithSpace = lineText.endsWith(' ');
        const startsWithSpace = tok.str.startsWith(' ');
        if (gap > spaceThreshold && !alreadyEndsWithSpace && !startsWithSpace) {
          lineText += ' ';
        }
      }
      lineText += tok.str;
      prevEnd = Math.max(prevEnd, tok.x + tok.width);
    }

    const cleaned = lineText.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) {
      lineStrings.push(cleaned);
      const isNumericOnly = /^\d+$/.test(cleaned);
      if (
        !isNumericOnly &&
        maxLineHeight >= medianHeight * 1.26 &&
        cleaned.length >= 3 &&
        cleaned.length <= 80
      ) {
        headings.push(cleaned);
      }
    }
  }

  return {
    text: lineStrings.join('\n'),
    headings,
  };
}

/**
 * Reconstrói a ordem natural de leitura respeitando diagramações em 1 ou 2 colunas
 * comuns em livros de RPG, preservando blocos largos (títulos/tabelas) na posição vertical correta.
 */
function extractOrderedPageContent(
  rawItems: Array<TextItem | { type: string }>,
  pageWidth: number
): { rawText: string; detectedSection?: string } {
  const tokens: PositionedToken[] = [];

  for (const item of rawItems) {
    if (!('str' in item)) continue;
    const text = item.str;
    if (!text || text.trim().length === 0) continue;

    const transform = item.transform;
    const x = transform[4];
    const y = transform[5];
    const height = Math.abs(transform[3]) || item.height || 10;
    const width = Math.abs(item.width) || text.length * height * 0.45;

    tokens.push({
      str: text,
      x,
      y,
      width,
      height,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  if (tokens.length === 0) {
    return { rawText: '' };
  }

  const midX = pageWidth * 0.5;
  const gutterHalf = Math.max(10, pageWidth * 0.02);

  let leftCount = 0;
  let rightCount = 0;
  let spanningCount = 0;

  for (const t of tokens) {
    const endX = t.x + t.width;
    if (endX <= midX + gutterHalf * 0.5) {
      leftCount++;
    } else if (t.x >= midX - gutterHalf * 0.5) {
      rightCount++;
    } else {
      spanningCount++;
    }
  }

  const isTwoColumn =
    leftCount >= 6 &&
    rightCount >= 6 &&
    spanningCount < tokens.length * 0.25;

  if (!isTwoColumn) {
    const { text, headings } = groupTokensIntoLines(tokens);
    return {
      rawText: text,
      detectedSection: headings[0],
    };
  }

  // Separar faixas verticais quando houver elementos largos atravessando o meio da página
  const spanningTokens = tokens
    .filter((t) => {
      const endX = t.x + t.width;
      return t.x < midX - gutterHalf && endX > midX + gutterHalf && t.width > pageWidth * 0.28;
    })
    .sort((a, b) => b.y - a.y);

  // Agrupar por bandas verticais definidas por grandes cabeçalhos ou usar duas colunas simples
  const bandThresholds: number[] = [];
  for (const span of spanningTokens) {
    if (
      bandThresholds.length === 0 ||
      Math.abs(bandThresholds[bandThresholds.length - 1] - span.y) > 28
    ) {
      bandThresholds.push(span.y);
    }
  }

  // Se houver poucos spans, separar em faixas Y; caso contrário, processar coluna esquerda depois direita
  if (bandThresholds.length > 0 && bandThresholds.length <= 6) {
    const sections: string[] = [];
    const allHeadings: string[] = [];
    let upperBound = Infinity;

    const processBand = (bandTokens: PositionedToken[]) => {
      if (bandTokens.length === 0) return;
      const leftBand = bandTokens.filter((t) => t.x + t.width * 0.5 < midX);
      const rightBand = bandTokens.filter((t) => t.x + t.width * 0.5 >= midX);

      const leftRes = groupTokensIntoLines(leftBand);
      const rightRes = groupTokensIntoLines(rightBand);
      if (leftRes.text) sections.push(leftRes.text);
      if (rightRes.text) sections.push(rightRes.text);
      allHeadings.push(...leftRes.headings, ...rightRes.headings);
    };

    for (const thresholdY of bandThresholds) {
      const aboveBand = tokens.filter(
        (t) =>
          t.y <= upperBound &&
          t.y > thresholdY + 12 &&
          !spanningTokens.includes(t)
      );
      processBand(aboveBand);

      const spanGroup = tokens.filter(
        (t) => Math.abs(t.y - thresholdY) <= 12
      );
      const spanRes = groupTokensIntoLines(spanGroup);
      if (spanRes.text) sections.push(spanRes.text);
      allHeadings.push(...spanRes.headings);

      upperBound = thresholdY - 12;
    }

    const bottomBand = tokens.filter(
      (t) => t.y <= upperBound && !spanningTokens.includes(t)
    );
    processBand(bottomBand);

    return {
      rawText: sections.join('\n\n'),
      detectedSection: allHeadings[0],
    };
  }

  const leftCol = tokens.filter((t) => t.x + t.width * 0.5 < midX);
  const rightCol = tokens.filter((t) => t.x + t.width * 0.5 >= midX);

  const leftRes = groupTokensIntoLines(leftCol);
  const rightRes = groupTokensIntoLines(rightCol);

  const combined = [leftRes.text, rightRes.text].filter(Boolean).join('\n\n');
  const combinedHeadings = [...leftRes.headings, ...rightRes.headings];

  return {
    rawText: combined,
    detectedSection: combinedHeadings[0],
  };
}

async function generateFirstPageCover(
  pdfDoc: PDFDocumentProxy
): Promise<string | undefined> {
  if (typeof document === 'undefined' || pdfDoc.numPages < 1) {
    return undefined;
  }

  try {
    const page = await pdfDoc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 340;
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return undefined;
  }
}

export function deriveBookTitleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createBookId(fileName: string, fileSize: number): string {
  const slug = fileName
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'livro'}-${fileSize}`;
}

export async function indexPdfBook(params: {
  fileName: string;
  fileSize: number;
  vaultPath: string;
  pdfBytes: ArrayBuffer;
  customTitle?: string;
  onProgress?: (progress: IndexingProgress) => void;
}): Promise<{ manifest: BookManifest; index: BookIndex }> {
  const bookId = createBookId(params.fileName, params.fileSize);
  const title =
    params.customTitle?.trim() || deriveBookTitleFromFileName(params.fileName);

  params.onProgress?.({
    bookId,
    fileName: params.fileName,
    currentPage: 0,
    totalPages: 0,
    phase: 'reading_pdf',
  });

  const pdfDoc = await loadPdfDocument(params.pdfBytes);
  const totalPages = pdfDoc.numPages;

  const coverDataUrl = await generateFirstPageCover(pdfDoc);
  const pages: IndexedPage[] = [];
  let pagesWithoutText = 0;

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    params.onProgress?.({
      bookId,
      fileName: params.fileName,
      currentPage: pageNum,
      totalPages,
      phase: 'extracting_text',
    });

    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const { rawText, detectedSection } = extractOrderedPageContent(
      textContent.items as Array<TextItem | { type: string }>,
      viewport.width
    );

    const hasTextLayer = rawText.trim().length >= 10;
    if (!hasTextLayer) {
      pagesWithoutText++;
    }

    pages.push({
      pageNumber: pageNum,
      rawText,
      detectedSection,
      hasTextLayer,
    });

    // Liberar recursos internos da página após extrair texto
    page.cleanup();
  }

  await destroyPdfDocument(pdfDoc);

  const indexedAt = new Date().toISOString();
  const mostlyImageOnly =
    totalPages > 0 && pagesWithoutText >= Math.ceil(totalPages * 0.7);

  const manifest: BookManifest = {
    id: bookId,
    title,
    fileName: params.fileName,
    vaultPath: params.vaultPath,
    fileSize: params.fileSize,
    pageCount: totalPages,
    coverDataUrl,
    indexStatus: mostlyImageOnly ? 'needs_ocr' : 'indexed',
    indexedAt,
    pagesWithoutText,
    schemaVersion: 1,
  };

  const index: BookIndex = {
    bookId,
    bookTitle: title,
    schemaVersion: 1,
    indexedAt,
    pageCount: totalPages,
    pages,
  };

  return { manifest, index };
}
