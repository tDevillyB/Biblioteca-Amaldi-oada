import JSZip from 'jszip';
import type { BookIndex, BookManifest } from '../core/types';
import { webStorageAdapter } from './indexedDbStorage';

interface LibraryBundleManifest {
  version: number;
  exportedAt: string;
  books: BookManifest[];
}

const GITHUB_FILE_WARNING_BYTES = 95 * 1024 * 1024;

/**
 * Exporta todos os livros já indexados no navegador (PDFs originais + índices JSON)
 * em um único pacote .zip pronto para colocar em public/library-bundle/ ou importar no OBR.
 */
export async function exportLibraryBackupZip(): Promise<{
  booksCount: number;
  oversizedBooks: string[];
}> {
  const books = await webStorageAdapter.listBooks();
  const zip = new JSZip();
  const oversizedBooks: string[] = [];

  const cleanBooks: BookManifest[] = books.map(
    ({ bundledPdfUrl: _p, bundledIndexUrl: _i, ...rest }) => rest
  );

  const bundleMeta: LibraryBundleManifest = {
    version: 1,
    exportedAt: new Date().toISOString(),
    books: cleanBooks,
  };
  zip.file('catalog.json', JSON.stringify(bundleMeta, null, 2));

  for (const book of books) {
    const [index, pdfBytes] = await Promise.all([
      webStorageAdapter.getBookIndex(book.id),
      webStorageAdapter.getBookPdfBytes(book.id),
    ]);

    if (index) {
      zip.file(`indices/${book.id}.json`, JSON.stringify(index));
    }
    if (pdfBytes) {
      if (pdfBytes.byteLength >= GITHUB_FILE_WARNING_BYTES) {
        oversizedBooks.push(book.title);
      }
      zip.file(`books/${book.id}.pdf`, pdfBytes);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'acervo-feiticeiros-maldicoes.zip';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  return { booksCount: books.length, oversizedBooks };
}

/**
 * Restaura um pacote de acervo (.zip) diretamente no IndexedDB da extensão.
 */
export async function importLibraryBackupZip(file: File): Promise<number> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const catalogFile = zip.file('catalog.json');
  if (!catalogFile) {
    throw new Error('Arquivo de acervo inválido (catalog.json ausente).');
  }

  const catalogText = await catalogFile.async('string');
  const catalog = JSON.parse(catalogText) as LibraryBundleManifest;
  let importedCount = 0;

  for (const book of catalog.books) {
    const indexEntry = zip.file(`indices/${book.id}.json`);
    const pdfEntry = zip.file(`books/${book.id}.pdf`);
    if (!indexEntry || !pdfEntry) continue;

    const [indexText, pdfBytes] = await Promise.all([
      indexEntry.async('string'),
      pdfEntry.async('arraybuffer'),
    ]);
    const index = JSON.parse(indexText) as BookIndex;

    await webStorageAdapter.saveBook(book, pdfBytes, index);
    importedCount++;
  }

  return importedCount;
}

/**
 * Carrega automaticamente livros pré-publicados em ./library-bundle/catalog.json.
 * Baixa apenas os índices JSON na abertura (pesquisa imediata para toda a mesa),
 * deixando os PDFs pesados para download sob demanda ao abrir cada livro.
 */
export async function syncBundledLibraryCatalog(): Promise<number> {
  try {
    const catalogRes = await fetch('./library-bundle/catalog.json', {
      cache: 'no-cache',
    });
    if (!catalogRes.ok) return 0;

    const catalog = (await catalogRes.json()) as Partial<LibraryBundleManifest>;
    if (!Array.isArray(catalog.books) || catalog.books.length === 0) {
      return 0;
    }

    const existingBooks = await webStorageAdapter.listBooks();
    const existingIds = new Set(existingBooks.map((b) => b.id));
    let addedCount = 0;

    for (const book of catalog.books) {
      if (existingIds.has(book.id)) continue;

      const indexUrl = `./library-bundle/indices/${book.id}.json`;
      const pdfUrl = `./library-bundle/books/${book.id}.pdf`;

      const idxRes = await fetch(indexUrl);
      if (!idxRes.ok) continue;
      const index = (await idxRes.json()) as BookIndex;

      const manifestWithSource: BookManifest = {
        ...book,
        bundledIndexUrl: indexUrl,
        bundledPdfUrl: pdfUrl,
      };

      // Salva o manifesto e o índice imediatamente; o PDF é baixado e cacheado ao abrir o livro
      await webStorageAdapter.saveBook(
        manifestWithSource,
        new ArrayBuffer(0),
        index
      );
      addedCount++;
    }

    return addedCount;
  } catch {
    return 0;
  }
}

/**
 * Obtém os bytes do PDF no IndexedDB local ou baixa sob demanda de bundledPdfUrl
 * e salva no cache local para futuras aberturas instantâneas.
 */
export async function ensureBookPdfBytes(
  book: BookManifest
): Promise<ArrayBuffer | null> {
  const localBytes = await webStorageAdapter.getBookPdfBytes(book.id);
  if (localBytes && localBytes.byteLength > 0) {
    return localBytes;
  }

  if (!book.bundledPdfUrl) {
    return null;
  }

  const res = await fetch(book.bundledPdfUrl);
  if (!res.ok) {
    return null;
  }

  const downloadedBytes = await res.arrayBuffer();
  const existingIndex = await webStorageAdapter.getBookIndex(book.id);
  if (existingIndex && downloadedBytes.byteLength > 0) {
    await webStorageAdapter.saveBook(book, downloadedBytes, existingIndex);
  }
  return downloadedBytes;
}
