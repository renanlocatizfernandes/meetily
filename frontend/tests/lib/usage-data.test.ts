import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { usageDate, usageRows } from '../../src/lib/usageData';

const rust = readFileSync(new URL('../../src-tauri/src/usage_data.rs', import.meta.url), 'utf8');

test('every field the Rust side sends has a name on the screen', () => {
  const fields = rust.match(/let mut expected = vec!\[([^\]]+)\]/)![1].match(/"([a-z_]+)"/g)!.map((item) => item.slice(1, -1));
  expect(fields.length).toBe(23);
  const rows = usageRows(Object.fromEntries(fields.map((field) => [field, '0'])));
  expect(rows.length).toBe(23);
  expect(rows.filter((row) => row.label === row.field)).toEqual([]);
});

test('an unknown field is shown as it is, never hidden', () => {
  expect(usageRows({ novo: 'x' })).toEqual([{ field: 'novo', label: 'novo', value: 'x' }]);
});

test('ranges and dates are written out', () => {
  expect(usageRows({ gravadas: '10+', memoria: '9_16', sistema_versao: '', versao: '1.9.7' }).map((row) => row.value))
    .toEqual(['1.9.7', 'Desconhecida', '9 a 16 GB', 'Mais de 10']);
  expect(usageDate('2027-01-09')).toBe('9 de janeiro de 2027');
});
