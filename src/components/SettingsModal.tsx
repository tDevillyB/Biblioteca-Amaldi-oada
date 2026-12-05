import React, { useRef, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import type { LibrarySettings } from '../core/types';

interface SettingsModalProps {
  settings: LibrarySettings;
  onSave: (next: LibrarySettings) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onExportBackup,
  onImportBackup,
  onClose,
}) => {
  const [draft, setDraft] = useState<LibrarySettings>(settings);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fm-settings-title"
    >
      <input
        ref={fileRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy('import');
          try {
            await onImportBackup(file);
          } finally {
            setBusy(null);
            e.target.value = '';
          }
        }}
      />

      <div className="w-full max-w-xl rounded-lg border border-white/[0.12] bg-[#12151D] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <h2
            id="fm-settings-title"
            className="font-display text-lg font-semibold text-[#F1F5F9]"
          >
            Preferências da Biblioteca
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="rounded p-1.5 text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5 p-6">
          <div className="space-y-1.5">
            <label
              htmlFor="fm-default-reader"
              className="block text-sm font-medium text-[#E2E8F0]"
            >
              Modo padrão ao abrir um livro
            </label>
            <select
              id="fm-default-reader"
              value={draft.defaultReaderMode === 'text' ? 'text' : 'pdf'}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  defaultReaderMode: e.target.value as 'pdf' | 'text',
                })
              }
              className="w-full rounded-md border border-white/[0.1] bg-[#0C0E13] px-3 py-2 text-sm text-[#F1F5F9] outline-none focus:border-[#DC2626]"
            >
              <option value="pdf">Leitor PDF direto (com miniaturas)</option>
              <option value="text">Texto extraído contextual</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-white/[0.08] bg-[#181C26] p-3.5">
            <input
              type="checkbox"
              checked={draft.accentInsensitiveSearch}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  accentInsensitiveSearch: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 accent-[#B91C1C]"
            />
            <span className="space-y-0.5 text-sm">
              <span className="block font-medium text-[#F1F5F9]">
                Pesquisa tolerante a acentos e maiúsculas
              </span>
              <span className="block text-xs text-[#9BA3B4]">
                Permite localizar &ldquo;Condições&rdquo; pesquisando
                &ldquo;condicoes&rdquo;, mantendo o conteúdo original intacto.
              </span>
            </span>
          </label>

          <div className="flex flex-col gap-3 rounded-md border border-white/[0.08] bg-[#0E1118] p-4">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[#F1F5F9]">
                Backup e Transferência do Acervo (.zip)
              </div>
              <p className="text-xs text-[#9BA3B4]">
                Exporte todos os livros e índices salvos para restaurar dentro
                do Owlbear Rodeo ou em outro navegador.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setBusy('export');
                  try {
                    await onExportBackup();
                  } finally {
                    setBusy(null);
                  }
                }}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-md border border-white/[0.12] bg-[#181C26] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {busy === 'export' ? 'Exportando...' : 'Exportar Acervo (.zip)'}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-md border border-white/[0.12] bg-[#181C26] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#DC2626] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {busy === 'import' ? 'Importando...' : 'Importar Acervo (.zip)'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-white/[0.1] bg-transparent px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.05]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#B91C1C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#DC2626]"
            >
              Salvar preferências
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
