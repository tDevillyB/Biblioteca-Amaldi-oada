import React, { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Search, Settings, Upload, X } from 'lucide-react';
import type { BookManifest } from '../core/types';

interface CommandPaletteProps {
  books: BookManifest[];
  onSelectBook: (book: BookManifest) => void;
  onGoToHome: () => void;
  onTriggerUpload: () => void;
  onOpenSettings: () => void;
  onOpenObrSetup: () => void;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  books,
  onSelectBook,
  onGoToHome,
  onTriggerUpload,
  onOpenSettings,
  onOpenObrSetup,
  onClose,
}) => {
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const q = filter.trim().toLowerCase();

  const commands = [
    {
      id: 'home',
      label: 'Ir para tela inicial de pesquisa',
      icon: BookOpen,
      action: () => {
        onGoToHome();
        onClose();
      },
    },
    {
      id: 'upload',
      label: 'Adicionar arquivos PDF ao acervo',
      icon: Upload,
      action: () => {
        onClose();
        onTriggerUpload();
      },
    },
    {
      id: 'obr',
      label: 'Instalar no Owlbear Rodeo (OBR) e transferir acervo',
      icon: ExternalLink,
      action: () => {
        onClose();
        onOpenObrSetup();
      },
    },
    {
      id: 'settings',
      label: 'Abrir preferências da biblioteca',
      icon: Settings,
      action: () => {
        onClose();
        onOpenSettings();
      },
    },
  ].filter((c) => !q || c.label.toLowerCase().includes(q));

  const matchingBooks = books.filter(
    (b) => !q || b.title.toLowerCase().includes(q)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Atalhos rápidos"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-white/[0.14] bg-[#12151D] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-[#9BA3B4]" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Digite um comando ou nome de livro..."
            className="flex-1 bg-transparent text-sm text-[#F1F5F9] placeholder-[#6C7486] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar atalhos"
            className="rounded p-1 text-[#9BA3B4] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {commands.map((cmd) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.id}
                type="button"
                onClick={cmd.action}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-[#E2E8F0] transition-colors hover:bg-[#B91C1C]/20"
              >
                <Icon className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                <span>{cmd.label}</span>
              </button>
            );
          })}

          {matchingBooks.length > 0 && (
            <>
              <div className="mt-2 px-3 py-1.5 text-xs font-medium text-[#6C7486]">
                Livros disponíveis
              </div>
              {matchingBooks.map((book) => (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => {
                    onSelectBook(book);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-[#E2E8F0] transition-colors hover:bg-[#B91C1C]/20"
                >
                  <span className="truncate">{book.title}</span>
                  <span className="font-mono-tabular shrink-0 text-xs text-[#9BA3B4]">
                    {book.pageCount} pág.
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
