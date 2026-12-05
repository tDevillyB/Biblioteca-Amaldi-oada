import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';

interface PdfThumbnailItemProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  onSelect: (pageNumber: number) => void;
}

export const PdfThumbnailItem: React.FC<PdfThumbnailItemProps> = ({
  pdfDoc,
  pageNumber,
  isActive,
  onSelect,
}) => {
  const wrapperRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
        }
      },
      { rootMargin: '250px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderThumb = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const thumbWidth = 104;
        const scale = thumbWidth / base.width;
        const viewport = page.getViewport({ scale });

        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
      } catch {
        // Ignorar cancelamento ao desmontar rapidamente
      }
    };

    void renderThumb();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [visible, pdfDoc, pageNumber]);

  useEffect(() => {
    if (isActive && wrapperRef.current) {
      wrapperRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isActive]);

  return (
    <button
      ref={wrapperRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      className="group flex w-full flex-col items-center gap-1.5 py-1.5 focus-visible:outline-none"
    >
      <div
        className={`overflow-hidden rounded-xs bg-[#181C26] transition-all ${
          isActive
            ? 'ring-2 ring-[#DC2626] ring-offset-2 ring-offset-[#151822]'
            : 'ring-1 ring-white/[0.12] group-hover:ring-white/[0.3]'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={104}
          height={146}
          className="block h-[146px] w-[104px] bg-white object-contain"
        />
      </div>
      <span
        className={`font-mono-tabular text-[11px] ${
          isActive ? 'font-semibold text-[#F87171]' : 'text-[#9BA3B4]'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
};
