import type { CSSProperties } from 'react';
import { foldText } from '@/lib/agenda';

/**
 * Uma cor por pessoa na Conversa.
 *
 * As cores são os tokens `--speaker-1` a `--speaker-20` de globals.css, que
 * têm contraste calculado para o claro, o escuro e o Aumentar contraste.
 *
 * Estável: a cor sai de um hash do nome, então a mesma pessoa tem a mesma cor
 * em todas as reuniões. Quando duas pessoas da mesma reunião caem na mesma
 * cor, a segunda (na ordem do hash, não na ordem em que falaram) vai para a
 * próxima cor livre; assim o mesmo grupo de pessoas sempre recebe as mesmas
 * cores e ninguém da reunião divide cor com outro, até 20 pessoas.
 */
export const SPEAKER_COLOR_COUNT = 20;

/** FNV-1a de 32 bits sobre o nome sem acento e em minúsculas. */
export function speakerHash(name: string): number {
  const folded = foldText(name.trim());
  let hash = 0x811c9dc5;
  for (let index = 0; index < folded.length; index += 1) {
    hash ^= folded.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Cor (1 a 20) de cada nome. Nomes iguais sem acento/caixa dividem a cor. */
export function assignSpeakerColors(names: Iterable<string>): Map<string, number> {
  const byKey = new Map<string, string[]>();
  for (const name of names) {
    const key = foldText(name.trim());
    if (!key) continue;
    const list = byKey.get(key);
    if (list) {
      if (!list.includes(name)) list.push(name);
    } else {
      byKey.set(key, [name]);
    }
  }
  const keys = [...byKey.keys()]
    .map((key) => ({ key, hash: speakerHash(key) }))
    .sort((a, b) => a.hash - b.hash || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const taken = new Set<number>();
  const result = new Map<string, number>();
  for (const { key, hash } of keys) {
    const home = hash % SPEAKER_COLOR_COUNT;
    let slot = home;
    // Mais de 20 pessoas: a partir da 21ª as cores se repetem.
    if (taken.size < SPEAKER_COLOR_COUNT) {
      while (taken.has(slot)) slot = (slot + 1) % SPEAKER_COLOR_COUNT;
    }
    taken.add(slot);
    for (const name of byKey.get(key) ?? []) result.set(name, slot + 1);
  }
  return result;
}

export function speakerColorVar(slot: number): string {
  return `hsl(var(--speaker-${slot}))`;
}

export function speakerColorStyle(slot: number | undefined): CSSProperties | undefined {
  return slot ? { color: speakerColorVar(slot) } : undefined;
}

/**
 * Cor de um cliente na lista de conversas: a mesma paleta das pessoas, pelo
 * hash do nome, então o cliente tem sempre a mesma cor.
 */
export function clientColorVar(name: string): string {
  return speakerColorVar((speakerHash(name) % SPEAKER_COLOR_COUNT) + 1);
}
