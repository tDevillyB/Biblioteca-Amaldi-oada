import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Image as ImageIcon,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import { searchBookIndex } from '../core/searchEngine';
import type { BookIndex, BookManifest, SearchMatch } from '../core/types';
import { PdfPageTile } from './PdfPageCanvas';
import { PdfThumbnailItem } from './PdfThumbnailItem';

interface BookReaderProps {
  book: BookManifest;
  index: BookIndex;
  pdfDoc: PDFDocumentProxy | null;
  accentInsensitiveSearch: boolean;
  defaultTextMode?: boolean;
  query: string;
  initialMatchIndex?: number;
  initialPageNumber?: number;
  onRegisterStepMatch?: (stepper: (delta: number) => void) => void;
}

type LeftRailTab = 'thumbnails' | 'matches';

export const BookReader: React.FC<BookReaderProps> = ({
  book,
  index,
  pdfDoc,
  accentInsensitiveSearch,
  defaultTextMode = false,
  query,
  initialMatchIndex = 0,
  initialPageNumber = 1,
  onRegisterStepMatch,
}) => {
  const [viewKind, setViewKind] = useState<'pdf' | 'text'>(
    defaultTextMode ? 'text' : 'pdf'
  );
  const [railOpen, setRailOpen] = useState(true);
  const [railTab, setRailTab] = useState<LeftRailTab>('thumbnails');

  const [currentPage, setCurrentPage] = useState(initialPageNumber);
  const [pageInput, setPageInput] = useState(String(initialPageNumber));
  const [activeMatchIndex, setActiveMatchIndex] = useState(initialMatchIndex);
  const [zoomFactor, setZoomFactor] = useState(1);

  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(760);
  const pageElementsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const resultItemRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const activeTextMarkRef = useRef<HTMLElement | null>(null);

  // Medir largura disponível para encaixar a página perfeitamente sem corte lateral
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const available = Math.max(320, el.clientWidth - 48);
      setContainerWidth(Math.min(available, 860));
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [railOpen, railTab, viewKind]);

  // Pesquisa em tempo real dentro do livro aberto
  const matches = useMemo<SearchMatch[]>(() => {
    if (!query.trim()) return [];
    return searchBookIndex(index, query, {
      ignoreAccents: accentInsensitiveSearch,
    });
  }, [index, query, accentInsensitiveSearch]);

  // Quando uma pesquisa começa, abrir a aba de ocorrências se houver resultados
  useEffect(() => {
    if (query.trim().length > 0 && matches.length > 0) {
      setRailTab('matches');
    } else if (!query.trim()) {
      setRailTab('thumbnails');
    }
  }, [query, matches.length]);

  const scrollToPage = useCallback((pageNum: number) => {
    const safe = Math.max(1, Math.min(pageNum, book.pageCount));
    setCurrentPage(safe);
    setPageInput(String(safe));
    const el = pageElementsRef.current[safe];
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }, [book.pageCount]);

  // Sincronizar página inicial ao abrir livro ou clicar em resultado da Home
  useEffect(() => {
    setActiveMatchIndex(initialMatchIndex);
    setCurrentPage(initialPageNumber);
    setPageInput(String(initialPageNumber));
    const timer = setTimeout(() => {
      const el = pageElementsRef.current[initialPageNumber];
      el?.scrollIntoView({ block: 'start' });
    }, 60);
    return () => clearTimeout(timer);
  }, [book.id, initialMatchIndex, initialPageNumber]);

  // Quando a busca muda pelo usuário, ir para a primeira ocorrência encontrada
  const prevQueryRef = useRef(query);
  useEffect(() => {
    if (prevQueryRef.current !== query) {
      prevQueryRef.current = query;
      if (matches.length > 0) {
        setActiveMatchIndex(0);
        scrollToPage(matches[0].pageNumber);
      } else {
        setActiveMatchIndex(0);
      }
    }
  }, [query, matches, scrollToPage]);

  const stepMatch = useCallback(
    (delta: number) => {
      if (matches.length === 0) return;
      const nextIdx =
        (activeMatchIndex + delta + matches.length) % matches.length;
      setActiveMatchIndex(nextIdx);
      scrollToPage(matches[nextIdx].pageNumber);
    },
    [activeMatchIndex, matches, scrollToPage]
  );

  useEffect(() => {
    onRegisterStepMatch?.(stepMatch);
  }, [onRegisterStepMatch, stepMatch]);

  // Rolar item ativo na lista de ocorrências
  useEffect(() => {
    if (matches.length === 0) return;
    const current = matches[Math.min(activeMatchIndex, matches.length - 1)];
    if (current) {
      resultItemRefs.current[current.matchIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeMatchIndex, matches]);

  // Rolar destaque no modo texto
  useEffect(() => {
    if (viewKind === 'text' && activeTextMarkRef.current) {
      activeTextMarkRef.current.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    }
  }, [viewKind, activeMatchIndex, currentPage]);

  // Detectar qual página está centralizada durante rolagem manual
  const handleScroll = () => {
    const container = viewportContainerRef.current;
    if (!container || viewKind !== 'pdf') return;
    const containerTop = container.getBoundingClientRect().top;
    const probeY = containerTop + container.clientHeight * 0.35;

    let closestPage = currentPage;
    let closestDist = Infinity;

    for (let p = 1; p <= book.pageCount; p++) {
      const el = pageElementsRef.current[p];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const center = (rect.top + rect.bottom) * 0.5;
      const dist = Math.abs(center - probeY);
      if (dist < closestDist) {
        closestDist = dist;
        closestPage = p;
      }
    }

    if (closestPage !== currentPage) {
      setCurrentPage(closestPage);
      setPageInput(String(closestPage));
    }
  };

  // Calcular qual ocorrência na página atual está ativa (para destaque diferenciado no PDF)
  const activeOccurrenceOnPageMap = useMemo(() => {
    const map = new Map<number, number>();
    if (matches.length === 0) return map;
    const activeMatch = matches[Math.min(activeMatchIndex, matches.length - 1)];
    if (!activeMatch) return map;

    const samePageMatches = matches.filter(
      (m) => m.pageNumber === activeMatch.pageNumber
    );
    const orderOnPage = samePageMatches.findIndex(
      (m) => m.matchIndex === activeMatch.matchIndex
    );
    if (orderOnPage >= 0) {
      map.set(activeMatch.pageNumber, orderOnPage);
    }
    return map;
  }, [matches, activeMatchIndex]);

  const pageNumbers = useMemo(
    () => Array.from({ length: book.pageCount }, (_, i) => i + 1),
    [book.pageCount]
  );

  const registerPageEl = useCallback(
    (pageNum: number, el: HTMLDivElement | null) => {
      pageElementsRef.current[pageNum] = el;
    },
    []
  );

  const targetPageWidth = Math.round(containerWidth * zoomFactor);

  // Renderizar modo texto (opcional caso o usuário clique em "Texto")
  const activeTextPage =
    index.pages.find((p) => p.pageNumber === currentPage) ?? index.pages[0];
  const activePageMatches = useMemo(
    () => matches.filter((m) => m.pageNumber === currentPage),
    [matches, currentPage]
  );

  const renderTextContent = () => {
    if (!activeTextPage) return null;
    if (!activeTextPage.hasTextLayer || !activeTextPage.rawText.trim()) {
      return (
        <div className="rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-4 text-sm text-[#FDE68A]">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Página sem camada de texto selecionável</span>
          </div>
          <p className="mt-1.5 text-xs text-[#E2E8F0]/90">
            Alterne para <strong>PDF</strong> na barra acima para visualizar esta
            página digitalizada.
          </p>
        </div>
      );
    }

    const raw = activeTextPage.rawText;
    if (activePageMatches.length === 0) {
      return (
        <div className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#DCE1EC]">
          {raw}
        </div>
      );
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    for (const m of activePageMatches) {
      if (m.startOffset > cursor) {
        nodes.push(
          <React.Fragment key={`t-${cursor}`}>
            {raw.slice(cursor, m.startOffset)}
          </React.Fragment>
        );
      }
      const isCurrent = m.matchIndex === activeMatchIndex;
      nodes.push(
        <mark
          key={`m-${m.matchIndex}`}
          ref={isCurrent ? activeTextMarkRef : undefined}
          className={`rounded-xs px-1 py-0.5 ${
            isCurrent
              ? 'bg-[#DC2626]/45 text-white ring-1 ring-[#F87171]'
              : 'bg-[#D97706]/25 text-[#FDE68A]'
          }`}
        >
          {raw.slice(m.startOffset, m.endOffset)}
        </mark>
      );
      cursor = m.endOffset;
    }
    if (cursor < raw.length) {
      nodes.push(
        <React.Fragment key={`t-end`}>{raw.slice(cursor)}</React.Fragment>
      );
    }
    return (
      <div className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#DCE1EC]">
        {nodes}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#161922]">
      {/* Barra Compacta do Leitor (Controles do PDF + Contadores da Pesquisa) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#12151D] px-3 py-2">
        {/* Esquerda: Painel de miniaturas + Título + Página atual */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            title={
              railOpen
                ? 'Ocultar painel lateral de páginas'
                : 'Mostrar painel lateral de páginas'
            }
            aria-label="Alternar painel lateral de páginas"
            className="rounded p-1.5 text-[#CBD5E1] transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            {railOpen ? (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <span className="hidden max-w-[260px] truncate text-xs font-medium text-[#F1F5F9] md:inline">
            {book.title}
          </span>

          {/* Seletor direto de página */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInt(pageInput, 10);
              if (!Number.isNaN(parsed)) {
                scrollToPage(parsed);
              } else {
                setPageInput(String(currentPage));
              }
            }}
            className="flex items-center gap-1.5 text-xs text-[#9BA3B4]"
          >
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) {
                  scrollToPage(parsed);
                } else {
                  setPageInput(String(currentPage));
                }
              }}
              aria-label="Número da página"
              className="font-mono-tabular h-7 w-12 rounded border border-white/[0.12] bg-[#0C0E13] text-center text-xs text-[#F1F5F9] outline-none focus:border-[#DC2626]"
            />
            <span className="font-mono-tabular">/ {book.pageCount}</span>
          </form>
        </div>

        {/* Centro / Direita: Navegação da Pesquisa (se houver query) + Zoom + Modo PDF/Texto */}
        <div className="flex flex-wrap items-center gap-2.5">
          {query.trim() && (
            <div className="flex items-center gap-1.5 border-r border-white/[0.08] pr-2.5">
              <span
                className="font-mono-tabular text-xs text-[#E2E8F0]"
                aria-live="polite"
              >
                {matches.length > 0
                  ? `${activeMatchIndex + 1} de ${matches.length}`
                  : '0 resultados'}
              </span>
              <button
                type="button"
                onClick={() => stepMatch(-1)}
                disabled={matches.length === 0}
                title="Ocorrência anterior (Shift+Enter)"
                aria-label="Ocorrência anterior"
                className="rounded border border-white/[0.1] bg-[#181C26] p-1 text-[#E2E8F0] hover:bg-white/[0.08] disabled:opacity-40"
              >
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => stepMatch(1)}
                disabled={matches.length === 0}
                title="Próxima ocorrência (Enter)"
                aria-label="Próxima ocorrência"
                className="rounded border border-white/[0.1] bg-[#181C26] p-1 text-[#E2E8F0] hover:bg-white/[0.08] disabled:opacity-40"
              >
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {viewKind === 'pdf' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setZoomFactor((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
                }
                aria-label="Diminuir zoom"
                className="rounded p-1.5 text-[#CBD5E1] hover:bg-white/[0.08]"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoomFactor(1)}
                title="Ajustar à largura"
                className="font-mono-tabular rounded px-2 py-1 text-xs text-[#CBD5E1] hover:bg-white/[0.08]"
              >
                {Math.round(zoomFactor * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoomFactor((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))
                }
                aria-label="Aumentar zoom"
                className="rounded p-1.5 text-[#CBD5E1] hover:bg-white/[0.08]"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="flex items-center rounded border border-white/[0.08] bg-[#0C0E13] p-0.5">
            <button
              type="button"
              onClick={() => setViewKind('pdf')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                viewKind === 'pdf'
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-[#9BA3B4] hover:text-white'
              }`}
            >
              PDF
            </button>
            <button
              type="button"
              onClick={() => setViewKind('text')}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                viewKind === 'text'
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-[#9BA3B4] hover:text-white'
              }`}
            >
              Texto
            </button>
          </div>
        </div>
      </div>

      {/* Corpo do Leitor: Miniaturas / Ocorrências na esquerda + Páginas do PDF ao centro */}
      <div className="flex min-h-0 flex-1">
        {/* Faixa de ícones do leitor (Miniaturas vs Ocorrências) + Painel */}
        {railOpen && (
          <div className="flex min-h-0 shrink-0 border-r border-white/[0.08] bg-[#141720]">
            {/* 2 ícones no canto esquerdo estilo leitor de PDF */}
            <div className="flex w-10 flex-col items-center gap-2 border-r border-white/[0.06] bg-[#10131A] py-3">
              <button
                type="button"
                onClick={() => setRailTab('thumbnails')}
                title="Miniaturas das páginas"
                aria-label="Miniaturas das páginas"
                className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                  railTab === 'thumbnails'
                    ? 'bg-[#B91C1C]/25 text-[#F87171]'
                    : 'text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <ImageIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setRailTab('matches')}
                title="Lista de ocorrências da pesquisa"
                aria-label="Lista de ocorrências da pesquisa"
                className={`relative flex h-8 w-8 items-center justify-center rounded transition-colors ${
                  railTab === 'matches'
                    ? 'bg-[#B91C1C]/25 text-[#F87171]'
                    : 'text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Conteúdo do painel lateral (Miniaturas ou Ocorrências) */}
            {railTab === 'thumbnails' ? (
              <div className="w-[144px] overflow-y-auto px-3 py-3">
                {pdfDoc ? (
                  <div className="space-y-3">
                    {pageNumbers.map((pageNum) => (
                      <PdfThumbnailItem
                        key={pageNum}
                        pdfDoc={pdfDoc}
                        pageNumber={pageNum}
                        isActive={pageNum === currentPage}
                        onSelect={scrollToPage}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {pageNumbers.map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => scrollToPage(pageNum)}
                        className={`block w-full rounded px-2 py-1 text-left font-mono text-xs ${
                          pageNum === currentPage
                            ? 'bg-[#B91C1C] text-white'
                            : 'text-[#9BA3B4] hover:bg-white/[0.05]'
                        }`}
                      >
                        Página {pageNum}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex w-[270px] flex-col">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2 text-xs text-[#9BA3B4]">
                  <span>Ocorrências</span>
                  <span className="font-mono-tabular text-[#E2E8F0]">
                    {matches.length}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {!query.trim() && (
                    <p className="p-4 text-xs leading-relaxed text-[#9BA3B4]">
                      Use a barra de pesquisa no topo (ou pressione{' '}
                      <strong className="text-[#E2E8F0]">Ctrl+F</strong>) para
                      encontrar termos neste livro.
                    </p>
                  )}
                  {query.trim() && matches.length === 0 && (
                    <p className="p-4 text-xs leading-relaxed text-[#9BA3B4]">
                      Nenhuma ocorrência encontrada para &ldquo;{query}&rdquo;.
                    </p>
                  )}
                  {matches.map((match) => {
                    const isActive = match.matchIndex === activeMatchIndex;
                    return (
                      <button
                        key={`${match.pageNumber}-${match.startOffset}`}
                        ref={(el) => {
                          resultItemRefs.current[match.matchIndex] = el;
                        }}
                        type="button"
                        onClick={() => {
                          setActiveMatchIndex(match.matchIndex);
                          scrollToPage(match.pageNumber);
                        }}
                        className={`block w-full border-b border-white/[0.06] px-3.5 py-2.5 text-left transition-colors ${
                          isActive
                            ? 'bg-[#B91C1C]/20'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono-tabular font-medium text-[#F87171]">
                            Pág. {match.pageNumber}
                          </span>
                          <span className="font-mono-tabular text-[#6C7486]">
                            #{match.matchIndex + 1}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#9BA3B4]">
                          <span>{match.snippetBefore}</span>
                          <mark className="rounded-xs bg-[#DC2626]/40 px-0.5 text-white">
                            {match.exactMatch}
                          </mark>
                          <span>{match.snippetAfter}</span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Área Central de Leitura (PDF Contínuo Direto ou Texto Extraído) */}
        <div
          ref={viewportContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-auto bg-[#1B1E27] px-4 py-6 md:px-8"
        >
          {viewKind === 'pdf' ? (
            pdfDoc ? (
              <div className="flex flex-col items-center gap-5">
                {pageNumbers.map((pageNum) => (
                  <PdfPageTile
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    targetWidth={targetPageWidth}
                    query={query}
                    accentInsensitiveSearch={accentInsensitiveSearch}
                    activeOccurrenceOnPage={
                      activeOccurrenceOnPageMap.get(pageNum) ?? -1
                    }
                    isNearViewport={Math.abs(pageNum - currentPage) <= 2}
                    onRegisterElement={registerPageEl}
                  />
                ))}
              </div>
            ) : (
              <div className="mx-auto max-w-lg rounded-lg border border-white/[0.08] bg-[#12151D] p-6 text-center text-sm text-[#9BA3B4]">
                Arquivo PDF original não encontrado para visualização gráfica.
              </div>
            )
          ) : (
            <div className="mx-auto max-w-[72ch] rounded-lg border border-white/[0.08] bg-[#12151D] p-6 md:p-8">
              <div className="mb-5 flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div className="text-xs text-[#9BA3B4]">
                  <span className="font-mono-tabular font-medium text-[#E2E8F0]">
                    Página {currentPage} de {book.pageCount}
                  </span>
                  {activeTextPage?.detectedSection && (
                    <>
                      <span className="mx-2 text-[#4B5563]">·</span>
                      <span>{activeTextPage.detectedSection}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => scrollToPage(currentPage - 1)}
                    disabled={currentPage <= 1}
                    aria-label="Página anterior"
                    className="rounded border border-white/[0.1] bg-[#181C26] p-1 text-[#CBD5E1] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToPage(currentPage + 1)}
                    disabled={currentPage >= book.pageCount}
                    aria-label="Próxima página"
                    className="rounded border border-white/[0.1] bg-[#181C26] p-1 text-[#CBD5E1] disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {renderTextContent()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
