import { describe, expect, test } from 'bun:test';
import { matchedPeople, peopleLine } from '../../src/lib/agenda';

describe('quem casou com a busca', () => {
  const people = ['Ana Lima', 'Bruno Reis', 'Célia Prado'];

  test('casa sem acento e sem diferença de maiúsculas', () => {
    expect(matchedPeople(people, 'celia')).toEqual(['Célia Prado']);
    expect(matchedPeople(people, 'ANA')).toEqual(['Ana Lima']);
  });

  test('ignora quem não casa e mantém a ordem', () => {
    expect(matchedPeople(people, 'reis lima')).toEqual(['Ana Lima', 'Bruno Reis']);
    expect(matchedPeople(people, 'Nortec')).toEqual([]);
  });

  test('busca ou lista vazia não casa ninguém', () => {
    expect(matchedPeople(people, '  ')).toEqual([]);
    expect(matchedPeople([], 'ana')).toEqual([]);
  });
});

describe('linha "Com …"', () => {
  test.each([
    [[], null],
    [['Ana Lima'], 'Com Ana Lima'],
    [['Ana Lima', 'Bruno Reis'], 'Com Ana Lima, Bruno Reis'],
    [['Ana Lima', 'Bruno Reis', 'Célia Prado', 'Davi Souza'], 'Com Ana Lima, Bruno Reis e mais 2'],
  ] as const)('%p → %p', (names, line) => {
    expect(peopleLine([...names])).toBe(line);
  });
});
