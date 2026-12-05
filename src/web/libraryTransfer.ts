import JSZip from 'jszip';
import type { BookIndex, BookManifest } from '../core/types';
import { webStorageAdapter } from './indexedDbStorage';

interface LibraryBundleManifest {
  version: number;
  exportedAt: string;
  books: BookManifest[];
}

/**
 * Exporta todos os livros já indexados no navegador (PDFs originais + índices JSON)
 * em um único pacote .zip para importar instantaneamente dentro do Owlbear Rodeo.
 */
export async function exportLibraryBackupZip(): Promise<{
  booksCount: number;
}> {
  const books = await webStorageAdapter.listBooks();
  const zip = new JSZip();

  const bundleMeta: LibraryBundleManifest = {
    version: 1,
    exportedAt: new Date().toISOString(),
    books,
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

  return { booksCount: books.length };
}

/**
 * Restaura um pacote de acervo (.zip) diretamente no IndexedDB da extensão
 * (usado ao abrir a extensão pela primeira vez dentro do Owlbear Rodeo).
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
