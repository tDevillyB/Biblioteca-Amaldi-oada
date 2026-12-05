import type { BookIndex, SearchMatch } from './types';

export interface SearchOptions {
  ignoreAccents?: boolean;
  maxSnippetBefore?: number;
  maxSnippetAfter?: number;
}

interface NormalizedMapping {
  normalized: string;
  rawStarts: number[];
  rawEnds: number[];
}

function normalizeCharUnit(unit: string, ignoreAccents: boolean): string {
  const base = ignoreAccents
    ? unit.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    : unit;
  return base.toLowerCase();
}

/**
 * Normaliza o texto para busca (case-insensitive, colapso de quebras de linha/espaços
 * e remoção opcional de acentos) preservando um mapa exato para os índices do rawText original.
 */
function buildNormalizedMapping(
  rawText: string,
  ignoreAccents: boolean
): NormalizedMapping {
  const chars: string[] = [];
  const rawStarts: number[] = [];
  const rawEnds: number[] = [];

  let i = 0;
  while (i < rawText.length) {
    const codePoint = rawText.codePointAt(i);
    if (codePoint === undefined) break;
    const unitLen = codePoint > 0xffff ? 2 : 1;
    const unit = rawText.slice(i, i + unitLen);

    if (/\s/.test(unit)) {
      if (chars.length > 0 && chars[chars.length - 1] !== ' ') {
        chars.push(' ');
        rawStarts.push(i);
        rawEnds.push(i + unitLen);
      } else if (chars.length > 0 && chars[chars.length - 1] === ' ') {
        rawEnds[rawEnds.length - 1] = i + unitLen;
      }
    } else {
      const normalizedUnit = normalizeCharUnit(unit, ignoreAccents);
      for (let k = 0; k < normalizedUnit.length; k++) {
        chars.push(normalizedUnit[k]);
        rawStarts.push(i);
        rawEnds.push(i + unitLen);
      }
    }

    i += unitLen;
  }

  return {
    normalized: chars.join(''),
    rawStarts,
    rawEnds,
  };
}

export function normalizeSearchQuery(
  query: string,
  ignoreAccents = true
): string {
  const collapsed = query.trim().replace(/\s+/g, ' ');
  return normalizeCharUnit(collapsed, ignoreAccents);
}

function extractSnippetBefore(
  rawText: string,
  startOffset: number,
  maxLength: number
): string {
  const sliceStart = Math.max(0, startOffset - maxLength);
  let text = rawText.slice(sliceStart, startOffset).replace(/\s+/g, ' ');
  if (sliceStart > 0) {
    const firstSpace = text.indexOf(' ');
    if (firstSpace > 0 && firstSpace < 20) {
      text = text.slice(firstSpace + 1);
    }
    text = `...${text}`;
  }
  return text;
}

function extractSnippetAfter(
  rawText: string,
  endOffset: number,
  maxLength: number
): string {
  const sliceEnd = Math.min(rawText.length, endOffset + maxLength);
  let text = rawText.slice(endOffset, sliceEnd).replace(/\s+/g, ' ');
  if (sliceEnd < rawText.length) {
    const lastSpace = text.lastIndexOf(' ');
    if (lastSpace > text.length - 20 && lastSpace > 0) {
      text = text.slice(0, lastSpace);
    }
    text = `${text}...`;
  }
  return text;
}

/**
 * Executa pesquisa estilo Ctrl+F exclusivamente dentro do livro selecionado,
 * preservando rigorosamente a ordem original das páginas e offsets do documento.
 */
export function searchBookIndex(
  index: BookIndex,
  rawQuery: string,
  options: SearchOptions = {}
): SearchMatch[] {
  const ignoreAccents = options.ignoreAccents ?? true;
  const maxBefore = options.maxSnippetBefore ?? 72;
  const maxAfter = options.maxSnippetAfter ?? 108;

  const normQuery = normalizeSearchQuery(rawQuery, ignoreAccents);
  if (!normQuery) {
    return [];
  }

  const matches: SearchMatch[] = [];
  let currentSection: string | undefined;

  for (const page of index.pages) {
    if (page.detectedSection) {
      currentSection = page.detectedSection;
    }
    if (!page.rawText) continue;

    const { normalized, rawStarts, rawEnds } = buildNormalizedMapping(
      page.rawText,
      ignoreAccents
    );

    let searchFrom = 0;
    while (searchFrom <= normalized.length - normQuery.length) {
      const foundIdx = normalized.indexOf(normQuery, searchFrom);
      if (foundIdx === -1) break;

      const endNormIdx = foundIdx + normQuery.length - 1;
      const startOffset = rawStarts[foundIdx];
      const endOffset = rawEnds[endNormIdx];

      matches.push({
        matchIndex: matches.length,
        bookId: index.bookId,
        pageNumber: page.pageNumber,
        sectionTitle: page.detectedSection ?? currentSection,
        startOffset,
        endOffset,
        exactMatch: page.rawText.slice(startOffset, endOffset),
        snippetBefore: extractSnippetBefore(page.rawText, startOffset, maxBefore),
        snippetAfter: extractSnippetAfter(page.rawText, endOffset, maxAfter),
      });

      searchFrom = foundIdx + Math.max(1, normQuery.length);
    }
  }

  return matches;
}
