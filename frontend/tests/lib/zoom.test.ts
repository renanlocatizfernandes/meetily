import { describe, expect, test } from 'bun:test';
import { stepZoom, ZOOM_LEVELS } from '../../src/lib/zoom';
import { formatCombo, matchOtherShortcut } from '../../src/lib/appCommands';

describe('zoom', () => {
  test('steps through levels and stops at the ends', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(ZOOM_LEVELS[ZOOM_LEVELS.length - 1], 1)).toBe(2.25);
    expect(stepZoom(ZOOM_LEVELS[0], -1)).toBe(0.8);
    expect(stepZoom(3, 1)).toBe(1.1); // valor fora da lista volta ao padrão
  });

  test('reaches 225%, the Windows text scaling limit', () => {
    expect(Math.max(...ZOOM_LEVELS)).toBe(2.25);
  });

  test('shortcuts', () => {
    const key = (k: string) => ({ key: k, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false }) as KeyboardEvent;
    expect(matchOtherShortcut(key('='))?.id).toBe('zoom_in');
    expect(matchOtherShortcut(key('-'))?.id).toBe('zoom_out');
    expect(matchOtherShortcut(key('0'))?.id).toBe('zoom_reset');
    expect(formatCombo({ key: '=', primary: true }, true)).toBe('⌘+');
    expect(formatCombo({ key: '=', primary: true }, false)).toBe('Ctrl++');
  });
});
