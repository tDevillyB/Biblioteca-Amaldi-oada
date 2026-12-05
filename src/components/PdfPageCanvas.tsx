import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type {
  PDFDocumentProxy,
  RenderTask,
  TextItem,
} from 'pdfjs-dist/types/src/display/api';
import { normalizeSearchQuery } from '../core/searchEngine';

interface HighlightBox {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  occurrenceOrderOnPage: number;
}

interface PdfPageTileProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  query: string;
  accentInsensitiveSearch: boolean;
  /** Índice da ocorrência ativa dentro desta página (0-based), ou -1 se nenhuma */
  activeOccurrenceOnPage: number;
  isNearViewport: boolean;
  onRegisterElement: (pageNumber: number, el: HTMLDivElement | null) => void;
}

function normalizeForMatch(text: string, ignoreAccents: boolean): string {
  const base = ignoreAccents
    ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    : text;
  return base.toLowerCase();
}

function computePageHighlightBoxes(
  items: Array<TextItem | { type: string }>,
  viewport: pdfjsLib.PageViewport,
  rawQuery: string,
  ignoreAccents: boolean
): HighlightBox[] {
  const normQuery = normalizeSearchQuery(rawQuery, ignoreAccents);
  if (!normQuery) return [];

  // Mapear itens textuais e construir string normalizada contínua com rastreio por item
  interface CharRef {
    itemIdx: number;
    charIdxInItem: number;
  }

  const textItems = items.filter(
    (it): it is TextItem => 'str' in it && it.str.length > 0
  );
  if (textItems.length === 0) return [];

  const normChars: string[] = [];
  const charRefs: CharRef[] = [];

  for (let itemIdx = 0; itemIdx < textItems.length; itemIdx++) {
    const str = textItems[itemIdx].str;
    for (let i = 0; i < str.length; ) {
      const cp = str.codePointAt(i);
      if (cp === undefined) break;
      const len = cp > 0xffff ? 2 : 1;
      const ch = str.slice(i, i + len);

      if (/\s/.test(ch)) {
        if (normChars.length > 0 && normChars[normChars.length - 1] !== ' ') {
          normChars.push(' ');
          charRefs.push({ itemIdx, charIdxInItem: i });
        }
      } else {
        const clean = normalizeForMatch(ch, ignoreAccents);
        for (let k = 0; k < clean.length; k++) {
          normChars.push(clean[k]);
          charRefs.push({ itemIdx, charIdxInItem: i });
        }
      }
      i += len;
    }

    // Inserir separador de espaço entre itens separados no fluxo
    if (normChars.length > 0 && normChars[normChars.length - 1] !== ' ') {
      normChars.push(' ');
      charRefs.push({
        itemIdx,
        charIdxInItem: Math.max(0, textItems[itemIdx].str.length - 1),
      });
    }
  }

  const normText = normChars.join('');
  const boxes: HighlightBox[] = [];
  let searchPos = 0;
  let occurrenceOrder = 0;

  while (searchPos <= normText.length - normQuery.length) {
    const found = normText.indexOf(normQuery, searchPos);
    if (found === -1) break;

    const matchStart = found;
    const matchEnd = found + normQuery.length - 1;

    // Agrupar os caracteres encontrados por itemIdx para desenhar caixas alinhadas
    const byItem = new Map<number, { minChar: number; maxChar: number }>();
    for (let pos = matchStart; pos <= matchEnd; pos++) {
      const ref = charRefs[pos];
      if (!ref) continue;
      const prev = byItem.get(ref.itemIdx);
      if (!prev) {
        byItem.set(ref.itemIdx, {
          minChar: ref.charIdxInItem,
          maxChar: ref.charIdxInItem,
        });
      } else {
        prev.minChar = Math.min(prev.minChar, ref.charIdxInItem);
        prev.maxChar = Math.max(prev.maxChar, ref.charIdxInItem);
      }
    }

    for (const [itemIdx, range] of byItem.entries()) {
      const item = textItems[itemIdx];
      const strLen = Math.max(1, item.str.length);
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight =
        Math.hypot(tx[2], tx[3]) || Math.abs(item.height * viewport.scale) || 12;
      const totalWidth = Math.abs(item.width * viewport.scale);

      const startRatio = range.minChar / strLen;
      const endRatio = Math.min(1, (range.maxChar + 1) / strLen);

      const left = tx[4] + startRatio * totalWidth;
      const width = Math.max(6, (endRatio - startRatio) * totalWidth);
      const top = tx[5] - fontHeight * 0.88;
      const height = fontHeight * 1.12;

      boxes.push({
        id: `${occurrenceOrder}-${itemIdx}-${range.minChar}`,
        left,
        top,
        width,
        height,
        occurrenceOrderOnPage: occurrenceOrder,
      });
    }

    occurrenceOrder++;
    searchPos = found + Math.max(1, normQuery.length);
  }

  return boxes;
}

export const PdfPageTile: React.FC<PdfPageTileProps> = ({
  pdfDoc,
  pageNumber,
  targetWidth,
  query,
  accentInsensitiveSearch,
  activeOccurrenceOnPage,
  isNearViewport,
  onRegisterElement,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const activeBoxRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const textLayerTaskRef = useRef<pdfjsLib.TextLayer | null>(null);

  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
    aspectRatio: number;
  }>({
    width: targetWidth,
    height: Math.round(targetWidth * 1.414),
    aspectRatio: 1.414,
  });
  const [highlightBoxes, setHighlightBoxes] = useState<HighlightBox[]>([]);

  // Calcular dimensões proporcionais da página mesmo antes de renderizar
  useEffect(() => {
    let cancelled = false;
    void pdfDoc.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const ratio = base.height / base.width;
      setDimensions({
        width: Math.round(targetWidth),
        height: Math.round(targetWidth * ratio),
        aspectRatio: ratio,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, targetWidth]);

  // Renderizar canvas + TextLayer + destaques de pesquisa quando próximo do viewport
  useEffect(() => {
    let cancelled = false;

    if (!isNearViewport) {
      setHighlightBoxes([]);
      return;
    }

    const render = async () => {
      const canvas = canvasRef.current;
      const textDiv = textLayerRef.current;
      if (!canvas) return;

      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        if (textLayerTaskRef.current) {
          textLayerTaskRef.current.cancel();
          textLayerTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = targetWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const cssViewport = page.getViewport({ scale });
        const outputViewport = page.getViewport({ scale: scale * dpr });

        canvas.width = Math.floor(outputViewport.width);
        canvas.height = Math.floor(outputViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const task = page.render({
          canvasContext: ctx,
          viewport: outputViewport,
          canvas,
        });
        renderTaskRef.current = task;
        await task.promise;
        renderTaskRef.current = null;
        if (cancelled) return;

        const textContent = await page.getTextContent();
        if (cancelled) return;

        if (textDiv) {
          textDiv.innerHTML = '';
          textDiv.style.setProperty('--scale-factor', String(scale));
          const textLayer = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textDiv,
            viewport: cssViewport,
          });
          textLayerTaskRef.current = textLayer;
          await textLayer.render();
          textLayerTaskRef.current = null;
        }

        if (!cancelled) {
          const boxes = computePageHighlightBoxes(
            textContent.items as Array<TextItem | { type: string }>,
            cssViewport,
            query,
            accentInsensitiveSearch
          );
          setHighlightBoxes(boxes);
        }
      } catch (err: unknown) {
        const isCancelled =
          err instanceof Error && err.name === 'RenderingCancelledException';
        if (!isCancelled && !cancelled) {
          setHighlightBoxes([]);
        }
      }
    };

    void render();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      if (textLayerTaskRef.current) {
        textLayerTaskRef.current.cancel();
        textLayerTaskRef.current = null;
      }
    };
  }, [
    pdfDoc,
    pageNumber,
    targetWidth,
    query,
    accentInsensitiveSearch,
    isNearViewport,
  ]);

  // Rolar suavemente até a caixa ativa quando mudar
  useEffect(() => {
    if (activeOccurrenceOnPage >= 0 && activeBoxRef.current) {
      activeBoxRef.current.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeOccurrenceOnPage, highlightBoxes]);

  let firstActiveAssigned = false;

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        onRegisterElement(pageNumber, el);
      }}
      data-page-number={pageNumber}
      style={{
        width: `${dimensions.width}px`,
        height: `${dimensions.height}px`,
      }}
      className="relative mx-auto shrink-0 overflow-hidden bg-[#141720] shadow-2xl ring-1 ring-white/[0.1]"
    >
      {isNearViewport ? (
        <>
          <canvas ref={canvasRef} className="block bg-white" />
          {/* Camada de destaque de ocorrências pesquisadas */}
          <div className="pointer-events-none absolute inset-0">
            {highlightBoxes.map((box) => {
              const isCurrent =
                box.occurrenceOrderOnPage === activeOccurrenceOnPage;
              const attachRef = isCurrent && !firstActiveAssigned;
              if (attachRef) firstActiveAssigned = true;

              return (
                <div
                  key={box.id}
                  ref={attachRef ? activeBoxRef : undefined}
                  style={{
                    left: `${box.left}px`,
                    top: `${box.top}px`,
                    width: `${box.width}px`,
                    height: `${box.height}px`,
                  }}
                  className={
                    isCurrent
                      ? 'absolute rounded-xs bg-[#DC2626]/45 ring-2 ring-[#F87171]'
                      : 'absolute rounded-xs bg-[#F59E0B]/30'
                  }
                />
              );
            })}
          </div>
          {/* Camada selecionável de texto transparente */}
          <div ref={textLayerRef} className="fm-text-layer" />
        </>
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs text-[#6C7486]">
          Página {pageNumber}
        </div>
      )}
    </div>
  );
};
