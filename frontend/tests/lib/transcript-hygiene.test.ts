import { describe, expect, test } from 'bun:test';
import { hygieneWords, isEcho, isFillerOnly, keepMask, linesForModel } from '../../src/lib/transcriptHygiene';

const line = (text: string, speaker_key: string, audio_start_time: number) => ({ text, speaker_key, audio_start_time });

describe('transcript hygiene (mesmas regras do Rust)', () => {
  test('preenchimento sozinho sai, frase fica', () => {
    for (const filler of ['Yeah.', 'Mm-hmm.', 'uh', 'Yeah, yeah.', 'Okay.', 'É.', 'So', 'Aham.']) {
      expect(isFillerOnly(filler)).toBe(true);
    }
    for (const sentence of ['Yeah, vamos fechar amanhã.', 'So what happened?', 'Beleza, combinado.', 'Não.', 'Sim, pode mandar.']) {
      expect(isFillerOnly(sentence)).toBe(false);
    }
    expect(isFillerOnly('')).toBe(false);
    expect(hygieneWords('Mm-hmm, É!')).toEqual(['mm-hmm', 'é']);
  });

  test('cópia do sistema no microfone é eco, nas duas ordens', () => {
    const lines = [
      line('A gente sobe a versão nova na sexta.', 'system:1', 10),
      line('a gente sobe a versão nova na sexta', 'mic:0', 10.6),
      line('Eu acho que dá, sim.', 'mic:0', 14),
      line('Pode ser na segunda também', 'mic:2', 20),
      line('Pode ser na segunda também.', 'system:1', 21.2),
    ];
    expect(keepMask(lines)).toEqual([true, false, true, false, true]);
  });

  test('mesmas palavras longe no tempo ou no mesmo canal não são eco', () => {
    expect(keepMask([
      line('Vamos revisar o contrato.', 'system:1', 0),
      line('Vamos revisar o contrato.', 'mic:0', 30),
      line('Combinado então.', 'mic:0', 40),
      line('Combinado então.', 'mic:0', 40.5),
    ])).toEqual([true, true, true, true]);
    expect(isEcho(['perfeito'], 5, ['perfeito'], 4.2)).toBe(true);
    expect(isEcho(['perfeito'], 5, ['perfeito'], 2)).toBe(false);
  });

  test('transcrição só de preenchimento vai inteira', () => {
    const lines = [line('Yeah.', 'system:1', 0), line('Mm-hmm.', 'mic:0', 2)];
    expect(linesForModel(lines)).toEqual(lines);
  });
});
