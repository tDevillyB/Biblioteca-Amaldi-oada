import { App, Plugin, TFile, TFolder, normalizePath } from 'obsidian';
import { indexPdfBook } from '../core/pdfExtractor';
import {
  BookIndex,
  BookManifest,
  DEFAULT_LIBRARY_SETTINGS,
  IndexingProgress,
  LibrarySettings,
  LibraryStorageAdapter,
} from '../core/types';

interface PersistedPluginData {
  settings: LibrarySettings;
  books: Record<string, BookManifest>;
}

/**
 * Adaptador de armazenamento para o Obsidian Vault.
 * Suporta tanto livros/índices embarcados na pasta do plugin quanto PDFs
 * adicionados à pasta configurada no cofre, sem alterar os originais.
 */
export class ObsidianVaultStorageAdapter implements LibraryStorageAdapter {
  private readonly app: App;
  private readonly plugin: Plugin;
  private readonly pluginDir?: string;
  private dataCache: PersistedPluginData | null = null;

  constructor(app: App, plugin: Plugin, pluginDir?: string) {
    this.app = app;
    this.plugin = plugin;
    this.pluginDir = pluginDir;
  }

  private async ensureLoaded(): Promise<PersistedPluginData> {
    if (this.dataCache) return this.dataCache;
    const raw = (await this.plugin.loadData()) as Partial<PersistedPluginData> | null;
    this.dataCache = {
      settings: {
        ...DEFAULT_LIBRARY_SETTINGS,
        ...(raw?.settings ?? {}),
      },
      books: raw?.books ?? {},
    };
    return this.dataCache;
  }

  private async persist(): Promise<void> {
    if (!this.dataCache) return;
    await this.plugin.saveData(this.dataCache);
  }

  private async ensureDirectoryExists(folderPath: string): Promise<void> {
    const normalized = normalizePath(folderPath);
    const parts = normalized.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const exists = await this.app.vault.adapter.exists(current);
      if (!exists) {
        await this.app.vault.adapter.mkdir(current);
      }
    }
  }

  private getIndexFilePath(settings: LibrarySettings, bookId: string): string {
    const base = this.pluginDir
      ? `${this.pluginDir}/indices`
      : settings.indexSubfolder;
    return normalizePath(`${base}/${bookId}.json`);
  }

  async listBooks(): Promise<BookManifest[]> {
    const data = await this.ensureLoaded();
    return Object.values(data.books).sort((a, b) =>
      a.title.localeCompare(b.title, 'pt-BR')
    );
  }

  async saveBook(
    manifest: BookManifest,
    _pdfBytes: ArrayBuffer,
    index: BookIndex
  ): Promise<void> {
    const data = await this.ensureLoaded();
    const indexDir = this.pluginDir
      ? `${this.pluginDir}/indices`
      : data.settings.indexSubfolder;
    await this.ensureDirectoryExists(indexDir);

    const indexPath = this.getIndexFilePath(data.settings, manifest.id);
    await this.app.vault.adapter.write(
      indexPath,
      JSON.stringify(index, null, 2)
    );

    data.books[manifest.id] = manifest;
    await this.persist();
  }

  async updateBookManifest(manifest: BookManifest): Promise<void> {
    const data = await this.ensureLoaded();
    data.books[manifest.id] = manifest;
    await this.persist();
  }

  async getBookIndex(bookId: string): Promise<BookIndex | null> {
    const data = await this.ensureLoaded();
    const candidates = [
      this.getIndexFilePath(data.settings, bookId),
      normalizePath(`${data.settings.indexSubfolder}/${bookId}.json`),
    ];

    for (const indexPath of candidates) {
      if (await this.app.vault.adapter.exists(indexPath)) {
        const jsonText = await this.app.vault.adapter.read(indexPath);
        return JSON.parse(jsonText) as BookIndex;
      }
    }
    return null;
  }

  async getBookPdfBytes(bookId: string): Promise<ArrayBuffer | null> {
    const data = await this.ensureLoaded();
    const manifest = data.books[bookId];
    if (!manifest) return null;

    const normalizedVaultPath = normalizePath(manifest.vaultPath);
    const abstractFile =
      this.app.vault.getAbstractFileByPath(normalizedVaultPath);
    if (abstractFile instanceof TFile) {
      return this.app.vault.readBinary(abstractFile);
    }

    // Caminhos dentro de .obsidian/plugins/... são lidos via adapter
    const candidates = [
      normalizedVaultPath,
      ...(this.pluginDir
        ? [normalizePath(`${this.pluginDir}/books/${bookId}.pdf`)]
        : []),
    ];

    for (const candidate of candidates) {
      if (await this.app.vault.adapter.exists(candidate)) {
        return this.app.vault.adapter.readBinary(candidate);
      }
    }

    return null;
  }

  async deleteBook(bookId: string): Promise<void> {
    const data = await this.ensureLoaded();
    const indexPath = this.getIndexFilePath(data.settings, bookId);
    if (await this.app.vault.adapter.exists(indexPath)) {
      await this.app.vault.adapter.remove(indexPath);
    }
    delete data.books[bookId];
    await this.persist();
  }

  async getSettings(): Promise<LibrarySettings> {
    const data = await this.ensureLoaded();
    return { ...data.settings };
  }

  async saveSettings(settings: LibrarySettings): Promise<void> {
    const data = await this.ensureLoaded();
    data.settings = { ...settings };
    await this.persist();
  }

  async syncVaultBooks(
    onProgress?: (progress: IndexingProgress) => void
  ): Promise<BookManifest[]> {
    const data = await this.ensureLoaded();
    const folderPath = normalizePath(data.settings.booksFolder);
    const folder = this.app.vault.getAbstractFileByPath(folderPath);

    if (!(folder instanceof TFolder)) {
      return this.listBooks();
    }

    const pdfFiles: TFile[] = [];
    const collectPdfs = (dir: TFolder) => {
      for (const child of dir.children) {
        if (child instanceof TFile && child.extension.toLowerCase() === 'pdf') {
          pdfFiles.push(child);
        } else if (child instanceof TFolder) {
          collectPdfs(child);
        }
      }
    };
    collectPdfs(folder);

    for (const file of pdfFiles) {
      const existing = Object.values(data.books).find(
        (b) => b.vaultPath === file.path && b.fileSize === file.stat.size
      );
      if (existing && existing.indexStatus !== 'error') {
        continue;
      }

      const pdfBytes = await this.app.vault.readBinary(file);
      const { manifest, index } = await indexPdfBook({
        fileName: file.name,
        fileSize: file.stat.size,
        vaultPath: file.path,
        pdfBytes,
        customTitle: existing?.title,
        onProgress,
      });

      await this.saveBook(manifest, pdfBytes, index);
    }

    return this.listBooks();
  }
}
