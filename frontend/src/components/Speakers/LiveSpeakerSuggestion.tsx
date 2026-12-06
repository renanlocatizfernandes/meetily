'use client';

import { useState } from 'react';
import { Check, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { SpeakerNameSuggestion } from '@/hooks/meeting-details/useSpeakerSuggestions';

interface LiveSpeakerSuggestionProps {
  suggestions: SpeakerNameSuggestion[];
  onConfirm: (item: SpeakerNameSuggestion) => Promise<void>;
  onDismiss: (item: SpeakerNameSuggestion) => void;
}

/**
 * Uma linha discreta no topo da transcrição ao vivo: "Pessoa 2 pode ser
 * Carla". Mostra uma sugestão por vez para não disputar atenção com a reunião.
 */
export function LiveSpeakerSuggestion({ suggestions, onConfirm, onDismiss }: LiveSpeakerSuggestionProps) {
  const [busy, setBusy] = useState(false);
  const item = suggestions[0];
  if (!item) return null;
  const others = suggestions.length - 1;

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(item);
    } catch {
      toast.error('Não foi possível salvar o nome.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Sugestão de nome para uma voz"
      aria-live="polite"
      className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-card/95 px-3 py-2 text-sm shadow-sm backdrop-blur"
    >
      <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0">
        <strong>{item.label || 'Esta voz'}</strong> pode ser <strong>{item.name}</strong>
      </span>
      <span className="min-w-0 truncate text-xs text-muted-foreground" title={item.excerpt || item.reason}>
        {item.excerpt ? `“${item.excerpt}”` : item.reason}
      </span>
      <span className="ml-auto flex items-center gap-1">
        {others > 0 && <span className="text-xs text-muted-foreground">+{others}</span>}
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void confirm()} title={`Chamar ${item.label || 'esta voz'} de ${item.name}`}>
          <Check />
          Confirmar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDismiss(item)} aria-label={`Dispensar a sugestão ${item.name}`} title="Não é essa pessoa">
          <X />
        </Button>
      </span>
    </div>
  );
}
