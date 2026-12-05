import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import type BibliotecaFmPlugin from './main';

export class BibliotecaFmSettingTab extends PluginSettingTab {
  private readonly plugin: BibliotecaFmPlugin;

  constructor(app: App, plugin: BibliotecaFmPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', {
      text: 'Biblioteca Feiticeiros & Maldições',
    });

    new Setting(containerEl)
      .setName('Pasta dos livros no cofre')
      .setDesc(
        'Caminho relativo no cofre onde os arquivos PDF do sistema estão armazenados. Os PDFs originais nunca serão alterados.'
      )
      .addText((text) =>
        text
          .setPlaceholder('Feiticeiros & Maldicoes/Livros')
          .setValue(this.plugin.settings.booksFolder)
          .onChange(async (value) => {
            this.plugin.settings.booksFolder =
              value.trim() || 'Feiticeiros & Maldicoes/Livros';
            await this.plugin.savePluginSettings();
          })
      );

    new Setting(containerEl)
      .setName('Pasta dos índices JSON')
      .setDesc(
        'Local no cofre onde os índices pesquisáveis individuais de cada livro são salvos.'
      )
      .addText((text) =>
        text
          .setPlaceholder(
            '.obsidian/plugins/biblioteca-feiticeiros-maldicoes/indices'
          )
          .setValue(this.plugin.settings.indexSubfolder)
          .onChange(async (value) => {
            this.plugin.settings.indexSubfolder =
              value.trim() ||
              '.obsidian/plugins/biblioteca-feiticeiros-maldicoes/indices';
            await this.plugin.savePluginSettings();
          })
      );

    new Setting(containerEl)
      .setName('Ignorar acentos e maiúsculas na pesquisa')
      .setDesc(
        'Permite que termos como "condicoes" encontrem "Condições" mantendo a grafia original no leitor.'
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.accentInsensitiveSearch)
          .onChange(async (value) => {
            this.plugin.settings.accentInsensitiveSearch = value;
            await this.plugin.savePluginSettings();
          })
      );

    new Setting(containerEl)
      .setName('Modo de leitura padrão')
      .setDesc(
        'Define se o leitor abre exibindo texto extraído, página original do PDF ou ambos lado a lado.'
      )
      .addDropdown((dropdown) =>
        dropdown
          .addOption('split', 'Lado a lado (Texto + PDF)')
          .addOption('text', 'Texto extraído')
          .addOption('pdf', 'Página original (PDF)')
          .setValue(this.plugin.settings.defaultReaderMode)
          .onChange(async (value) => {
            if (value === 'text' || value === 'pdf' || value === 'split') {
              this.plugin.settings.defaultReaderMode = value;
              await this.plugin.savePluginSettings();
            }
          })
      );

    new Setting(containerEl)
      .setName('Sincronizar livros agora')
      .setDesc(
        'Verifica a pasta configurada no cofre e indexa novos arquivos PDF encontrados.'
      )
      .addButton((button) =>
        button
          .setButtonText('Atualizar biblioteca')
          .setCta()
          .onClick(async () => {
            new Notice('Verificando livros na pasta configurada...');
            await this.plugin.syncBooks();
            new Notice('Biblioteca sincronizada.');
          })
      );
  }
}
