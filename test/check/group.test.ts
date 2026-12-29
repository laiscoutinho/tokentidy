import assert from 'node:assert/strict';
import test from 'node:test';
import { failsCheck } from '../../src/check/group.ts';
import type { Finding } from '../../src/types.ts';

const base = { file: 'a.css', line: 1, column: 1, offset: 0, endOffset: 1, type: 'color', rule: 'color/hardcoded', property: 'color', value: '#ff0000', host: 'css' } as const;

test('only isolated values do not fail check', () => {
    const group = (g: Finding['group']): Finding => ({ ...base, group: g }) as Finding;
    assert.equal(failsCheck(group('isolated')), false);
    assert.equal(failsCheck(group('candidate')), true);
    assert.equal(failsCheck(group('token')), true);
    assert.equal(failsCheck(group('near')), true);
    assert.equal(failsCheck({ ...base } as Finding), true, 'sem grupo continua erro');
});
