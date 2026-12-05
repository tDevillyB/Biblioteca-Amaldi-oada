import { Notice, Plugin, WorkspaceLeaf, normalizePath } from 'obsidian';
import { setCustomPdfWorkerSrc } from '../core/pdfExtractor';
import { DEFAULT_LIBRARY_SETTINGS, LibrarySettings } from '../core/types';
import { BibliotecaFmView, VIEW_TYPE_BIBLIOTECA_FM } from './libraryView';
import { BibliotecaFmSettingTab } from './settingsTab';
import { ObsidianVaultStorageAdapter } from './vaultStorageAdapter';

export default class BibliotecaFmPlugin extends Plugin {
  settings: LibrarySettings = { ...DEFAULT_LIBRARY_SETTINGS };
  storage!: ObsidianVaultStorageAdapter;

  async onload(): Promise<void> {
    if (this.manifest.dir) {
      const workerPath = normalizePath(
        `${this.manifest.dir}/pdf.worker.min.mjs`
      );
      if (await this.app.vault.adapter.exists(workerPath)) {
        setCustomPdfWorkerSrc(this.app.vault.adapter.getResourcePath(workerPath));
      }
    }

    this.storage = new ObsidianVaultStorageAdapter(
      this.app,
      this,
      this.manifest.dir
    );
    this.settings = await this.storage.getSettings();

    this.registerView(
      VIEW_TYPE_BIBLIOTECA_FM,
      (leaf: WorkspaceLeaf) => new BibliotecaFmView(leaf, this)
    );

    this.addRibbonIcon(
      'book-open',
      'Abrir Biblioteca Feiticeiros & Maldições',
      () => {
        void this.activateView();
      }
    );

    this.addCommand({
      id: 'abrir-biblioteca-feiticeiros-maldicoes',
      name: 'Abrir Biblioteca Feiticeiros & Maldições',
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: 'sincronizar-livros-feiticeiros-maldicoes',
      name: 'Sincronizar PDFs da Biblioteca',
      callback: async () => {
        await this.syncBooks();
        new Notice('Livros da biblioteca sincronizados.');
      },
    });

    this.addSettingTab(new BibliotecaFmSettingTab(this.app, this));
  }

  async onunload(): Promise<void> {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_BIBLIOTECA_FM);
  }

  async savePluginSettings(): Promise<void> {
    await this.storage.saveSettings(this.settings);
  }

  async syncBooks(): Promise<void> {
    await this.storage.syncVaultBooks();
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_BIBLIOTECA_FM);
    for (const leaf of leaves) {
      if (leaf.view instanceof BibliotecaFmView) {
        await leaf.view.refreshBooks();
      }
    }
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_BIBLIOTECA_FM)[0];

    if (!leaf) {
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({
        type: VIEW_TYPE_BIBLIOTECA_FM,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);
  }
}
