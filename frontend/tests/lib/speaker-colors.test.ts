import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assignSpeakerColors, SPEAKER_COLOR_COUNT, speakerHash } from '../../src/lib/speakerColors';

const css = readFileSync(join(import.meta.dir, '../../src/app/globals.css'), 'utf8');

type Hsl = [number, number, number];

function parseHsl(value: string): Hsl {
  const [h, s, l] = value.trim().split(/\s+/).map((part) => parseFloat(part));
  return [h, s / 100, l / 100];
}

function hslToRgb([h, s, l]: Hsl): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function blend(fg: [number, number, number], bg: [number, number, number], alpha: number): [number, number, number] {
  return [0, 1, 2].map((i) => fg[i] * alpha + bg[i] * (1 - alpha)) as [number, number, number];
}

/** Variáveis do primeiro bloco `selector {` depois de `from`. */
function block(selector: string, from = 0): { vars: Record<string, string>; end: number } {
  const start = css.indexOf(`${selector} {`, from);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = css.indexOf('}', start);
  const vars: Record<string, string> = {};
  for (const match of css.slice(start, end).matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[match[1]] = match[2];
  return { vars, end };
}

const lightTheme = block(':root').vars;
const darkTheme = block('.dark').vars;
const paletteStart = css.indexOf('Cores das pessoas na Conversa');
const light = block(':root', paletteStart);
const dark = block('.dark', light.end);
const contrastMore = css.indexOf('@media (prefers-contrast: more)', dark.end);
const lightMore = block(':root', contrastMore);
const darkMore = block('.dark', lightMore.end);

function backgrounds(theme: Record<string, string>) {
  const card = hslToRgb(parseHsl(theme.card));
  // Balão "Você": bg-primary/15 sobre o cartão.
  const mine = blend(hslToRgb(parseHsl(theme.primary)), card, 0.15);
  return [card, mine];
}

describe('paleta das pessoas', () => {
  const cases = [
    { name: 'claro', palette: light.vars, theme: lightTheme, min: 4.5 },
    { name: 'escuro', palette: dark.vars, theme: darkTheme, min: 4.5 },
    { name: 'claro com Aumentar contraste', palette: lightMore.vars, theme: lightTheme, min: 7 },
    { name: 'escuro com Aumentar contraste', palette: darkMore.vars, theme: darkTheme, min: 7 },
  ];
  for (const { name, palette, theme, min } of cases) {
    test(`${name}: 20 cores com contraste de pelo menos ${min}:1 sobre os balões`, () => {
      const bgs = backgrounds(theme);
      for (let slot = 1; slot <= SPEAKER_COLOR_COUNT; slot += 1) {
        const value = palette[`speaker-${slot}`];
        expect(value, `--speaker-${slot}`).toBeDefined();
        const rgb = hslToRgb(parseHsl(value));
        for (const bg of bgs) expect(contrast(rgb, bg)).toBeGreaterThanOrEqual(min);
      }
    });
  }

  test('as 20 cores são diferentes entre si', () => {
    const values = Array.from({ length: SPEAKER_COLOR_COUNT }, (_, i) => light.vars[`speaker-${i + 1}`]);
    expect(new Set(values).size).toBe(SPEAKER_COLOR_COUNT);
  });
});

describe('cor de cada pessoa', () => {
  const people = ['Tavares', 'Otávio', 'Lívia', 'Caio', 'Heitor', 'Pessoa 2', 'Pessoa 5', 'Participante'];

  test('a mesma pessoa tem a mesma cor, em qualquer ordem', () => {
    const first = assignSpeakerColors(people);
    const shuffled = assignSpeakerColors([...people].reverse());
    for (const name of people) expect(shuffled.get(name)).toBe(first.get(name));
    expect(assignSpeakerColors(['Tavares']).get('Tavares')).toBe((speakerHash('Tavares') % SPEAKER_COLOR_COUNT) + 1);
  });

  test('ninguém da reunião divide cor, até 20 pessoas', () => {
    const many = Array.from({ length: 20 }, (_, i) => `Pessoa ${i + 1}`);
    const colors = assignSpeakerColors(many);
    expect(new Set(colors.values()).size).toBe(20);
    for (const slot of colors.values()) expect(slot >= 1 && slot <= 20).toBe(true);
  });

  test('acento e caixa não mudam a cor', () => {
    const colors = assignSpeakerColors(['Otávio', 'otavio']);
    expect(colors.get('Otávio')).toBe(colors.get('otavio'));
  });
});
