import { describe, expect, test } from 'bun:test';
import { rowStatusLabel } from '../../src/components/Sidebar/rowStatus';

describe('estado da linha da reunião', () => {
  test.each([
    [false, false, null],
    [true, false, 'Gerando título'],
    [false, true, 'Piloto automático trabalhando'],
    [true, true, 'Gerando título e piloto automático trabalhando'],
  ] as const)('título=%p, piloto=%p → %p', (titleBusy, autopilotRunning, label) => {
    expect(rowStatusLabel(titleBusy, autopilotRunning)).toBe(label);
  });
});
