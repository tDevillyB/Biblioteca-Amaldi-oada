import {
  BookIndex,
  BookManifest,
  DEFAULT_LIBRARY_SETTINGS,
  LibrarySettings,
  LibraryStorageAdapter,
} from '../core/types';

const DB_NAME = 'fm-biblioteca-obsidian-preview';
const DB_VERSION = 1;

const STORE_BOOKS = 'books';
const STORE_PDFS = 'pdfs';
const STORE_INDICES = 'indices';
const STORE_SETTINGS = 'settings';
const SETTINGS_KEY = 'library-settings';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS);
      }
      if (!db.objectStoreNames.contains(STORE_INDICES)) {
        db.createObjectStore(STORE_INDICES);
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      })
  );
}

/**
 * Adaptador IndexedDB para o preview interativo no navegador.
 * Suporta PDFs grandes reais e mantém PDFs, manifestos e índices JSON isolados por livro.
 */
export class IndexedDbStorageAdapter implements LibraryStorageAdapter {
  async listBooks(): Promise<BookManifest[]> {
    const all = await runTx<BookManifest[]>(STORE_BOOKS, 'readonly', (s) =>
      s.getAll()
    );
    return (all ?? []).sort((a, b) =>
      a.title.localeCompare(b.title, 'pt-BR')
    );
  }

  async saveBook(
    manifest: BookManifest,
    pdfBytes: ArrayBuffer,
    index: BookIndex
  ): Promise<void> {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_BOOKS, STORE_PDFS, STORE_INDICES],
        'readwrite'
      );
      tx.objectStore(STORE_BOOKS).put(manifest);
      tx.objectStore(STORE_PDFS).put(pdfBytes.slice(0), manifest.id);
      tx.objectStore(STORE_INDICES).put(index, manifest.id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }

  async updateBookManifest(manifest: BookManifest): Promise<void> {
    await runTx(STORE_BOOKS, 'readwrite', (s) => s.put(manifest));
  }

  async getBookIndex(bookId: string): Promise<BookIndex | null> {
    const result = await runTx<BookIndex | undefined>(
      STORE_INDICES,
      'readonly',
      (s) => s.get(bookId)
    );
    return result ?? null;
  }

  async getBookPdfBytes(bookId: string): Promise<ArrayBuffer | null> {
    const result = await runTx<ArrayBuffer | undefined>(
      STORE_PDFS,
      'readonly',
      (s) => s.get(bookId)
    );
    return result ?? null;
  }

  async deleteBook(bookId: string): Promise<void> {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_BOOKS, STORE_PDFS, STORE_INDICES],
        'readwrite'
      );
      tx.objectStore(STORE_BOOKS).delete(bookId);
      tx.objectStore(STORE_PDFS).delete(bookId);
      tx.objectStore(STORE_INDICES).delete(bookId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  }

  async getSettings(): Promise<LibrarySettings> {
    const saved = await runTx<Partial<LibrarySettings> | undefined>(
      STORE_SETTINGS,
      'readonly',
      (s) => s.get(SETTINGS_KEY)
    );
    return {
      ...DEFAULT_LIBRARY_SETTINGS,
      ...(saved ?? {}),
    };
  }

  async saveSettings(settings: LibrarySettings): Promise<void> {
    await runTx(STORE_SETTINGS, 'readwrite', (s) =>
      s.put(settings, SETTINGS_KEY)
    );
  }
}

export const webStorageAdapter = new IndexedDbStorageAdapter();
