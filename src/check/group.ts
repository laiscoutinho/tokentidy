/** Grupo de um achado no `check` (ver `Finding.group`): só o uso isolado deixa de falhar a checagem. */

import type { Finding } from '../types.ts';

export function failsCheck(finding: Finding): boolean {
    return finding.group !== 'isolated';
}
