/**
 * Camada única de comandos do app (REQUISITOS_DESKTOP.md §4, §7 e §18.2).
 *
 * Cada comando tem um id, um nome, um atalho no Mac e outro no Windows/Linux.
 * - No macOS, o menu bar nativo (src-tauri/src/app_menu.rs) usa os mesmos ids e
 *   atalhos; ao escolher um item, o Rust emite `menu-command` com o id.
 * - No Windows e no Linux não há menu bar: `useAppCommands` trata os atalhos
 *   daqui e executa o mesmo comando.
 * - A tela "Atalhos de teclado" e as dicas dos botões leem esta lista.
 *
 * Ao mudar um id ou atalho aqui, mude também em app_menu.rs.
 */

export type AppCommandId =
  | 'settings'
  | 'check_updates'
  | 'new_meeting'
  | 'import_audio'
  | 'find'
  | 'find_next'
  | 'find_previous'
  | 'search'
  | 'command_palette'
  | 'toggle_sidebar'
  | 'zoom_in'
  | 'zoom_out'
  | 'zoom_reset'
  | 'go_meetings'
  | 'go_agenda'
  | 'go_tasks'
  | 'go_clients'
  | 'go_ask'
  | 'back'
  | 'forward'
  | 'rename_meeting'
  | 'classify_meeting'
  | 'auto_title_meeting'
  | 'toggle_pin_meeting'
  | 'export_meeting_txt'
  | 'export_meeting_md'
  | 'export_meeting_obsidian'
  | 'delete_meeting'
  | 'toggle_recording'
  | 'pause_recording'
  | 'shortcuts'
  | 'website'
  | 'feedback';

/** `primary` é ⌘ no Mac e Ctrl no Windows/Linux. */
export interface KeyCombo {
  key: string;
  primary?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export interface AppCommand {
  id: AppCommandId;
  label: string;
  group: 'Aplicativo' | 'Arquivo' | 'Editar' | 'Visualizar' | 'Ir' | 'Reunião' | 'Gravação' | 'Ajuda';
  mac?: KeyCombo;
  other?: KeyCombo;
  /**
   * Executado no Rust (gravação e atualização), pelo comando `run_app_command`.
   * Para iniciar uma gravação, o Rust devolve o mesmo id pelo evento `menu-command`.
   */
  native?: boolean;
}

export const APP_COMMANDS: AppCommand[] = [
  { id: 'settings', label: 'Configurações', group: 'Aplicativo', mac: { key: ',', primary: true }, other: { key: ',', primary: true } },
  { id: 'check_updates', label: 'Verificar atualizações', group: 'Aplicativo', native: true },
  { id: 'new_meeting', label: 'Nova reunião', group: 'Arquivo', mac: { key: 'n', primary: true }, other: { key: 'n', primary: true } },
  { id: 'import_audio', label: 'Importar áudio', group: 'Arquivo', mac: { key: 'o', primary: true }, other: { key: 'o', primary: true } },
  // ⌘F busca no documento aberto (reunião); sem documento, abre a busca nas reuniões.
  { id: 'find', label: 'Buscar', group: 'Editar', mac: { key: 'f', primary: true }, other: { key: 'f', primary: true } },
  { id: 'find_next', label: 'Buscar próximo', group: 'Editar', mac: { key: 'g', primary: true }, other: { key: 'F3' } },
  { id: 'find_previous', label: 'Buscar anterior', group: 'Editar', mac: { key: 'g', primary: true, shift: true }, other: { key: 'F3', shift: true } },
  { id: 'search', label: 'Buscar nas reuniões', group: 'Editar', mac: { key: 'f', primary: true, shift: true }, other: { key: 'f', primary: true, shift: true } },
  { id: 'command_palette', label: 'Buscar ou perguntar', group: 'Editar', mac: { key: 'k', primary: true }, other: { key: 'k', primary: true } },
  { id: 'zoom_in', label: 'Aumentar o texto', group: 'Visualizar', mac: { key: '=', primary: true }, other: { key: '=', primary: true } },
  { id: 'zoom_out', label: 'Diminuir o texto', group: 'Visualizar', mac: { key: '-', primary: true }, other: { key: '-', primary: true } },
  { id: 'zoom_reset', label: 'Tamanho real', group: 'Visualizar', mac: { key: '0', primary: true }, other: { key: '0', primary: true } },
  { id: 'toggle_sidebar', label: 'Mostrar ou ocultar a barra lateral', group: 'Visualizar', mac: { key: 's', primary: true, ctrl: true }, other: { key: 'b', primary: true, shift: true } },
  { id: 'go_meetings', label: 'Reuniões', group: 'Ir', mac: { key: '1', primary: true }, other: { key: '1', primary: true } },
  { id: 'go_agenda', label: 'Agenda', group: 'Ir', mac: { key: '2', primary: true }, other: { key: '2', primary: true } },
  { id: 'go_tasks', label: 'Tarefas', group: 'Ir', mac: { key: '3', primary: true }, other: { key: '3', primary: true } },
  { id: 'go_clients', label: 'Clientes', group: 'Ir', mac: { key: '4', primary: true }, other: { key: '4', primary: true } },
  { id: 'go_ask', label: 'Perguntar às reuniões', group: 'Ir', mac: { key: '5', primary: true }, other: { key: '5', primary: true } },
  { id: 'back', label: 'Voltar', group: 'Ir', mac: { key: '[', primary: true }, other: { key: 'ArrowLeft', alt: true } },
  { id: 'forward', label: 'Avançar', group: 'Ir', mac: { key: ']', primary: true }, other: { key: 'ArrowRight', alt: true } },
  // Menu Reunião: as ações do menu de contexto da reunião, sobre a reunião aberta.
  { id: 'rename_meeting', label: 'Renomear reunião', group: 'Reunião', other: { key: 'F2' } },
  { id: 'classify_meeting', label: 'Classificar reunião', group: 'Reunião' },
  { id: 'auto_title_meeting', label: 'Gerar título automático', group: 'Reunião' },
  { id: 'toggle_pin_meeting', label: 'Fixar ou desafixar a reunião', group: 'Reunião' },
  { id: 'export_meeting_txt', label: 'Exportar em texto (.txt)', group: 'Reunião' },
  { id: 'export_meeting_md', label: 'Exportar em Markdown (.md)', group: 'Reunião' },
  { id: 'export_meeting_obsidian', label: 'Enviar ao Obsidian', group: 'Reunião' },
  { id: 'delete_meeting', label: 'Excluir reunião', group: 'Reunião' },
  { id: 'toggle_recording', label: 'Iniciar ou parar a gravação', group: 'Gravação', native: true, mac: { key: 'r', primary: true, shift: true }, other: { key: 'r', primary: true, shift: true } },
  { id: 'pause_recording', label: 'Pausar ou retomar a gravação', group: 'Gravação', native: true, mac: { key: 'p', primary: true, shift: true }, other: { key: 'p', primary: true, shift: true } },
  { id: 'shortcuts', label: 'Atalhos de teclado', group: 'Ajuda', mac: { key: '/', primary: true }, other: { key: '/', primary: true } },
  { id: 'website', label: 'Site do Meetily Live Plus', group: 'Ajuda' },
  { id: 'feedback', label: 'Enviar comentários', group: 'Ajuda' },
];

export const WEBSITE_URL = 'https://techfernandes.com.br/meetily-live-plus/';

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform || navigator.userAgent);
}

const KEY_NAMES: Record<string, { mac: string; other: string }> = {
  ArrowLeft: { mac: '←', other: 'Seta para a esquerda' },
  ArrowRight: { mac: '→', other: 'Seta para a direita' },
  '=': { mac: '+', other: '+' },
  '-': { mac: '−', other: '-' },
};

/** Texto do atalho no padrão de cada sistema: "⌃⌘S" no Mac, "Ctrl+Shift+B" no Windows. */
export function formatCombo(combo: KeyCombo, mac = isMacPlatform()): string {
  const key = KEY_NAMES[combo.key]?.[mac ? 'mac' : 'other'] ?? combo.key.toUpperCase();
  if (mac) {
    return `${combo.ctrl ? '⌃' : ''}${combo.alt ? '⌥' : ''}${combo.shift ? '⇧' : ''}${combo.primary ? '⌘' : ''}${key}`;
  }
  const parts: string[] = [];
  if (combo.primary || combo.ctrl) parts.push('Ctrl');
  if (combo.shift) parts.push('Shift');
  if (combo.alt) parts.push('Alt');
  parts.push(key);
  return parts.join('+');
}

export function getCommand(id: AppCommandId): AppCommand {
  const command = APP_COMMANDS.find((c) => c.id === id);
  if (!command) throw new Error(`Comando desconhecido: ${id}`);
  return command;
}

/** Atalho do comando no sistema atual, já formatado, ou undefined. */
export function shortcutFor(id: AppCommandId, mac = isMacPlatform()): string | undefined {
  const command = getCommand(id);
  const combo = mac ? command.mac : command.other;
  return combo ? formatCombo(combo, mac) : undefined;
}

/** Comando cujo atalho (Windows/Linux) corresponde à tecla pressionada. */
export function matchOtherShortcut(event: KeyboardEvent): AppCommand | undefined {
  return APP_COMMANDS.find(({ other }) => {
    if (!other) return false;
    const wantsCtrl = !!(other.primary || other.ctrl);
    return (
      event.ctrlKey === wantsCtrl &&
      event.shiftKey === !!other.shift &&
      event.altKey === !!other.alt &&
      !event.metaKey &&
      event.key.toLowerCase() === other.key.toLowerCase()
    );
  });
}
