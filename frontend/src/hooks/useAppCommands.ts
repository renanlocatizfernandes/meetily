'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  APP_COMMANDS,
  type AppCommandId,
  isMacPlatform,
  matchOtherShortcut,
} from '@/lib/appCommands';

export type AppCommandHandlers = Partial<Record<AppCommandId, () => void>>;

/** true no macOS. Começa em false para o HTML estático bater com a primeira pintura. */
export function useIsMac(): boolean {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMacPlatform()), []);
  return mac;
}

/**
 * Liga os comandos do app (src/lib/appCommands.ts) às suas ações:
 * - itens do menu bar do macOS (evento `menu-command` vindo do Rust);
 * - atalhos de teclado no Windows e no Linux, onde não há menu bar;
 * - ⌘K no Mac (paleta de busca, que não está no menu).
 * Devolve `run(id)` para botões e menus de contexto usarem o mesmo caminho.
 */
export function useAppCommands(handlers: AppCommandHandlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const run = useCallback((id: AppCommandId) => {
    const command = APP_COMMANDS.find((c) => c.id === id);
    if (!command) return;
    if (command.native) {
      invoke('run_app_command', { command: id }).catch((error) => {
        console.error(`[AppCommands] Falha ao executar ${id}:`, error);
      });
      return;
    }
    handlersRef.current[id]?.();
  }, []);

  // Menu bar do macOS
  useEffect(() => {
    const unlisten = listen<string>('menu-command', (event) => {
      handlersRef.current[event.payload as AppCommandId]?.();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Atalhos de teclado. No Mac os atalhos do menu já chegam pelo menu; tratar
  // de novo aqui faria comandos de alternar (barra lateral) rodarem duas vezes.
  useEffect(() => {
    const mac = isMacPlatform();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (mac) {
        if (event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          run('command_palette');
        }
        return;
      }
      const command = matchOtherShortcut(event);
      if (!command) return;
      event.preventDefault();
      run(command.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [run]);

  return run;
}

/**
 * Título da janela = conteúdo atual (REQUISITOS_DESKTOP.md §2).
 * No Mac só o conteúdo; no Windows "Conteúdo - Meetily Live Plus", como pede o padrão de lá.
 */
export function useWindowTitle(content: string | null | undefined) {
  useEffect(() => {
    const text = content?.trim();
    if (!text) return;
    const title = isMacPlatform() ? text : `${text} - Meetily Live Plus`;
    getCurrentWindow()
      .setTitle(title)
      .catch(() => {
        // Fora do Tauri (testes, navegador) não há janela nativa.
      });
  }, [content]);
}
