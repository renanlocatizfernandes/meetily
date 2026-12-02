import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_COMMANDS, formatCombo, matchOtherShortcut, shortcutFor } from '../../src/lib/appCommands';

function key(init: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...init } as KeyboardEvent;
}

describe('appCommands', () => {
  test('formats shortcuts in each platform style', () => {
    expect(formatCombo({ key: 's', primary: true, ctrl: true }, true)).toBe('⌃⌘S');
    expect(formatCombo({ key: 'b', primary: true, shift: true }, false)).toBe('Ctrl+Shift+B');
    expect(formatCombo({ key: 'ArrowLeft', alt: true }, false)).toBe('Alt+Seta para a esquerda');
    expect(shortcutFor('settings', true)).toBe('⌘,');
    expect(shortcutFor('settings', false)).toBe('Ctrl+,');
    expect(shortcutFor('website', true)).toBeUndefined();
  });

  test('matches Windows shortcuts exactly', () => {
    expect(matchOtherShortcut(key({ key: 'n', ctrlKey: true }))?.id).toBe('new_meeting');
    expect(matchOtherShortcut(key({ key: 'R', ctrlKey: true, shiftKey: true }))?.id).toBe('toggle_recording');
    expect(matchOtherShortcut(key({ key: 'ArrowLeft', altKey: true }))?.id).toBe('back');
    // Ctrl+B é negrito no editor: não pode abrir/fechar a barra lateral
    expect(matchOtherShortcut(key({ key: 'b', ctrlKey: true }))).toBeUndefined();
    expect(matchOtherShortcut(key({ key: 'n' }))).toBeUndefined();
  });

  test('ids and shortcuts are unique per platform', () => {
    const ids = APP_COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const platform of ['mac', 'other'] as const) {
      const combos = APP_COMMANDS.flatMap((c) => (c[platform] ? [formatCombo(c[platform]!, platform === 'mac')] : []));
      expect(new Set(combos).size).toBe(combos.length);
    }
  });

  test('no shortcut collides with the live assist global shortcut', () => {
    expect(matchOtherShortcut(key({ key: 'L', ctrlKey: true, shiftKey: true }))).toBeUndefined();
  });

  test('every macOS menu item maps to a known command', () => {
    const rust = readFileSync(join(import.meta.dir, '../../src-tauri/src/app_menu.rs'), 'utf8');
    const menuIds = [...rust.matchAll(/item\("([a-z_]+)"/g)].map((m) => m[1]);
    menuIds.push('toggle_recording', 'pause_recording');
    const known = new Set(APP_COMMANDS.map((c) => c.id));
    for (const id of menuIds) expect(known.has(id as never)).toBe(true);
    // Todo comando com atalho no Mac (exceto a paleta ⌘K) está no menu
    for (const c of APP_COMMANDS) {
      if (c.mac && c.id !== 'command_palette') expect(menuIds).toContain(c.id);
    }
  });

  test('meeting actions exist in the Reunião menu and are wired to the open meeting', () => {
    const src = (path: string) => readFileSync(join(import.meta.dir, '../..', path), 'utf8');
    const rust = src('src-tauri/src/app_menu.rs');
    const meetingIds = APP_COMMANDS.filter((c) => c.group === 'Reunião').map((c) => c.id);
    // Uma ação de menu de contexto também está no menu bar (REQUISITOS_DESKTOP.md §4 e §6)
    expect(meetingIds.length).toBeGreaterThan(0);
    for (const id of meetingIds) expect(rust).toContain(`meeting_item("${id}"`);
    // Entre "Ir" e "Gravação"
    const order = ['&go_menu', '&meeting_menu', '&recording_menu'].map((name) => rust.indexOf(name));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Habilitar/desabilitar o menu: comando registrado e chamado pelo frontend
    expect(rust).toContain('pub fn set_app_menu_meeting');
    expect(src('src-tauri/src/lib.rs')).toContain('app_menu::set_app_menu_meeting');
    const sidebar = src('src/components/Sidebar/index.tsx');
    expect(sidebar).toContain("invoke('set_app_menu_meeting'");
    for (const id of meetingIds) expect(sidebar).toContain(`${id}:`);
  });

  test('F2 renames on Windows only', () => {
    expect(matchOtherShortcut(key({ key: 'F2' }))?.id).toBe('rename_meeting');
    expect(shortcutFor('rename_meeting', true)).toBeUndefined();
  });
});
