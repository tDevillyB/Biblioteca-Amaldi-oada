import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Github,
  Globe,
  Upload,
  X,
} from 'lucide-react';
import type { BookManifest } from '../core/types';

interface OwlbearSetupModalProps {
  books: BookManifest[];
  isInsideObr: boolean;
  onExportBackup: () => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
  onClose: () => void;
}

export const OwlbearSetupModal: React.FC<OwlbearSetupModalProps> = ({
  books,
  isInsideObr,
  onExportBackup,
  onImportBackup,
  onClose,
}) => {
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handleExport = async () => {
    setBusy('export');
    try {
      await onExportBackup();
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (file: File) => {
    setBusy('import');
    try {
      await onImportBackup(file);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fm-obr-title"
    >
      <input
        ref={importInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleImportFile(file);
            e.target.value = '';
          }
        }}
      />

      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-white/[0.12] bg-[#12151D] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <h2
            id="fm-obr-title"
            className="font-display text-lg font-semibold text-[#F1F5F9]"
          >
            Adicionar Extensão no Owlbear Rodeo (OBR)
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de configuração do Owlbear Rodeo"
            className="rounded p-1.5 text-[#9BA3B4] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 p-6 text-sm text-[#CBD5E1]">
          {isInsideObr && (
            <div className="flex items-center gap-2 rounded-md border border-[#16A34A]/40 bg-[#16A34A]/10 px-4 py-2.5 text-xs text-[#86EFAC]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Extensão conectada ao Owlbear Rodeo. Use Importar Acervo (.zip)
                abaixo caso queira trazer seus livros salvos do navegador.
              </span>
            </div>
          )}

          <ol className="space-y-4">
            <li className="flex items-start gap-3">
              <Github
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <span className="font-medium text-[#F1F5F9]">
                  1. Envie este projeto do Google AI Studio para o GitHub (Público)
                </span>
                <p className="mt-0.5 text-xs leading-relaxed text-[#9BA3B4]">
                  Use o botão do GitHub na barra superior do Google AI Studio e
                  crie o repositório como{' '}
                  <strong className="text-[#E2E8F0]">Público</strong> (planos
                  gratuitos do GitHub só liberam GitHub Pages em repositórios
                  públicos; seus PDFs não vão para o código).
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <Globe
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <span className="font-medium text-[#F1F5F9]">
                  2. Ative o GitHub Pages e confira a aba Actions
                </span>
                <p className="mt-0.5 text-xs leading-relaxed text-[#9BA3B4]">
                  No GitHub, acesse{' '}
                  <strong className="text-[#E2E8F0]">
                    Settings → Pages → Build and deployment → Source
                  </strong>{' '}
                  e escolha{' '}
                  <strong className="text-[#E2E8F0]">GitHub Actions</strong>. Em
                  seguida, abra a aba{' '}
                  <strong className="text-[#E2E8F0]">Actions</strong> e clique
                  em <strong className="text-[#E2E8F0]">Run workflow</strong> se
                  a publicação ainda não tiver rodado.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <ExternalLink
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <span className="font-medium text-[#F1F5F9]">
                  3. Teste a URL no navegador e cole no Owlbear Rodeo
                </span>
                <p className="mt-0.5 text-xs leading-relaxed text-[#9BA3B4]">
                  Abra a URL abaixo em uma nova aba do navegador — ela precisa
                  exibir o texto JSON (sem Erro 404). Depois cole essa mesma URL
                  em{' '}
                  <strong className="text-[#E2E8F0]">
                    Owlbear Rodeo → Extensions → Add Custom Extension
                  </strong>
                  :
                </p>
                <code className="mt-1.5 block rounded border border-white/[0.08] bg-[#0C0E13] px-3 py-2 font-mono text-xs text-[#E2E8F0]">
                  https://&lt;seu-usuario&gt;.github.io/&lt;nome-do-repo&gt;/manifest.json
                </code>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <Download
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <div>
                <span className="font-medium text-[#F1F5F9]">
                  4. Deixar os {books.length} livros pré-carregados para toda a mesa
                </span>
                <p className="mt-0.5 text-xs leading-relaxed text-[#9BA3B4]">
                  Clique em{' '}
                  <strong className="text-[#E2E8F0]">Exportar Acervo (.zip)</strong>{' '}
                  abaixo e extraia o conteúdo (
                  <code className="font-mono text-[#E2E8F0]">catalog.json</code>,{' '}
                  <code className="font-mono text-[#E2E8F0]">books/</code> e{' '}
                  <code className="font-mono text-[#E2E8F0]">indices/</code>)
                  para dentro da pasta{' '}
                  <code className="font-mono text-[#E2E8F0]">
                    public/library-bundle/
                  </code>{' '}
                  no seu repositório do GitHub (use o site do GitHub para PDFs
                  até 25 MB, ou GitHub Desktop / git push para até 100 MB).
                  Assim todos os jogadores já abrem a extensão com os livros
                  prontos!
                </p>
              </div>
            </li>
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
            <span className="font-mono-tabular text-xs text-[#9BA3B4]">
              {books.length}{' '}
              {books.length === 1 ? 'livro carregado' : 'livros carregados'}{' '}
              nesta sessão
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#181C26] px-3.5 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#DC2626] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {busy === 'import' ? 'Importando...' : 'Importar Acervo (.zip)'}
              </button>

              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={busy !== null || books.length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#DC2626] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {busy === 'export'
                  ? 'Gerando pacote...'
                  : 'Exportar Acervo (.zip)'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
