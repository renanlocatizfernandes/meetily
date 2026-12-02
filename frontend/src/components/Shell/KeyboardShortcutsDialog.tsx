'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { APP_COMMANDS, type AppCommand, formatCombo } from '@/lib/appCommands';

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mac: boolean;
}

/** Lista de atalhos, gerada da mesma camada de comandos do menu (REQUISITOS_DESKTOP.md §7). */
export function KeyboardShortcutsDialog({ open, onOpenChange, mac }: KeyboardShortcutsDialogProps) {
  const groups = new Map<AppCommand['group'], { label: string; keys: string }[]>();
  for (const command of APP_COMMANDS) {
    const combo = mac ? command.mac : command.other;
    if (!combo) continue;
    const label = command.id === 'settings' && mac ? 'Ajustes' : command.label;
    const list = groups.get(command.group) ?? [];
    list.push({ label, keys: formatCombo(combo, mac) });
    groups.set(command.group, list);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Atalhos de teclado</DialogTitle>
          <DialogDescription>
            {mac
              ? 'Todos estes comandos também estão no menu, no topo da tela.'
              : 'Os atalhos de copiar, colar e desfazer do sistema também funcionam.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {Array.from(groups.entries()).map(([group, items]) => (
            <section key={group} aria-labelledby={`atalhos-${group}`}>
              <h3 id={`atalhos-${group}`} className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {group === 'Aplicativo' && mac ? 'Meetily Live Plus' : group}
              </h3>
              <dl className="divide-y rounded-md border">
                {items.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-4 px-3 py-1.5 text-sm">
                    <dt>{item.label}</dt>
                    <dd>
                      <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-xs">{item.keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
