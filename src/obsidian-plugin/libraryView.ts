import { ItemView, Notice, WorkspaceLeaf } from 'obsidian';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import { destroyPdfDocument, loadPdfDocument } from '../core/pdfExtractor';
import { searchBookIndex } from '../core/searchEngine';
import type {
  BookIndex,
  BookManifest,
  SearchMatch,
} from '../core/types';
import type BibliotecaFmPlugin from './main';

export const VIEW_TYPE_BIBLIOTECA_FM = 'biblioteca-fm-view';

interface GlobalSearchResult {
  book: BookManifest;
  match: SearchMatch;
}

/**
 * View nativa do Obsidian com:
 * - Barra lateral esquerda para Início e seleção direta dos livros
 * - Barra única de pesquisa no topo
 * - Tela inicial estilo Google para pesquisa direta
 * - Leitor direto do PDF com miniaturas à esquerda e alternância opcional para texto
 */
export class BibliotecaFmView extends ItemView {
  private readonly plugin: BibliotecaFmPlugin;
  private books: BookManifest[] = [];
  private indexCache: Map<string, BookIndex> = new Map();

  private selectedBook: BookManifest | null = null;
  private selectedIndex: BookIndex | null = null;
  private activePdfDoc: PDFDocumentProxy | null = null;

  private topQuery = '';
  private homeScopeBookId = 'all';
  private globalResults: GlobalSearchResult[] = [];

  private matches: SearchMatch[] = [];
  private activeMatchIndex = 0;
  private activePageNumber = 1;
  private readerTab: 'pdf' | 'text' = 'pdf';
  private leftRailMode: 'pages' | 'matches' = 'pages';
  private zoomScale = 1.05;

  constructor(leaf: WorkspaceLeaf, plugin: BibliotecaFmPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.readerTab =
      plugin.settings.defaultReaderMode === 'text' ? 'text' : 'pdf';
  }

  getViewType(): string {
    return VIEW_TYPE_BIBLIOTECA_FM;
  }

  getDisplayText(): string {
    return 'Biblioteca Feiticeiros & Maldições';
  }

  getIcon(): string {
    return 'book-open';
  }

  async onOpen(): Promise<void> {
    await this.refreshBooks();
  }

  async onClose(): Promise<void> {
    if (this.activePdfDoc) {
      await destroyPdfDocument(this.activePdfDoc);
      this.activePdfDoc = null;
    }
    this.contentEl.empty();
  }

  async refreshBooks(): Promise<void> {
    this.books = await this.plugin.storage.listBooks();
    this.indexCache.clear();
    for (const book of this.books) {
      const idx = await this.plugin.storage.getBookIndex(book.id);
      if (idx) this.indexCache.set(book.id, idx);
    }
    this.render();
  }

  private async openBook(
    book: BookManifest,
    initialQuery = '',
    initialMatchIndex = 0,
    initialPage = 1
  ): Promise<void> {
    let index = this.indexCache.get(book.id) ?? null;
    if (!index) {
      index = await this.plugin.storage.getBookIndex(book.id);
      if (index) this.indexCache.set(book.id, index);
    }

    if (!index) {
      new Notice(`Índice não encontrado para "${book.title}".`);
      return;
    }

    if (this.activePdfDoc) {
      await destroyPdfDocument(this.activePdfDoc);
      this.activePdfDoc = null;
    }

    const pdfBytes = await this.plugin.storage.getBookPdfBytes(book.id);
    if (pdfBytes) {
      this.activePdfDoc = await loadPdfDocument(pdfBytes);
    }

    this.selectedBook = book;
    this.selectedIndex = index;
    this.topQuery = initialQuery;
    if (initialQuery.trim()) {
      this.matches = searchBookIndex(index, initialQuery, {
        ignoreAccents: this.plugin.settings.accentInsensitiveSearch,
      });
      this.activeMatchIndex = Math.min(
        initialMatchIndex,
        Math.max(0, this.matches.length - 1)
      );
      this.activePageNumber =
        this.matches[this.activeMatchIndex]?.pageNumber ?? initialPage;
      this.leftRailMode = this.matches.length > 0 ? 'matches' : 'pages';
    } else {
      this.matches = [];
      this.activeMatchIndex = 0;
      this.activePageNumber = initialPage;
      this.leftRailMode = 'pages';
    }
    this.render();
  }

  private runHomeSearch(query: string): void {
    this.topQuery = query;
    if (!query.trim()) {
      this.globalResults = [];
      this.render();
      return;
    }

    const targetBooks =
      this.homeScopeBookId === 'all'
        ? this.books
        : this.books.filter((b) => b.id === this.homeScopeBookId);

    const collected: GlobalSearchResult[] = [];
    for (const book of targetBooks) {
      const idx = this.indexCache.get(book.id);
      if (!idx) continue;
      const found = searchBookIndex(idx, query, {
        ignoreAccents: this.plugin.settings.accentInsensitiveSearch,
      });
      for (const match of found) {
        collected.push({ book, match });
      }
    }
    this.globalResults = collected;
    this.render();
  }

  private runBookSearch(query: string): void {
    this.topQuery = query;
    if (!this.selectedIndex || !query.trim()) {
      this.matches = [];
      this.activeMatchIndex = 0;
      this.leftRailMode = 'pages';
      this.render();
      return;
    }

    this.matches = searchBookIndex(this.selectedIndex, query, {
      ignoreAccents: this.plugin.settings.accentInsensitiveSearch,
    });
    this.activeMatchIndex = 0;
    if (this.matches.length > 0) {
      this.activePageNumber = this.matches[0].pageNumber;
      this.leftRailMode = 'matches';
    }
    this.render();
  }

  private stepMatch(delta: number): void {
    if (this.matches.length === 0) return;
    this.activeMatchIndex =
      (this.activeMatchIndex + delta + this.matches.length) %
      this.matches.length;
    this.activePageNumber = this.matches[this.activeMatchIndex].pageNumber;
    this.render();
  }

  private render(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass('fm-library-root');

    const shell = root.createDiv({ cls: 'fm-obsidian-shell' });

    const sidebar = shell.createDiv({ cls: 'fm-sidebar' });
    sidebar.createEl('div', {
      text: 'Navegação',
      cls: 'fm-sidebar-heading',
    });

    const homeBtn = sidebar.createEl('button', {
      text: 'Início (Pesquisa)',
      cls: !this.selectedBook ? 'fm-nav-item is-active' : 'fm-nav-item',
    });
    homeBtn.addEventListener('click', () => {
      this.selectedBook = null;
      this.selectedIndex = null;
      this.render();
    });

    sidebar.createEl('div', {
      text: `Livros disponíveis (${this.books.length})`,
      cls: 'fm-sidebar-heading',
    });

    const booksList = sidebar.createDiv({ cls: 'fm-sidebar-books' });
    if (this.books.length === 0) {
      booksList.createEl('p', {
        text: 'Nenhum livro carregado.',
        cls: 'fm-muted',
      });
    } else {
      for (const book of this.books) {
        const isCurrent = this.selectedBook?.id === book.id;
        const bookBtn = booksList.createEl('button', {
          text: book.title,
          cls: isCurrent ? 'fm-nav-item is-active' : 'fm-nav-item',
        });
        bookBtn.addEventListener('click', () => void this.openBook(book));
      }
    }

    const main = shell.createDiv({ cls: 'fm-main-area' });
    this.renderTopSearchBar(main);

    if (!this.selectedBook || !this.selectedIndex) {
      this.renderHome(main);
    } else {
      this.renderReader(main);
    }
  }

  private renderTopSearchBar(main: HTMLElement): void {
    const topbar = main.createDiv({ cls: 'fm-topbar' });
    const searchForm = topbar.createEl('form', { cls: 'fm-top-search-form' });

    const input = searchForm.createEl('input', {
      type: 'search',
      placeholder: this.selectedBook
        ? `Pesquisar em ${this.selectedBook.title}...`
        : 'Pesquisar palavra-chave nos livros...',
      value: this.topQuery,
      cls: 'fm-search-input',
    });

    searchForm.createEl('button', {
      type: 'submit',
      text: 'Pesquisar',
      cls: 'fm-btn-primary',
    });

    searchForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (this.selectedBook) {
        if (input.value !== this.topQuery) {
          this.runBookSearch(input.value);
        } else {
          this.stepMatch(1);
        }
      } else {
        this.runHomeSearch(input.value);
      }
    });

    if (this.selectedBook && this.matches.length > 0) {
      topbar.createEl('span', {
        text: `${this.activeMatchIndex + 1} de ${this.matches.length}`,
        cls: 'fm-search-counter',
      });
      const prevBtn = topbar.createEl('button', {
        text: 'Anterior',
        cls: 'fm-btn-secondary',
      });
      prevBtn.addEventListener('click', () => this.stepMatch(-1));

      const nextBtn = topbar.createEl('button', {
        text: 'Próxima',
        cls: 'fm-btn-secondary',
      });
      nextBtn.addEventListener('click', () => this.stepMatch(1));
    }
  }

  private renderHome(main: HTMLElement): void {
    const home = main.createDiv({ cls: 'fm-home-container' });

    const hero = home.createDiv({ cls: 'fm-home-hero' });
    hero.createEl('h1', {
      text: 'Biblioteca Feiticeiros & Maldições',
      cls: 'fm-home-title',
    });
    hero.createEl('p', {
      text: 'Pesquise regras, condições ou expressões diretamente nos livros ou selecione um livro na barra à esquerda.',
      cls: 'fm-muted',
    });

    const centerForm = hero.createEl('form', { cls: 'fm-home-search-form' });
    const select = centerForm.createEl('select', { cls: 'fm-home-select' });
    select.createEl('option', { value: 'all', text: 'Todos os livros' });
    for (const book of this.books) {
      select.createEl('option', { value: book.id, text: book.title });
    }
    select.value = this.homeScopeBookId;
    select.addEventListener('change', () => {
      this.homeScopeBookId = select.value;
      if (this.topQuery.trim()) this.runHomeSearch(this.topQuery);
    });

    const centerInput = centerForm.createEl('input', {
      type: 'search',
      placeholder: 'Digite uma palavra-chave ou expressão...',
      value: this.topQuery,
      cls: 'fm-home-input',
    });

    centerForm.createEl('button', {
      type: 'submit',
      text: 'Pesquisar',
      cls: 'fm-btn-primary',
    });

    centerForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      this.runHomeSearch(centerInput.value);
    });

    if (this.topQuery.trim()) {
      const resultsBox = home.createDiv({ cls: 'fm-home-results' });
      resultsBox.createEl('div', {
        text: `${this.globalResults.length} ocorrências encontradas para "${this.topQuery}"`,
        cls: 'fm-result-meta',
      });

      for (const item of this.globalResults.slice(0, 120)) {
        const row = resultsBox.createDiv({ cls: 'fm-home-result-row' });
        row.createEl('div', {
          text: `${item.book.title} · Pág. ${item.match.pageNumber}${
            item.match.sectionTitle ? ` · ${item.match.sectionTitle}` : ''
          }`,
          cls: 'fm-result-meta',
        });
        const snip = row.createDiv({ cls: 'fm-result-snippet' });
        snip.createSpan({ text: item.match.snippetBefore });
        snip.createEl('mark', { text: item.match.exactMatch });
        snip.createSpan({ text: item.match.snippetAfter });

        row.addEventListener(
          'click',
          () =>
            void this.openBook(
              item.book,
              this.topQuery,
              item.match.matchIndex,
              item.match.pageNumber
            )
        );
      }
    }
  }

  private renderReader(main: HTMLElement): void {
    const book = this.selectedBook!;
    const index = this.selectedIndex!;

    // Barra compacta de página, zoom e alternância PDF / Texto
    const controls = main.createDiv({ cls: 'fm-reader-controls' });
    controls.createEl('span', {
      text: `${book.title} · Página ${this.activePageNumber} de ${book.pageCount}`,
      cls: 'fm-result-meta',
    });

    const rightControls = controls.createDiv({ cls: 'fm-reader-btn-group' });
    const prevPageBtn = rightControls.createEl('button', {
      text: 'Pág. anterior',
      cls: 'fm-btn-secondary',
    });
    prevPageBtn.disabled = this.activePageNumber <= 1;
    prevPageBtn.addEventListener('click', () => {
      this.activePageNumber = Math.max(1, this.activePageNumber - 1);
      this.render();
    });

    const nextPageBtn = rightControls.createEl('button', {
      text: 'Próxima pág.',
      cls: 'fm-btn-secondary',
    });
    nextPageBtn.disabled = this.activePageNumber >= book.pageCount;
    nextPageBtn.addEventListener('click', () => {
      this.activePageNumber = Math.min(book.pageCount, this.activePageNumber + 1);
      this.render();
    });

    const modeBtn = rightControls.createEl('button', {
      text: this.readerTab === 'pdf' ? 'Ver texto' : 'Ver PDF',
      cls: 'fm-btn-secondary',
    });
    modeBtn.addEventListener('click', () => {
      this.readerTab = this.readerTab === 'pdf' ? 'text' : 'pdf';
      this.render();
    });

    const workspace = main.createDiv({ cls: 'fm-reader-workspace' });

    // Painel esquerdo do leitor: Miniaturas de páginas ou Ocorrências
    const leftPane = workspace.createDiv({ cls: 'fm-results-pane' });
    const railTabs = leftPane.createDiv({ cls: 'fm-rail-tabs' });
    const pagesTabBtn = railTabs.createEl('button', {
      text: 'Páginas',
      cls: this.leftRailMode === 'pages' ? 'fm-btn-primary' : 'fm-btn-secondary',
    });
    pagesTabBtn.addEventListener('click', () => {
      this.leftRailMode = 'pages';
      this.render();
    });

    const matchesTabBtn = railTabs.createEl('button', {
      text: `Ocorrências (${this.matches.length})`,
      cls:
        this.leftRailMode === 'matches' ? 'fm-btn-primary' : 'fm-btn-secondary',
    });
    matchesTabBtn.addEventListener('click', () => {
      this.leftRailMode = 'matches';
      this.render();
    });

    if (this.leftRailMode === 'pages') {
      const pageList = leftPane.createDiv({ cls: 'fm-page-thumbs' });
      for (let p = 1; p <= book.pageCount; p++) {
        const pBtn = pageList.createEl('button', {
          text: `Página ${p}`,
          cls:
            p === this.activePageNumber
              ? 'fm-nav-item is-active'
              : 'fm-nav-item',
        });
        pBtn.addEventListener('click', () => {
          this.activePageNumber = p;
          this.render();
        });
      }
    } else if (this.matches.length === 0) {
      leftPane.createEl('p', {
        text: this.topQuery.trim()
          ? 'Nenhuma ocorrência encontrada neste livro.'
          : 'Pesquise acima para listar ocorrências.',
        cls: 'fm-muted',
      });
    } else {
      for (const match of this.matches) {
        const item = leftPane.createDiv({
          cls:
            match.matchIndex === this.activeMatchIndex
              ? 'fm-result-item is-active'
              : 'fm-result-item',
        });
        item.createEl('div', {
          text: `Pág. ${match.pageNumber}${
            match.sectionTitle ? ` · ${match.sectionTitle}` : ''
          }`,
          cls: 'fm-result-meta',
        });
        const snippet = item.createDiv({ cls: 'fm-result-snippet' });
        snippet.createSpan({ text: match.snippetBefore });
        snippet.createEl('mark', { text: match.exactMatch });
        snippet.createSpan({ text: match.snippetAfter });

        item.addEventListener('click', () => {
          this.activeMatchIndex = match.matchIndex;
          this.activePageNumber = match.pageNumber;
          this.render();
        });
      }
    }

    // Painel central: PDF direto ou texto
    const contentPane = workspace.createDiv({ cls: 'fm-content-pane' });
    if (this.readerTab === 'pdf' && this.activePdfDoc) {
      const canvas = contentPane.createEl('canvas', { cls: 'fm-pdf-canvas' });
      void this.renderPdfCanvasPage(canvas, this.activePageNumber);
    } else {
      const pageObj =
        index.pages.find((p) => p.pageNumber === this.activePageNumber) ??
        index.pages[0];
      if (pageObj) {
        const textBox = contentPane.createDiv({ cls: 'fm-page-text' });
        this.renderHighlightedPageText(
          textBox,
          pageObj.rawText,
          pageObj.pageNumber
        );
      }
    }
  }

  private renderHighlightedPageText(
    container: HTMLElement,
    rawText: string,
    pageNumber: number
  ): void {
    const pageMatches = this.matches.filter((m) => m.pageNumber === pageNumber);
    if (pageMatches.length === 0) {
      container.setText(rawText || 'Esta página não possui camada de texto.');
      return;
    }

    let cursor = 0;
    for (const m of pageMatches) {
      if (m.startOffset > cursor) {
        container.appendText(rawText.slice(cursor, m.startOffset));
      }
      const mark = container.createEl('mark', {
        text: rawText.slice(m.startOffset, m.endOffset),
        cls:
          m.matchIndex === this.activeMatchIndex
            ? 'fm-mark-active'
            : 'fm-mark-secondary',
      });
      if (m.matchIndex === this.activeMatchIndex) {
        setTimeout(() => mark.scrollIntoView({ block: 'center' }), 0);
      }
      cursor = m.endOffset;
    }

    if (cursor < rawText.length) {
      container.appendText(rawText.slice(cursor));
    }
  }

  private async renderPdfCanvasPage(
    canvas: HTMLCanvasElement,
    pageNumber: number
  ): Promise<void> {
    if (!this.activePdfDoc) return;
    const page = await this.activePdfDoc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const containerWidth = Math.max(
      360,
      (canvas.parentElement?.clientWidth ?? 780) - 40
    );
    const fitScale = Math.min(1.4, (containerWidth / baseViewport.width) * this.zoomScale);
    const viewport = page.getViewport({ scale: fitScale });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  }
}
