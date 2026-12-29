/**
 * O que o `check` acrescenta depois da análise, sem escrever nada: que token serve para cada valor,
 * quais valores repetidos ainda não têm token e quais tokens ninguém usa.
 * Usa o planejamento do `fix`, para que o `check` nunca sugira um token que o `fix` não usaria.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { AnalysisResult } from '../analysis/analyze.ts';
import { planFixes } from '../fix/plan.ts';
import { isInside } from '../project/scope.ts';
import { projectTokenIndex, repeatedValues } from '../token-lookup.ts';
import { normalizeFinding } from '../values/normalize.ts';
import type { Finding, TokenSuggestion } from '../types.ts';
import { findReferences } from '../parsers/css/values.ts';
import { aliasHints } from './alias-hints.ts';
import type { AliasHint } from './alias-hints.ts';
import { nearSuggestion } from './near.ts';
import { themeOnlyMatches } from './theme-match.ts';

export interface UnusedToken {
    name: string;
    file: string;
    line: number;
}

export interface CheckResult extends AnalysisResult {
    /** Valores repetidos o bastante para virar token e sem token: a pasta gerada está desatualizada. */
    repeatedWithoutToken: Finding[];
    /** Custom properties que nenhum arquivo analisado usa; vazio em execução parcial. */
    unusedTokens: UnusedToken[];
    /** Primitivos usados onde já existe um alias semântico para aquele papel. Nunca falham e o `fix` não mexe. */
    aliasHints: AliasHint[];
    /** O projeto não tem nenhum token: nada para sugerir, e o próximo passo é o `generate`. */
    noTokens: boolean;
}

export interface EnrichOptions {
    tokensDir: string;
    minOccurrences: number;
    gridBase: number;
}

/** Onde o objeto `theme` do JavaScript pode ser usado; o `fix` não escreve esse caminho porque o `theme` pode não estar no escopo. */
const JS_HOSTS = new Set<Finding['host']>(['jsx', 'css-in-js', 'js-value']);

export async function enrichCheck(result: AnalysisResult, options: EnrichOptions): Promise<CheckResult> {
    const { tokensDir, minOccurrences, gridBase } = options;
    const insideTokens = (file: string) => isInside(path.join(result.root, file), tokensDir);
    const unusedTokens = result.partial ? [] : findUnusedTokens(result, insideTokens);

    const hints = await aliasHints(result, tokensDir);

    const index = await projectTokenIndex(result, tokensDir).catch(() => undefined);
    if (!index || index.size === 0) {
        // Sem token nenhum, todo valor repetido é candidato: a saída diz quantos o `generate` criaria
        const outside = result.findings.filter((f) => !insideTokens(f.file));
        const repeated = index ? repeatedValues(outside, index, minOccurrences) : [];
        const repeatedSet = new Set(repeated);
        const outsideSet = new Set(outside);
        // Sem índice não se sabe o que é token: nenhum achado ganha grupo e todos continuam erros
        const findings = !index ? result.findings : result.findings.map((f) => {
            if (repeatedSet.has(f)) {
                return { ...f, group: 'candidate' as const };
            }
            return outsideSet.has(f) ? { ...f, group: 'isolated' as const } : f;
        });
        return { ...result, findings, repeatedWithoutToken: repeated, unusedTokens, aliasHints: hints, noTokens: index !== undefined };
    }

    const candidates = result.findings.filter((f) => !insideTokens(f.file));
    const sources = new Map<string, string>();
    for (const file of new Set(candidates.map((f) => f.file))) {
        sources.set(file, await readFile(path.join(result.root, file), 'utf8'));
    }
    const relative = (file: string) => path.relative(result.root, path.join(tokensDir, file)).split(path.sep).join('/');
    const plan = planFixes(candidates, { index, sources, generatedFiles: { scss: relative('_tokens.scss'), less: relative('_tokens.less') } });

    const suggestions = new Map<Finding, TokenSuggestion>();
    for (const { replacements } of plan.files) {
        for (const { finding, token } of replacements) {
            suggestions.set(finding, { token, match: 'exact' });
        }
    }
    for (const { finding, reason, alternatives } of plan.skipped) {
        if (reason === 'ambiguous-token' && alternatives) {
            suggestions.set(finding, { token: alternatives[0]!, match: 'exact', alternatives: alternatives.slice(1) });
        }
    }
    const withoutSuggestion: Finding[] = [];
    const repeatedWithoutToken = repeatedValues(plan.withoutToken, index, minOccurrences);
    const repeatedSet = new Set(repeatedWithoutToken);
    for (const finding of plan.withoutToken) {
        const theme = JS_HOSTS.has(finding.host) ? index.lookup(finding.type, normalizeFinding(finding)).find((c) => c.form === 'js-theme') : undefined;
        if (theme) {
            suggestions.set(finding, { token: theme.name, match: 'exact' });
            continue;
        }
        const near = nearSuggestion(finding, index, { gridBase, ...(result.rootFontSize ? { rootFontSize: result.rootFontSize.px } : {}) });
        if (near) {
            suggestions.set(finding, near);
        } else {
            withoutSuggestion.push(finding);
        }
    }
    const themeOnly = themeOnlyMatches(withoutSuggestion, result.definitions);
    // Valor de tema continua erro (como antes): só o uso sem nada a fazer deixa de falhar
    const themeKeys = new Set(themeOnly.map((r) => `${r.file}\u0000${r.offset}`));
    // Valor que já tem token no índice (mesmo sem sugestão aqui, p.ex. tema JS em CSS) nunca é isolado
    const isolatedSet = new Set(withoutSuggestion.filter((f) => !themeKeys.has(`${f.file}\u0000${f.offset}`)
        && index.lookup(f.type, normalizeFinding(f)).length === 0));

    return {
        ...result,
        findings: result.findings.map((f) => {
            const suggestion = suggestions.get(f);
            if (suggestion) {
                return { ...f, suggestion, group: suggestion.match === 'exact' ? 'token' as const : 'near' as const };
            }
            if (repeatedSet.has(f)) {
                return { ...f, group: 'candidate' as const };
            }
            return isolatedSet.has(f) ? { ...f, group: 'isolated' as const } : f;
        }),
        review: themeOnly.length > 0 ? [...result.review, ...themeOnly].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || a.column - b.column) : result.review,
        repeatedWithoutToken,
        unusedTokens,
        aliasHints: hints,
        noTokens: false,
    };
}

/**
 * Só custom properties: `$x` e `@x` também aparecem em `@include`, `@if` e mapas, que não viram referência
 * aqui, e sem isso o aviso seria falso. O uso dentro de outro token (`--a: var(--b)`) conta.
 */
function findUnusedTokens(result: AnalysisResult, insideTokens: (file: string) => boolean): UnusedToken[] {
    const used = new Set(result.references.map((r) => r.name));
    for (const definition of result.definitions) {
        for (const { name } of findReferences(definition.value)) {
            used.add(name);
        }
    }
    const seen = new Set<string>();
    const unused: UnusedToken[] = [];
    for (const d of result.definitions) {
        if (d.syntax === 'custom-property' && d.package === undefined && !used.has(d.name) && !insideTokens(d.file) && !seen.has(d.name)) {
            seen.add(d.name);
            unused.push({ name: d.name, file: d.file, line: d.line });
        }
    }
    return unused;
}
