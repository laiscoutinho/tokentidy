// O pré-filtro de `parseScript` pula arquivos sem palavras de estilo. Cada destino conhecido precisa passar por ele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { analyzePaths } from '../../src/analysis/analyze.ts';
import { tempDir } from '../helpers.ts';

async function valuesOf(source: string): Promise<string[]> {
    const dir = await tempDir();
    await writeFile(path.join(dir, 'package.json'), '{"name":"app"}');
    await mkdir(path.join(dir, 'src'), { recursive: true });
    await writeFile(path.join(dir, 'src', 'scene.ts'), source);
    const result = await analyzePaths([dir], { root: dir });
    assert.deepEqual(result.errors, []);
    return [...result.findings, ...result.review].map((f) => f.value).sort();
}

// Cada caso só tem o destino e o valor: nenhuma palavra de estilo fora do que o destino exige
const DESTINATIONS: Array<[string, string, string]> = [
    ['Phaser text: fontSize alone', "this.add.text(0, 0, 'hi', { fontSize: '20px' });", '20px'],
    ['PixiJS TextStyle: lineHeight alone', "const style = new TextStyle({ lineHeight: '24px' });", '24px'],
    ['PixiJS TextStyle: letterSpacing alone', "const style = new TextStyle({ letterSpacing: '1px' });", '1px'],
    ['canvas: fillStyle', "ctx.fillStyle = '#4f46e5';", '#4f46e5'],
    ['canvas: strokeStyle', "ctx.strokeStyle = '#4f46e5';", '#4f46e5'],
    ['canvas: shadowColor', "ctx.shadowColor = '#4f46e5';", '#4f46e5'],
    ['canvas: shadowBlur with shadowColor', "ctx.shadowBlur = 4; ctx.shadowColor = '#4f46e5';", '#4f46e5'],
    ['DOM: el.style', "el.style.color = '#4f46e5';", '#4f46e5'],
    ['PixiJS TextStyle: fill', "const style = new TextStyle({ fill: '#4f46e5' });", '#4f46e5'],
];

for (const [name, source, expected] of DESTINATIONS) {
    test(`prefilter lets through ${name}`, async () => {
        assert.ok((await valuesOf(source)).includes(expected), `no finding for ${expected} in: ${source}`);
    });
}
