'use client';

import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { THEME_LABELS, useTheme, type ThemePreference } from '@/lib/theme';

const OPTIONS: Array<{ value: ThemePreference; icon: typeof Sun }> = [
  { value: 'system', icon: Monitor },
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
];

/** Sistema / Claro / Escuro, com o nome de cada opção escrito (Configurações > Geral). */
export function ThemeSwitch() {
  const { preference, setPreference } = useTheme();

  return (
    <div role="radiogroup" aria-label="Aparência" className="inline-flex shrink-0 items-center rounded-lg border border-border p-0.5">
      {OPTIONS.map(({ value, icon: Icon }) => {
        const selected = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setPreference(value)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {THEME_LABELS[value]}
          </button>
        );
      })}
    </div>
  );
}
