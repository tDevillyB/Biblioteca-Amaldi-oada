import React, { useMemo, useRef } from 'react';
import { BookOpen, FolderInput, Search, Upload, X } from 'lucide-react';
import { searchBookIndex } from '../core/searchEngine';
import type { BookIndex, BookManifest, SearchMatch } from '../core/types';

export interface HomeGlobalMatch {
  book: BookManifest;
  match: SearchMatch;
}

interface HomeSearchViewProps {
  books: BookManifest[];
  indicesByBookId: Record<string, BookIndex>;
  query: string;
  scopeBookId: string;
  accentInsensitiveSearch: boolean;
  onQueryChange: (nextQuery: string) => void;
  onScopeChange: (nextBookId: string) => void;
  onOpenMatchInBook: (
    book: BookManifest,
    query: string,
    matchIndex: number,
    pageNumber: number
  ) => void;
  onSelectBook: (book: BookManifest) => void;
  onUploadClick: () => void;
  onImportBackup: (file: File) => Promise<void>;
}

export const HomeSearchView: React.FC<HomeSearchViewProps> = ({
  books,
  indicesByBookId,
  query,
  scopeBookId,
  accentInsensitiveSearch,
  onQueryChange,
  onScopeChange,
  onOpenMatchInBook,
  onSelectBook,
  onUploadClick,
  onImportBackup,
}) => {
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const totalPages = useMemo(
    () => books.reduce((sum, b) => sum + b.pageCount, 0),
    [books]
  );

  const results = useMemo<HomeGlobalMatch[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const targetBooks =
      scopeBookId === 'all'
        ? books
        : books.filter((b) => b.id === scopeBookId);

    const collected: HomeGlobalMatch[] = [];
    for (const book of targetBooks) {
      const idx = indicesByBookId[book.id];
      if (!idx) continue;
      const found = searchBookIndex(idx, trimmed, {
        ignoreAccents: accentInsensitiveSearch,
      });
      for (const match of found) {
        collected.push({ book, match });
      }
    }
    return collected;
  }, [books, indicesByBookId, query, scopeBookId, accentInsensitiveSearch]);

  const hasQuery = query.trim().length > 0;

  return (
    <div className="flex-1 overflow-y-auto px-6 py-10 md:px-10">
      <input
        ref={backupInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void onImportBackup(file);
            e.target.value = '';
          }
        }}
      />

      <div
        className={`mx-auto flex w-full max-w-3xl flex-col transition-all duration-150 ${
          hasQuery ? 'pt-2' : 'pt-8 md:pt-16'
        }`}
      >
        <div className="text-center">
          <h1
            className="font-display text-3xl font-semibold tracking-wide text-[#F1F5F9] md:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Biblioteca Feiticeiros &amp; Maldições
          </h1>
          <p className="mt-2.5 text-sm text-[#9BA3B4]">
            <span className="font-mono-tabular text-[#E2E8F0]">
              {books.length}
            </span>{' '}
            {books.length === 1 ? 'livro indexado' : 'livros indexados'}
            <span className="mx-2 text-[#4B5563]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-tabular text-[#E2E8F0]">
              {totalPages}
            </span>{' '}
            páginas disponíveis para consulta
          </p>
        </div>

        <form
          onSubmit={(e) => e.preventDefault()}
          className="mt-7 flex flex-col gap-2.5 rounded-xl border border-white/[0.12] bg-[#12151D] p-2.5 shadow-xl sm:flex-row sm:items-center"
        >
          <select
            aria-label="Filtrar por livro"
            value={scopeBookId}
            onChange={(e) => onScopeChange(e.target.value)}
            className="h-10 shrink-0 rounded-lg border border-white/[0.08] bg-[#181C26] px-3 text-xs font-medium text-[#E2E8F0] outline-none focus:border-[#DC2626] sm:max-w-[210px]"
          >
            <option value="all">Todos os livros</option>
            {books.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>

          <div className="relative flex flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#9BA3B4]"
              aria-hidden="true"
            />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Pesquisar regra, condição, técnica ou palavra-chave..."
              aria-label="Pesquisar na biblioteca"
              className="h-10 w-full rounded-lg bg-[#0C0E13] pr-9 pl-9 text-sm text-[#F1F5F9] placeholder-[#6C7486] outline-none focus:ring-1 focus:ring-[#DC2626]"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Limpar pesquisa"
                className="absolute right-2 rounded p-1 text-[#9BA3B4] hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>

        {books.length === 0 && (
          <div className="mt-10 flex flex-col items-center rounded-lg border border-dashed border-white/[0.14] bg-[#12151D] px-6 py-10 text-center">
            <p className="max-w-md text-sm leading-relaxed text-[#9BA3B4]">
              Nenhum livro carregado nesta origem ainda. Selecione seus PDFs ou
              importe um pacote de acervo exportado anteriormente.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onUploadClick}
                className="inline-flex items-center gap-2 rounded-md bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#DC2626]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Adicionar livros em PDF
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-md border border-white/[0.12] bg-[#181C26] px-4 py-2 text-sm font-medium text-[#E2E8F0] transition-colors hover:border-[#DC2626]"
              >
                <FolderInput className="h-4 w-4" aria-hidden="true" />
                Importar Acervo (.zip)
              </button>
            </div>
          </div>
        )}

        {hasQuery && books.length > 0 && (
          <div className="mt-8 space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2 text-xs text-[#9BA3B4]">
              <span>
                Resultados para{' '}
                <strong className="text-[#F1F5F9]">&ldquo;{query}&rdquo;</strong>
              </span>
              <span className="font-mono-tabular text-[#E2E8F0]">
                {results.length}{' '}
                {results.length === 1 ? 'ocorrência' : 'ocorrências'}
              </span>
            </div>

            {results.length === 0 ? (
              <div className="rounded-lg border border-white/[0.08] bg-[#12151D] p-6 text-center text-sm text-[#9BA3B4]">
                Nenhuma ocorrência encontrada nos livros selecionados.
              </div>
            ) : (
              <div className="space-y-2.5">
                {results.slice(0, 150).map((item) => (
                  <button
                    key={`${item.book.id}-${item.match.pageNumber}-${item.match.startOffset}`}
                    type="button"
                    onClick={() =>
                      onOpenMatchInBook(
                        item.book,
                        query,
                        item.match.matchIndex,
                        item.match.pageNumber
                      )
                    }
                    className="block w-full rounded-lg border border-white/[0.08] bg-[#12151D] px-4 py-3.5 text-left transition-colors hover:border-[#B91C1C]/70 hover:bg-[#161A24]"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="font-medium text-[#F87171]">
                        {item.book.title}
                      </span>
                      <span className="text-[#4B5563]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#CBD5E1]">
                        Página {item.match.pageNumber}
                      </span>
                      {item.match.sectionTitle && (
                        <>
                          <span className="text-[#4B5563]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#9BA3B4]">
                            {item.match.sectionTitle}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                      <span>{item.match.snippetBefore}</span>
                      <mark className="rounded-xs bg-[#DC2626]/40 px-1 text-white">
                        {item.match.exactMatch}
                      </mark>
                      <span>{item.match.snippetAfter}</span>
                    </p>
                  </button>
                ))}

                {results.length > 150 && (
                  <p className="pt-2 text-center text-xs text-[#9BA3B4]">
                    Exibindo as primeiras 150 ocorrências. Selecione um livro na
                    barra esquerda para navegar por todas as ocorrências.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {!hasQuery && books.length > 0 && (
          <div className="mt-10 space-y-3">
            <div className="text-xs font-medium text-[#9BA3B4]">
              Acesso rápido aos livros disponíveis
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {books.map((book) => (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => onSelectBook(book)}
                  className="flex items-center gap-3.5 rounded-lg border border-white/[0.08] bg-[#12151D] p-3 text-left transition-colors hover:border-[#B91C1C]/60 hover:bg-[#161A24]"
                >
                  {book.coverDataUrl ? (
                    <img
                      src={book.coverDataUrl}
                      alt={`Capa de ${book.title}`}
                      referrerPolicy="no-referrer"
                      className="h-14 w-11 shrink-0 rounded border border-white/[0.08] object-cover object-top"
                    />
                  ) : (
                    <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded border border-white/[0.08] bg-[#181C26] text-[#B91C1C]">
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-semibold text-[#F1F5F9]">
                      {book.title}
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-xs text-[#9BA3B4]">
                      {book.pageCount} páginas
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
