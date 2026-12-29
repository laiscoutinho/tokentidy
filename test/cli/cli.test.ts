// Testes de ponta a ponta: rodam a CLI como processo, como um CI ou hook faria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CLI_ENTRY, FIXTURES, copyFixture, tempDir } from '../helpers.ts';

const project = path.join(FIXTURES, 'basic-project');

// Roda a partir da pasta de FIXTURES, para os caminhos da saída ficarem curtos e previsíveis
function run(...args: string[]) {
    return runIn(FIXTURES, ...args);
}

// Sem `stdio: 'inherit'`, a CLI não está num terminal interativo: é o caso de CI
function runIn(cwd: string, ...args: string[]) {
    return spawnSync(process.execPath, [CLI_ENTRY, ...args], { encoding: 'utf8', cwd });
}

test('check prints one line per value (file:line:column, severity, rule, property, value); isolated values are listed with --all and never fail', () => {
    // Cada valor aparece uma vez e não tem token: isolado, então não falha
    const { stdout, stderr, status } = run('check', project, '--all');

    assert.equal(status, 0);
    assert.equal(stderr, '0 violations, 0 review in 3 files; 3 isolated (not errors)\n');
    assert.deepEqual(stdout.trim().split('\n'), [
        `basic-project/src/App.jsx:2:32\treview\tcolor/hardcoded\tcolor\t#ff0000`,
        `basic-project/src/App.scss:2:10\treview\tcolor/hardcoded\tcolor\t#ff0000`,
        `basic-project/src/components/Button.css:2:12\treview\tspacing/hardcoded\tpadding\t12px`,
    ]);
});

test('a value that repeats without a token fails check, one line per use, and exits with 1', async () => {
    const dir = await tempDir();
    try {
        await writeFile(path.join(dir, 'package.json'), '{"name":"app"}');
        await writeFile(path.join(dir, 'a.css'), '.a { color: #ff0000; }\n.b { color: #ff0000; }\n.c { color: #ff0000; }\n');
        const { stdout, stderr, status } = runIn(dir, 'check');

        assert.equal(status, 1);
        assert.equal(stdout.trim().split('\n').length, 3);
        assert.match(stderr, /^3 violations, 0 review in 1 file$/m);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('check with no hardcoded values prints nothing and exits with 0', () => {
    const { stdout, status } = run('check', path.join(FIXTURES, 'clean-project'));

    assert.equal(status, 0);
    assert.equal(stdout, '');
});

test('check --json prints only valid JSON to stdout, with the group of each value', () => {
    const { stdout, status } = run('check', project, '--json');

    // Os três valores são isolados: nada falha, mas continuam no JSON com o grupo
    assert.equal(status, 0);
    const data = JSON.parse(stdout);
    assert.equal(data.filesAnalyzed, 4);
    assert.deepEqual(data.findings[1], {
        file: 'src/App.scss', line: 2, column: 10, offset: 16, endOffset: 23,
        type: 'color', rule: 'color/hardcoded', property: 'color', value: '#ff0000', host: 'scss', selector: '.app', declaration: 0, group: 'isolated',
    });
    assert.deepEqual(data.errors, []);
});

test('a syntax error goes to stderr without stopping the other files', () => {
    const { stdout, stderr, status } = run('check', 'css', '--all');

    assert.equal(status, 1);
    assert.match(stderr, /broken\.css:2:14\tsyntax error\tMissed semicolon/);
    assert.match(stdout, /variables\.scss/);
});

test('a missing path goes to stderr and exits with 2', () => {
    const { stdout, stderr, status } = run('check', '/path/that/does/not/exist');

    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.match(stderr, /Path not found: \/path\/that\/does\/not\/exist/);
});

test('fix with a --tokens folder that does not exist is a usage error, not a project without tokens', () => {
    const { stdout, stderr, status } = run('fix', project, '--dry-run', '--tokens', 'no-such-tokens');

    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.match(stderr, /Tokens folder not found: no-such-tokens/);
});

test('fix on one app of a monorepo can use the shared tokens folder next to it', async () => {
    const dir = await tempDir();
    try {
        await mkdir(path.join(dir, 'apps', 'checkout'), { recursive: true });
        await mkdir(path.join(dir, 'apps', 'cart'), { recursive: true });
        await writeFile(path.join(dir, 'package.json'), '{"workspaces":["apps/*"]}\n');
        await writeFile(path.join(dir, 'apps', 'checkout', 'package.json'), '{}\n');
        await writeFile(path.join(dir, 'apps', 'cart', 'package.json'), '{}\n');
        await writeFile(path.join(dir, 'apps', 'checkout', 'a.css'), '.a { color: #4f46e5; }\n');
        await writeFile(path.join(dir, 'apps', 'cart', 'a.css'), '.a { color: #4f46e5; }\n');
        const shared = runIn(dir, 'generate', '.', '--shared', 'packages/tokens');
        assert.equal(shared.status, 0, shared.stderr);

        // A raiz do app (com o próprio package.json) não contém a pasta compartilhada: a raiz passa a ser a comum
        const { stderr, status } = runIn(dir, 'fix', 'apps/checkout', '--tokens', 'packages/tokens');
        assert.equal(status, 0, stderr);
        assert.match(await readFile(path.join(dir, 'apps', 'checkout', 'a.css'), 'utf8'), /^\.a \{ color: var\(--color-[\w-]+\); \}\n$/);
        assert.equal(await readFile(path.join(dir, 'apps', 'cart', 'a.css'), 'utf8'), '.a { color: #4f46e5; }\n', 'só o app pedido muda');
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('an unknown option is a usage error: exit code 2', () => {
    const { stderr, status } = run('check', project, '--does-not-exist');

    assert.equal(status, 2);
    assert.match(stderr, /unknown option/);
});

test('--help and --version exit with 0', () => {
    assert.equal(run('--help').status, 0);
    assert.equal(run('--version').status, 0);
});

test('check does not show the banner', () => {
    const { stdout } = run('check', project);

    assert.doesNotMatch(stdout, /_____/);
});

test('generate writes only tokens.css by default; --dtcg and --scss add the other formats', async () => {
    const dir = await copyFixture('generate-project');
    try {
        const plain = runIn(dir, 'generate', '.');
        assert.equal(plain.status, 0);
        assert.deepEqual(plain.stdout.trim().split('\n'), ['design-tokens/tokens.css']);
        assert.match(plain.stderr, /✔ 2 tokens saved in design-tokens\//);
        assert.doesNotMatch(plain.stderr, /fewer than|below/);

        const { stdout, stderr, status } = runIn(dir, 'generate', '.', '--new', '--min-occurrences', '2', '--dtcg', '--scss');
        assert.equal(status, 0);
        assert.deepEqual(stdout.trim().split('\n'), [
            'design-tokens/tokens.tokens.json',
            'design-tokens/tokens.css',
            'design-tokens/_tokens.scss',
        ]);
        assert.match(stderr, /✔ 6 tokens saved in design-tokens\//);
        assert.match(await readFile(path.join(dir, 'design-tokens', 'tokens.css'), 'utf8'), /--color-white: #ffffff;/);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('with existing token files and no terminal, generate asks for --extend or --new and exits with 2', async () => {
    const dir = await copyFixture('generate-project');
    try {
        runIn(dir, 'generate', '.', '--min-occurrences', '2');
        const second = runIn(dir, 'generate', '.');
        assert.equal(second.status, 2);
        assert.equal(second.stdout, '');
        assert.match(second.stderr, /Tokens generated before were found/);
        assert.match(second.stderr, /Use --extend to keep their names and add the new ones, or --new to start over/);

        const extend = runIn(dir, 'generate', '.', '--extend');
        assert.equal(extend.status, 0);
        assert.match(extend.stderr, /✔ 6 tokens \(0 new\)/);

        const fresh = runIn(dir, 'generate', '.', '--new');
        assert.equal(fresh.status, 0);
        assert.match(fresh.stderr, /✔ 2 tokens saved/);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('generate --dry-run prints the files and writes nothing', async () => {
    const dir = await copyFixture('generate-project');
    try {
        const { stdout, status } = runIn(dir, 'generate', '.', '--dry-run', '--dtcg');

        assert.equal(status, 0);
        assert.match(stdout, /^==> design-tokens\/tokens\.tokens\.json <==\n\{/);
        assert.match(stdout, /==> design-tokens\/tokens\.css <==\n/);
        assert.equal(existsSync(path.join(dir, 'design-tokens')), false);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('generate --json prints only valid JSON, with tokens, their occurrences and how many files use them', () => {
    const { stdout, status } = run('generate', 'generate-project', '--json', '--dry-run');

    assert.equal(status, 0);
    const data = JSON.parse(stdout);
    assert.equal(data.mode, 'extend');
    assert.equal(data.config.minOccurrences, 3);
    assert.equal(data.tokens.length, 2);
    assert.ok(data.tokens.every((t: { occurrences: unknown[]; count: number }) => t.occurrences.length === t.count));
    // `files`: em quantos arquivos o valor aparece
    assert.ok(data.tokens.every((t: { occurrences: { file: string }[]; files: number }) => t.files === new Set(t.occurrences.map((o) => o.file)).size && t.files >= 1));
    assert.equal(data.belowThreshold.length, 10);
});

test('the config file is read from the project; options on the command line win', async () => {
    const dir = await copyFixture('generate-project');
    try {
        await writeFile(path.join(dir, 'tokentidy.config.json'), JSON.stringify({ minOccurrences: 2, output: 'tokens' }));
        const fromConfig = runIn(dir, 'generate', '.', '--dry-run');
        assert.match(fromConfig.stdout, /^==> tokens\/tokens\.css <==/);
        assert.match(fromConfig.stderr, /Would write 6 tokens/);

        const fromFlag = runIn(dir, 'generate', '.', '--dry-run', '--min-occurrences', '3');
        assert.match(fromFlag.stderr, /Would write 2 tokens/);

        await writeFile(path.join(dir, 'tokentidy.config.json'), JSON.stringify({ minOccurences: 3 }));
        const invalid = runIn(dir, 'generate', '.');
        assert.equal(invalid.status, 2);
        assert.match(invalid.stderr, /unknown option "minOccurences"/);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('usage errors in generate exit with 2', () => {
    const one = run('generate', 'generate-project', '--min-occurrences', '1');
    assert.equal(one.status, 2);
    assert.match(one.stderr, /--min-occurrences must be an integer >= 2/);

    const both = run('generate', 'generate-project', '--extend', '--new');
    assert.equal(both.status, 2);
    assert.match(both.stderr, /--extend and --new cannot be used together/);
});

test('check on one file inside a project reports paths from where it runs, with the summary on stderr', () => {
    const { stdout, stderr, status } = runIn(project, 'check', path.join('src', 'App.scss'), '--all');

    assert.equal(status, 0);
    assert.equal(stdout, `src/App.scss:2:10\treview\tcolor/hardcoded\tcolor\t#ff0000\n`);
    assert.equal(stderr, '0 violations, 0 review in 1 file; 1 isolated (not errors)\n');
});

test('control characters in values are escaped in the text output', async () => {
    const dir = await copyFixture('clean-project');
    try {
        await writeFile(path.join(dir, 'evil.css'), '.a { font-family: "x\u001b[2Jy"; color: red; }\n');
        const { stdout } = runIn(dir, 'check', '--all');

        assert.doesNotMatch(stdout, /\u001b/);
        assert.match(stdout, /evil\.css:1:\d+\treview\tcolor\/hardcoded\tcolor\tred/);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('skipped files and comment ignores are listed and counted on stderr', async () => {
    const dir = await copyFixture('clean-project');
    try {
        await writeFile(path.join(dir, 'App.vue'), '<template></template>');
        await writeFile(path.join(dir, 'b.css'), '.b { color: red; } /* tokentidy-ignore-line color/hardcoded -- brand */\n');
        const { stdout, stderr, status } = runIn(dir, 'check');

        assert.equal(status, 0);
        assert.equal(stdout, '');
        assert.match(stderr, /^App\.vue\tskipped\tunsupported$/m);
        assert.match(stderr, /0 violations, 0 review in \d+ files; 1 ignored by comment; 1 file skipped/);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('generate refuses an output folder outside the project and a corrupted token file (exit 2)', async () => {
    const dir = await copyFixture('generate-project');
    try {
        const outside = runIn(dir, 'generate', '--out', path.join('..', 'elsewhere'));
        assert.equal(outside.status, 2);
        assert.match(outside.stderr, /must be inside the project/);

        await mkdir(path.join(dir, 'design-tokens'));
        await writeFile(path.join(dir, 'design-tokens', 'tokens.tokens.json'), '{ broken');
        const corrupted = runIn(dir, 'generate', '--extend');
        assert.equal(corrupted.status, 2);
        assert.match(corrupted.stderr, /tokens\.tokens\.json.*Fix it or use --out/s);
    } finally {
        await rm(dir, { recursive: true });
    }
});

test('tokentidy without a command shows the banner, a thank-you and the first steps', () => {
    const { stdout, status } = run();

    assert.equal(status, 0);
    assert.match(stdout, /_____/);
    assert.match(stdout, /Thanks for installing TokenTidy!/);
    assert.match(stdout, /1\. tokentidy check .*\n.*2\. tokentidy generate .*\n.*3\. tokentidy fix /);
});
