import { describe, expect, test } from 'bun:test';
import { generateButtonMode } from '../../src/components/MeetingDetails/summaryToolbar';

describe('botão de gerar na barra do resumo', () => {
  test.each([
    [false, 'idle', 'hidden'],
    [false, 'error', 'hidden'],
    [false, 'completed', 'hidden'],
    [true, 'idle', 'regenerate'],
    [true, 'completed', 'regenerate'],
    [true, 'error', 'regenerate'],
    [false, 'processing', 'stop'],
    [false, 'summarizing', 'stop'],
    [true, 'regenerating', 'stop'],
  ] as const)('resumo=%p, %s → %s', (hasSummary, status, mode) => {
    expect(generateButtonMode(hasSummary, status)).toBe(mode);
  });
});
