import { useCallback, useEffect, useRef, useState } from 'react';
import OBR from '@owlbear-rodeo/sdk';
import {
  BookOpen,
  Command,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  Menu,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import { BookReader } from './components/BookReader';
import { BookShelf } from './components/BookShelf';
import { CommandPalette } from './components/CommandPalette';
import { HomeSearchView } from './components/HomeSearchView';
import { OwlbearSetupModal } from './components/OwlbearSetupModal';
import { SettingsModal } from './components/SettingsModal';
import {
  destroyPdfDocument,
  indexPdfBook,
  loadPdfDocument,
} from './core/pdfExtractor';
import {
  BookIndex,
  BookManifest,
  DEFAULT_LIBRARY_SETTINGS,
  IndexingProgress,
  LibrarySettings,
} from './core/types';
import { webStorageAdapter } from './web/indexedDbStorage';
import {
  ensureBookPdfBytes,
  exportLibraryBackupZip,
  importLibraryBackupZip,
  syncBundledLibraryCatalog,
} from './web/libraryTransfer';

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

type ActiveScreen = 'home' | 'shelf' | 'reader';

export default function App() {
  const [books, setBooks] = useState<BookManifest[]>([]);
  const [indicesByBookId, setIndicesByBookId] = useState<
    Record<string, BookIndex>
  >({});
  const [settings, setSettings] = useState<LibrarySettings>(
    DEFAULT_LIBRARY_SETTINGS
  );
  const [isInsideObr, setIsInsideObr] = useState(false);

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  const [homeQuery, setHomeQuery] = useState('');
  const [homeScopeBookId, setHomeScopeBookId] = useState('all');
  const [topSearchDraft, setTopSearchDraft] = useState('');

  const [selectedBook, setSelectedBook] = useState<BookManifest | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<BookIndex | null>(null);
  const [activePdfDoc, setActivePdfDoc] = useState<PDFDocumentProxy | null>(
    null
  );
  const [readerQuery, setReaderQuery] = useState('');
  const [readerInitialMatchIndex, setReaderInitialMatchIndex] = useState(0);
  const [readerInitialPage, setReaderInitialPage] = useState(1);

  const [indexingProgress, setIndexingProgress] =
    useState<IndexingProgress | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showObrModal, setShowObrModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const hiddenUploadRef = useRef<HTMLInputElement | null>(null);
  const topSearchInputRef = useRef<HTMLInputElement | null>(null);
  const stepReaderMatchRef = useRef<((delta: number) => void) | null>(null);

  const notify = useCallback(
    (message: string, tone: 'info' | 'error' = 'info') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Detectar execução dentro do Owlbear Rodeo (OBR)
  useEffect(() => {
    if (!OBR.isAvailable) return;
    OBR.onReady(() => {
      setIsInsideObr(true);
    });
  }, []);

  const reloadLibraryFromDb = useCallback(async () => {
    const [loadedSettings, loadedBooks] = await Promise.all([
      webStorageAdapter.getSettings(),
      webStorageAdapter.listBooks(),
    ]);
    setSettings(loadedSettings);
    setBooks(loadedBooks);

    const loadedIndices: Record<string, BookIndex> = {};
    await Promise.all(
      loadedBooks.map(async (b) => {
        const idx = await webStorageAdapter.getBookIndex(b.id);
        if (idx) loadedIndices[b.id] = idx;
      })
    );
    setIndicesByBookId(loadedIndices);
  }, []);

  // Carregar acervo pré-embarcado (se houver) e todos os livros do IndexedDB
  useEffect(() => {
    const boot = async () => {
      await syncBundledLibraryCatalog();
      await reloadLibraryFromDb();
    };
    void boot().catch(() => {
      notify('Não foi possível carregar o armazenamento local.', 'error');
    });
  }, [reloadLibraryFromDb, notify]);

  // Atalhos globais Ctrl+P (Atalhos) e Ctrl+F (Pesquisa única no topo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        topSearchInputRef.current?.focus();
        topSearchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const closeActivePdf = useCallback(async () => {
    if (activePdfDoc) {
      await destroyPdfDocument(activePdfDoc);
      setActivePdfDoc(null);
    }
  }, [activePdfDoc]);

  const openBook = async (
    book: BookManifest,
    initialQuery = '',
    initialMatchIndex = 0,
    initialPage = 1
  ) => {
    try {
      let bookIndex: BookIndex | null = indicesByBookId[book.id] ?? null;
      if (!bookIndex) {
        bookIndex = await webStorageAdapter.getBookIndex(book.id);
      }

      if (!bookIndex) {
        notify(`Índice não encontrado para "${book.title}".`, 'error');
        return;
      }

      if (book.bundledPdfUrl) {
        const cached = await webStorageAdapter.getBookPdfBytes(book.id);
        if (!cached || cached.byteLength === 0) {
          notify(`Carregando PDF "${book.title}"...`);
        }
      }

      const pdfBytes = await ensureBookPdfBytes(book);

      await closeActivePdf();
      let pdfDoc: PDFDocumentProxy | null = null;
      if (pdfBytes && pdfBytes.byteLength > 0) {
        pdfDoc = await loadPdfDocument(pdfBytes);
      }

      setSelectedBook(book);
      setSelectedIndex(bookIndex);
      setActivePdfDoc(pdfDoc);
      setReaderQuery(initialQuery);
      setTopSearchDraft(initialQuery);
      setReaderInitialMatchIndex(initialMatchIndex);
      setReaderInitialPage(initialPage);
      setActiveScreen('reader');
    } catch {
      notify(`Erro ao abrir "${book.title}".`, 'error');
    }
  };

  const goHome = async () => {
    await closeActivePdf();
    setSelectedBook(null);
    setSelectedIndex(null);
    setActiveScreen('home');
  };

  const goShelf = async () => {
    await closeActivePdf();
    setSelectedBook(null);
    setSelectedIndex(null);
    setActiveScreen('shelf');
  };

  const handleTopSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeScreen === 'reader' && selectedBook) {
      if (topSearchDraft !== readerQuery) {
        setReaderQuery(topSearchDraft);
      } else {
        stepReaderMatchRef.current?.(1);
      }
      return;
    }
    setHomeQuery(topSearchDraft.trim());
    setActiveScreen('home');
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) =>
      f.name.toLowerCase().endsWith('.pdf')
    );

    if (files.length === 0) {
      notify('Selecione arquivos no formato PDF.', 'error');
      return;
    }

    for (const file of files) {
      try {
        const buffer = await file.arrayBuffer();
        const folderBase = settings.booksFolder.replace(/\/+$/, '');
        const vaultPath = `${folderBase}/${file.name}`;

        const { manifest, index } = await indexPdfBook({
          fileName: file.name,
          fileSize: file.size,
          vaultPath,
          pdfBytes: buffer,
          onProgress: (progress) => setIndexingProgress(progress),
        });

        await webStorageAdapter.saveBook(manifest, buffer, index);
        const refreshed = await webStorageAdapter.listBooks();
        setBooks(refreshed);
        setIndicesByBookId((prev) => ({ ...prev, [manifest.id]: index }));
        notify(`"${manifest.title}" indexado (${manifest.pageCount} páginas).`);
      } catch {
        notify(`Falha ao processar "${file.name}".`, 'error');
      } finally {
        setIndexingProgress(null);
      }
    }
  };

  const handleRenameBook = async (book: BookManifest, newTitle: string) => {
    const updatedManifest: BookManifest = { ...book, title: newTitle };
    await webStorageAdapter.updateBookManifest(updatedManifest);
    setBooks((prev) =>
      prev
        .map((b) => (b.id === book.id ? updatedManifest : b))
        .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
    );
    if (selectedBook?.id === book.id) {
      setSelectedBook(updatedManifest);
    }
    notify(`Livro renomeado para "${newTitle}".`);
  };

  const handleDeleteBook = async (book: BookManifest) => {
    await webStorageAdapter.deleteBook(book.id);
    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    setIndicesByBookId((prev) => {
      const next = { ...prev };
      delete next[book.id];
      return next;
    });
    if (selectedBook?.id === book.id) {
      await goHome();
    }
    notify(`"${book.title}" removido da biblioteca.`);
  };

  const handleExportBookIndex = async (book: BookManifest) => {
    const index =
      indicesByBookId[book.id] ?? (await webStorageAdapter.getBookIndex(book.id));
    if (!index) {
      notify('Índice JSON não encontrado.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(index, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${book.id}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify(`Índice JSON de "${book.title}" exportado.`);
  };

  const handleSaveSettings = async (next: LibrarySettings) => {
    await webStorageAdapter.saveSettings(next);
    setSettings(next);
    notify('Preferências salvas.');
  };

  const handleExportBackup = async () => {
    try {
      const { booksCount, oversizedBooks } = await exportLibraryBackupZip();
      if (oversizedBooks.length > 0) {
        notify(
          `Acervo exportado (${booksCount} livros). Atenção: ${oversizedBooks.join(', ')} passa(m) de 95 MB e precisa(m) de compressão antes de subir no GitHub.`,
          'error'
        );
      } else {
        notify(
          `Acervo exportado com ${booksCount} ${
            booksCount === 1 ? 'livro' : 'livros'
          }.`
        );
      }
    } catch {
      notify('Erro ao gerar o pacote do acervo.', 'error');
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const count = await importLibraryBackupZip(file);
      await reloadLibraryFromDb();
      notify(
        `${count} ${count === 1 ? 'livro restaurado' : 'livros restaurados'} com sucesso.`
      );
    } catch {
      notify('Arquivo de acervo inválido ou corrompido.', 'error');
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0C0E13] text-[#ECEFF4]">
      <input
        ref={hiddenUploadRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Faixa de Ações Rápidas */}
      <aside
        className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-white/[0.08] bg-[#090B0F] py-3"
        aria-label="Barra de ações rápidas"
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => void goHome()}
            title="Tela inicial de pesquisa"
            aria-label="Tela inicial de pesquisa"
            className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
              activeScreen === 'home'
                ? 'bg-[#B91C1C]/25 text-[#F87171]'
                : 'text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => void goShelf()}
            title="Gerenciar livros em PDF"
            aria-label="Gerenciar livros em PDF"
            className={`flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
              activeScreen === 'shelf'
                ? 'bg-[#B91C1C]/25 text-[#F87171]'
                : 'text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => hiddenUploadRef.current?.click()}
            title="Adicionar PDFs à Biblioteca"
            aria-label="Adicionar PDFs à Biblioteca"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title="Atalhos rápidos (Ctrl+P)"
            aria-label="Atalhos rápidos"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Command className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setShowObrModal(true)}
            title="Adicionar no Owlbear Rodeo (OBR)"
            aria-label="Adicionar no Owlbear Rodeo"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="Preferências"
            aria-label="Preferências"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Painel Lateral Esquerdo: Seleção Direta dos Livros Disponíveis */}
      {sidebarOpen && (
        <aside
          className="flex w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#10131A]"
          aria-label="Seleção de livros da biblioteca"
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
            <span className="font-display text-xs font-semibold tracking-wider text-[#E2E8F0]">
              Feiticeiros &amp; Maldições
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Recolher barra lateral"
              className="rounded p-1 text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 py-3">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => void goHome()}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                  activeScreen === 'home'
                    ? 'bg-[#B91C1C]/25 text-white'
                    : 'text-[#CBD5E1] hover:bg-white/[0.05]'
                }`}
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-[#F87171]" aria-hidden="true" />
                <span>Início (Pesquisa)</span>
              </button>

              <button
                type="button"
                onClick={() => void goShelf()}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                  activeScreen === 'shelf'
                    ? 'bg-[#B91C1C]/25 text-white'
                    : 'text-[#CBD5E1] hover:bg-white/[0.05]'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#9BA3B4]" aria-hidden="true" />
                <span>Gerenciar arquivos PDF</span>
              </button>
            </div>

            <div className="mt-5 px-3 pb-2 text-[11px] font-medium text-[#6C7486]">
              Livros disponíveis ({books.length})
            </div>

            {books.length === 0 ? (
              <p className="px-3 text-xs leading-relaxed text-[#6C7486]">
                Nenhum livro adicionado ainda.
              </p>
            ) : (
              <div className="space-y-1">
                {books.map((book) => {
                  const isActive =
                    activeScreen === 'reader' && selectedBook?.id === book.id;
                  return (
                    <button
                      key={book.id}
                      type="button"
                      title={book.title}
                      onClick={() => void openBook(book)}
                      className={`flex w-full items-start justify-between gap-2 rounded-md px-3 py-2 text-left text-xs transition-colors ${
                        isActive
                          ? 'bg-[#B91C1C] font-medium text-white'
                          : 'text-[#CBD5E1] hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="line-clamp-2 leading-snug">
                        {book.title}
                      </span>
                      <span
                        className={`font-mono-tabular mt-0.5 shrink-0 text-[11px] ${
                          isActive ? 'text-white/80' : 'text-[#6C7486]'
                        }`}
                      >
                        {book.pageCount}p
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-white/[0.08] p-3">
            <button
              type="button"
              onClick={() => setShowObrModal(true)}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-white/[0.1] bg-[#161A24] px-3 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#DC2626] hover:bg-[#B91C1C]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Adicionar no Owlbear (OBR)
            </button>
          </div>
        </aside>
      )}

      {/* Área Principal + Barra Única de Pesquisa no Topo */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#10131A] px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Mostrar barra lateral de livros"
                className="rounded p-1.5 text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void goHome()}
              className="hidden whitespace-nowrap text-xs font-medium text-[#CBD5E1] transition-colors hover:text-white sm:inline-block"
            >
              Biblioteca
            </button>
            {activeScreen === 'reader' && selectedBook && (
              <>
                <span className="hidden text-[#4B5563] sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="max-w-[180px] truncate text-xs font-medium text-[#F87171]">
                  {selectedBook.title}
                </span>
              </>
            )}
          </div>

          {/* Barra única de pesquisa direta sempre visível no topo */}
          <form
            onSubmit={handleTopSearchSubmit}
            className="flex max-w-md flex-1 items-center gap-1.5"
          >
            <div className="relative flex flex-1 items-center">
              <Search
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#9BA3B4]"
                aria-hidden="true"
              />
              <input
                ref={topSearchInputRef}
                type="text"
                value={topSearchDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setTopSearchDraft(val);
                  if (activeScreen === 'reader') {
                    setReaderQuery(val);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && activeScreen === 'reader' && e.shiftKey) {
                    e.preventDefault();
                    stepReaderMatchRef.current?.(-1);
                  } else if (e.key === 'Escape' && topSearchDraft) {
                    e.preventDefault();
                    setTopSearchDraft('');
                    if (activeScreen === 'reader') setReaderQuery('');
                  }
                }}
                placeholder={
                  activeScreen === 'reader' && selectedBook
                    ? `Pesquisar em ${selectedBook.title} (Ctrl+F)...`
                    : 'Pesquisar palavra-chave nos livros (Ctrl+F)...'
                }
                aria-label="Pesquisa rápida no topo"
                className="h-8 w-full rounded-md border border-white/[0.1] bg-[#0C0E13] pr-7 pl-8 text-xs text-[#F1F5F9] placeholder-[#6C7486] outline-none focus:border-[#DC2626]"
              />
              {topSearchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setTopSearchDraft('');
                    if (activeScreen === 'reader') setReaderQuery('');
                    if (activeScreen === 'home') setHomeQuery('');
                  }}
                  aria-label="Limpar pesquisa"
                  className="absolute right-1.5 rounded p-0.5 text-[#9BA3B4] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-8 shrink-0 whitespace-nowrap rounded-md bg-[#B91C1C] px-3 text-xs font-medium text-white transition-colors hover:bg-[#DC2626]"
            >
              Pesquisar
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowObrModal(true)}
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-white/[0.1] bg-[#161A24] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#DC2626] hover:text-white md:inline-flex"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Owlbear (OBR)
          </button>
        </header>

        {/* Progresso global de indexação */}
        {indexingProgress && activeScreen !== 'shelf' && (
          <div className="border-b border-[#B91C1C]/40 bg-[#141822] px-5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="truncate text-[#F1F5F9]">
                Indexando {indexingProgress.fileName}
              </span>
              <span className="font-mono-tabular shrink-0 text-[#CBD5E1]">
                {indexingProgress.totalPages > 0
                  ? `Página ${indexingProgress.currentPage} de ${indexingProgress.totalPages}`
                  : 'Lendo documento...'}
              </span>
            </div>
          </div>
        )}

        {/* Conteúdo da Tela Ativa */}
        <main className="flex min-h-0 flex-1 flex-col">
          {activeScreen === 'reader' && selectedBook && selectedIndex ? (
            <BookReader
              book={selectedBook}
              index={selectedIndex}
              pdfDoc={activePdfDoc}
              accentInsensitiveSearch={settings.accentInsensitiveSearch}
              defaultTextMode={settings.defaultReaderMode === 'text'}
              query={readerQuery}
              initialMatchIndex={readerInitialMatchIndex}
              initialPageNumber={readerInitialPage}
              onRegisterStepMatch={(fn) => {
                stepReaderMatchRef.current = fn;
              }}
            />
          ) : activeScreen === 'shelf' ? (
            <BookShelf
              books={books}
              booksFolder={settings.booksFolder}
              indexingProgress={indexingProgress}
              onSelectBook={(b) => void openBook(b)}
              onUploadFiles={(files) => void handleUploadFiles(files)}
              onRenameBook={(b, title) => void handleRenameBook(b, title)}
              onDeleteBook={(b) => void handleDeleteBook(b)}
              onExportBookIndex={(b) => void handleExportBookIndex(b)}
            />
          ) : (
            <HomeSearchView
              books={books}
              indicesByBookId={indicesByBookId}
              query={homeQuery}
              scopeBookId={homeScopeBookId}
              accentInsensitiveSearch={settings.accentInsensitiveSearch}
              onQueryChange={(nextQ) => {
                setHomeQuery(nextQ);
                setTopSearchDraft(nextQ);
              }}
              onScopeChange={setHomeScopeBookId}
              onOpenMatchInBook={(book, q, matchIndex, pageNum) =>
                void openBook(book, q, matchIndex, pageNum)
              }
              onSelectBook={(b) => void openBook(b)}
              onUploadClick={() => hiddenUploadRef.current?.click()}
              onImportBackup={handleImportBackup}
            />
          )}
        </main>
      </div>

      {/* Modais */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={(next) => void handleSaveSettings(next)}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showObrModal && (
        <OwlbearSetupModal
          books={books}
          isInsideObr={isInsideObr}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onClose={() => setShowObrModal(false)}
        />
      )}

      {showCommandPalette && (
        <CommandPalette
          books={books}
          onSelectBook={(b) => void openBook(b)}
          onGoToHome={() => void goHome()}
          onTriggerUpload={() => hiddenUploadRef.current?.click()}
          onOpenSettings={() => setShowSettings(true)}
          onOpenObrSetup={() => setShowObrModal(true)}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {/* Notificação */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 bottom-5 z-50 rounded-md border px-4 py-2.5 text-sm shadow-lg ${
            toast.tone === 'error'
              ? 'border-[#DC2626]/50 bg-[#1D1215] text-[#FCA5A5]'
              : 'border-white/[0.12] bg-[#161A24] text-[#F1F5F9]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
