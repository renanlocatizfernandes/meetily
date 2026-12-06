'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { SpeakerChoice } from '@/lib/speakerChoices';
import { cn } from '@/lib/utils';

interface SpeakerNamePickerProps {
  /** O que aparece no botão (o nome atual da voz). */
  children: ReactNode;
  /** Os nomes oferecidos; uma função é chamada só quando o seletor abre. */
  choices: SpeakerChoice[] | (() => SpeakerChoice[]);
  onPick: (name: string) => void | Promise<void>;
  /** Frase do topo; diz até onde o nome vale. */
  scope?: string;
  triggerClassName?: string;
  triggerStyle?: CSSProperties;
  title?: string;
  ariaLabel: string;
}

/**
 * "Quem é esta voz?": escolhe um dos nomes oferecidos ou digita outro.
 * Serve à Conversa, à Transcrição e à gravação ao vivo.
 */
export function SpeakerNamePicker({
  children,
  choices: choicesSource,
  onPick,
  scope = 'Quem é esta voz? Vale para a reunião inteira.',
  triggerClassName,
  triggerStyle,
  title,
  ariaLabel,
}: SpeakerNamePickerProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const choices = useMemo(
    () => (!open ? [] : typeof choicesSource === 'function' ? choicesSource() : choicesSource),
    [open, choicesSource],
  );

  useEffect(() => {
    if (!open) setName('');
  }, [open]);

  const apply = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setOpen(false);
    await onPick(trimmed);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" title={title} aria-label={ariaLabel} className={triggerClassName} style={triggerStyle}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 p-3"
        // Sem opções, o foco vai direto para o campo de nome.
        onOpenAutoFocus={(event) => {
          if (choices.length === 0) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
      >
        <p className="text-xs text-muted-foreground">{scope}</p>
        {choices.length > 0 && (
          <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto" aria-label="Nomes sugeridos">
            {choices.map((choice) => (
              <li key={choice.name}>
                <button
                  type="button"
                  onClick={() => void apply(choice.name)}
                  className={cn(
                    'flex w-full items-baseline gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
                    choice.kind === 'suggested' && 'font-medium',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{choice.name}</span>
                  {choice.hint && (
                    <span
                      className={cn(
                        'shrink-0 text-[11px]',
                        choice.kind === 'suggested' ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {choice.hint}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-2 flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            void apply(name);
          }}
        >
          <Input
            ref={inputRef}
            className="h-8"
            placeholder={choices.length > 0 ? 'Outro nome' : 'Nome da pessoa'}
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            aria-label="Nome da pessoa"
          />
          <Button type="submit" size="sm" disabled={!name.trim()}>
            OK
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
