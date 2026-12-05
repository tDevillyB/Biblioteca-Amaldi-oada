export type BookIndexStatus =
  | 'pending'
  | 'indexing'
  | 'indexed'
  | 'needs_ocr'
  | 'error';

export type ReaderViewMode = 'text' | 'pdf' | 'split';

export interface BookManifest {
  id: string;
  title: string;
  fileName: string;
  vaultPath: string;
  fileSize: number;
  pageCount: number;
  coverDataUrl?: string;
  indexStatus: BookIndexStatus;
  indexedAt?: string;
  pagesWithoutText: number;
  schemaVersion: number;
  errorMessage?: string;
  bundledPdfUrl?: string;
  bundledIndexUrl?: string;
}

export interface IndexedPage {
  pageNumber: number;
  rawText: string;
  detectedSection?: string;
  hasTextLayer: boolean;
}

export interface BookIndex {
  bookId: string;
  bookTitle: string;
  schemaVersion: number;
  indexedAt: string;
  pageCount: number;
  pages: IndexedPage[];
}

export interface SearchMatch {
  matchIndex: number;
  bookId: string;
  pageNumber: number;
  sectionTitle?: string;
  startOffset: number;
  endOffset: number;
  exactMatch: string;
  snippetBefore: string;
  snippetAfter: string;
}

export interface LibrarySettings {
  booksFolder: string;
  indexSubfolder: string;
  defaultReaderMode: ReaderViewMode;
  accentInsensitiveSearch: boolean;
}

export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  booksFolder: 'Feiticeiros & Maldicoes/Livros',
  indexSubfolder: '.obsidian/plugins/biblioteca-feiticeiros-maldicoes/indices',
  defaultReaderMode: 'pdf',
  accentInsensitiveSearch: true,
};

export interface IndexingProgress {
  bookId: string;
  fileName: string;
  currentPage: number;
  totalPages: number;
  phase: 'reading_pdf' | 'extracting_text' | 'saving_index';
}

/**
 * Interface preparada para futura integração de OCR em PDFs digitalizados
 * sem camada de texto nativa.
 */
export interface OcrProvider {
  readonly name: string;
  isAvailable(): Promise<boolean>;
  extractTextFromImage(imageBytes: Uint8Array, language?: string): Promise<string>;
}

/**
 * Contrato agnóstico de plataforma para persistência de livros, PDFs e índices.
 * Implementado separadamente no navegador (IndexedDB) e no Obsidian (Vault API).
 */
export interface LibraryStorageAdapter {
  listBooks(): Promise<BookManifest[]>;
  saveBook(
    manifest: BookManifest,
    pdfBytes: ArrayBuffer,
    index: BookIndex
  ): Promise<void>;
  updateBookManifest(manifest: BookManifest): Promise<void>;
  getBookIndex(bookId: string): Promise<BookIndex | null>;
  getBookPdfBytes(bookId: string): Promise<ArrayBuffer | null>;
  deleteBook(bookId: string): Promise<void>;
  getSettings(): Promise<LibrarySettings>;
  saveSettings(settings: LibrarySettings): Promise<void>;
}
