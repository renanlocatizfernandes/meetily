'use client';

import type { KeyboardEvent, RefObject } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { useIsMac } from '@/hooks/useAppCommands';
import { shortcutFor } from '@/lib/appCommands';

interface DocumentFindBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  /** Contagem visível; o anúncio ao leitor de tela fica na página, sempre montado. */
  status: { visual: string; spoken: string };
  total: number;
  loading: boolean;
  inputRef: RefObject<HTMLInputElement>;
}

/**
 * Barra de busca no documento da reunião (⌘F / Ctrl+F). Enter vai à próxima
 * ocorrência, Shift+Enter à anterior e Esc fecha e devolve o foco. ⌘G, ⇧⌘G,
 * F3 e Shift+F3 chegam pela camada de comandos (menu do Mac e atalhos no
 * Windows), não por aqui, para não andar duas ocorrências por tecla.
 */
export function DocumentFindBar({
  query,
  onQueryChange,
  onNext,
  onPrevious,
  onClose,
  status,
  total,
  loading,
  inputRef,
}: DocumentFindBarProps) {
  const isMac = useIsMac();
  const nextKeys = `Enter, ${shortcutFor('find_next', isMac)}`;
  const previousKeys = `Shift+Enter, ${shortcutFor('find_previous', isMac)}`;

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
    event.preventDefault();
    if (event.shiftKey) onPrevious();
    else onNext();
  };

  // Esc fecha com o foco no campo ou em qualquer botão da barra.
  const onBarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };

  const visual = loading && status.visual ? `${status.visual}…` : status.visual;

  return (
    <div
      role="search"
      aria-label="Buscar na reunião"
      onKeyDown={onBarKeyDown}
      className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-popover p-1 pl-2.5 text-popover-foreground shadow-md has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring/50"
    >
      <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={onInputKeyDown}
        aria-label="Buscar na reunião"
        placeholder="Buscar na reunião"
        autoComplete="off"
        spellCheck={false}
        className="h-7 w-44 min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground sm:w-56 [&::-webkit-search-cancel-button]:hidden"
      />
      <span
        aria-hidden="true"
        className={`min-w-[4.5rem] shrink-0 text-right text-xs tabular-nums ${total === 0 && query.trim() ? 'text-danger' : 'text-muted-foreground'}`}
      >
        {visual}
      </span>
      <div className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <IconButton size="sm" label={`Ocorrência anterior (${previousKeys})`} onClick={onPrevious} disabled={total === 0}>
        <ChevronUp />
      </IconButton>
      <IconButton size="sm" label={`Próxima ocorrência (${nextKeys})`} onClick={onNext} disabled={total === 0}>
        <ChevronDown />
      </IconButton>
      <IconButton size="sm" label="Fechar a busca (Esc)" onClick={onClose}>
        <X />
      </IconButton>
    </div>
  );
}
