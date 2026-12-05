import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  FileText,
  FolderOpen,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookManifest, IndexingProgress } from '../core/types';

interface BookShelfProps {
  books: BookManifest[];
  booksFolder: string;
  indexingProgress: IndexingProgress | null;
  onSelectBook: (book: BookManifest) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onRenameBook: (book: BookManifest, newTitle: string) => void;
  onDeleteBook: (book: BookManifest) => void;
  onExportBookIndex: (book: BookManifest) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export const BookShelf: React.FC<BookShelfProps> = ({
  books,
  booksFolder,
  indexingProgress,
  onSelectBook,
  onUploadFiles,
  onRenameBook,
  onDeleteBook,
  onExportBookIndex,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const startRename = (book: BookManifest, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingBookId(book.id);
    setDraftTitle(book.title);
  };

  const commitRename = (book: BookManifest) => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== book.title) {
      onRenameBook(book, trimmed);
    }
    setEditingBookId(null);
  };

  return (
    <div
      className="flex-1 overflow-y-auto px-6 py-6 md:px-10 md:py-8"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="mx-auto max-w-[1240px] space-y-6">
        {/* Cabeçalho da Estante */}
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1.5">
            <h1
              className="font-display text-2xl font-semibold tracking-wide text-[#F1F5F9] md:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              Acervo Feiticeiros &amp; Maldições
            </h1>
            <p className="text-sm text-[#9BA3B4]">
              <span className="font-mono-tabular text-[#CBD5E1]">
                {books.length}{' '}
                {books.length === 1 ? 'livro indexado' : 'livros indexados'}
              </span>
              <span className="mx-2 text-[#4B5563]" aria-hidden="true">
                ·
              </span>
              <span>Armazenamento local por documento</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Adicionar livros em PDF
          </button>
        </div>

        {/* Progresso real de indexação */}
        {indexingProgress && (
          <div className="rounded-lg border border-[#B91C1C]/40 bg-[#141822] px-5 py-4">
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="truncate font-medium text-[#F1F5F9]">
                Indexando {indexingProgress.fileName}
              </span>
              <span className="font-mono-tabular shrink-0 text-xs text-[#CBD5E1]">
                {indexingProgress.totalPages > 0
                  ? `Página ${indexingProgress.currentPage} de ${indexingProgress.totalPages}`
                  : 'Lendo documento...'}
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full bg-[#DC2626] transition-transform duration-150"
                style={{
                  width:
                    indexingProgress.totalPages > 0
                      ? `${Math.round(
                          (indexingProgress.currentPage /
                            indexingProgress.totalPages) *
                            100
                        )}%`
                      : '15%',
                }}
              />
            </div>
          </div>
        )}

        {/* Estado Vazio */}
        {books.length === 0 && !indexingProgress && (
          <div
            className={`flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center transition-colors duration-150 ${
              isDragging
                ? 'border-[#DC2626] bg-[#B91C1C]/10'
                : 'border-white/[0.14] bg-[#12151D]'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/[0.08] bg-[#181C26] text-[#DC2626]">
              <FolderOpen className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 font-display text-xl font-semibold text-[#F1F5F9]">
              Nenhum livro adicionado à biblioteca
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#9BA3B4]">
              Selecione ou arraste os arquivos PDF oficiais de{' '}
              <strong className="font-medium text-[#E2E8F0]">
                Feiticeiros &amp; Maldições
              </strong>{' '}
              para esta área. Cada documento será indexado individualmente com
              preservação integral do texto e da numeração original das páginas.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#B91C1C] px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Selecionar arquivos PDF
            </button>
          </div>
        )}

        {/* Grade de Livros Individuais */}
        {books.length > 0 && (
          <div
            className={`grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${
              isDragging ? 'ring-1 ring-[#DC2626]/60 rounded-lg p-2' : ''
            }`}
          >
            {books.map((book) => {
              const isEditing = editingBookId === book.id;
              const isNeedsOcr = book.indexStatus === 'needs_ocr';

              return (
                <article
                  key={book.id}
                  onClick={() => {
                    if (!isEditing) onSelectBook(book);
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-[#12151D] transition-colors duration-150 hover:border-[#B91C1C]/60 hover:bg-[#161A24]"
                >
                  {/* Capa do Livro (Página 1 ou fallback tipográfico) */}
                  <div className="relative aspect-[3/4] w-full overflow-hidden border-b border-white/[0.08] bg-[#0E1118]">
                    {book.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={`Capa de ${book.title}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#161A24] to-[#0C0E13] p-6 text-center">
                        <FileText
                          className="h-10 w-10 text-[#B91C1C]/80"
                          aria-hidden="true"
                        />
                        <span className="mt-4 font-display text-base font-semibold leading-snug text-[#E2E8F0]">
                          {book.title}
                        </span>
                      </div>
                    )}
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#12151D] via-[#12151D]/40 to-transparent"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Metadados e Ações */}
                  <div className="flex flex-1 flex-col justify-between gap-4 p-4">
                    <div className="space-y-2">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onBlur={() => commitRename(book)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(book);
                            if (e.key === 'Escape') setEditingBookId(null);
                          }}
                          className="w-full rounded border border-[#DC2626] bg-[#0C0E13] px-2.5 py-1 text-sm font-semibold text-white outline-none"
                        />
                      ) : (
                        <h2 className="line-clamp-2 font-display text-base font-semibold leading-snug text-[#F1F5F9]">
                          {book.title}
                        </h2>
                      )}

                      {/* Metadados em texto simples sem pílulas */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9BA3B4]">
                        <span className="font-mono-tabular">
                          {book.pageCount} pág.
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatBytes(book.fileSize)}
                        </span>
                        <span aria-hidden="true">·</span>
                        {isNeedsOcr ? (
                          <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                            <AlertTriangle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Sem camada de texto (OCR futuro)
                          </span>
                        ) : (
                          <span className="text-[#CBD5E1]">
                            Disponível para pesquisa
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBook(book);
                        }}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#181C26] px-3 py-1.5 text-xs font-medium text-[#F1F5F9] transition-colors hover:bg-[#B91C1C] hover:text-white"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Consultar livro
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Renomear livro na biblioteca"
                          aria-label={`Renomear ${book.title}`}
                          onClick={(e) => startRename(book, e)}
                          className="rounded p-1.5 text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-[#F1F5F9]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          title="Baixar índice JSON do livro"
                          aria-label={`Baixar índice JSON de ${book.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onExportBookIndex(book);
                          }}
                          className="rounded p-1.5 text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-[#F1F5F9]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          title="Remover livro da biblioteca"
                          aria-label={`Remover ${book.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteBook(book);
                          }}
                          className="rounded p-1.5 text-[#9BA3B4] transition-colors hover:bg-[#B91C1C]/20 hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
