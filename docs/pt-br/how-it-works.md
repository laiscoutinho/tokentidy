# Como funciona

> 🇺🇸 Para ler este arquivo em inglês, [clique aqui](../how-it-works.md).

```
  Código do projeto
        │
        ▼
 ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
 │  1. Ler o    │ ──▶ │ 2. Entender  │ ──▶ │ 3. Comparar  │
 │  projeto     │     │ o código(AST)│     │ com tokens   │
 └──────────────┘     └──────────────┘     └──────┬───────┘
                                                  │
                                           ┌──────▼───────┐
                                           │ 4. Informar, │
                                           │ sugerir ou   │
                                           │ corrigir     │
                                           └──────────────┘
```

1. **Ler o projeto.** O TokenTidy encontra a raiz do projeto, lê a configuração e lista os arquivos a analisar (veja o [check](check.md#onde-ele-procura)).
2. **Entender o código.** Cada arquivo é lido pela sua estrutura (uma *árvore sintática*), não por busca de texto. Assim o TokenTidy diferencia uma cor de um texto que só parece uma, e sabe a posição exata de cada valor.
3. **Comparar com tokens.** Cada valor é escrito em uma forma padrão única (`#FFF`, `white` e `rgb(255 255 255)` viram `#ffffff`) e comparado com os tokens que o projeto já tem.
4. **Informar, sugerir ou corrigir.** O [`check`](check.md) lista, o [`generate`](generate.md) cria tokens, o [`fix`](fix.md) troca valores, editando só o trecho exato de cada arquivo. O [`validate`](validate.md) confere os próprios arquivos de tokens.

## Contexto

Um valor sozinho não diz se deveria ser um token. O TokenTidy olha **o que o valor está fazendo**:

- **O mesmo valor pode querer dizer coisas diferentes.** `width: 800px` definindo a largura máxima do conteúdo da página é uma decisão de layout. O mesmo `800px` como largura de um card é outra decisão. As duas aparecem como o mesmo candidato a token no `generate` (o valor é igual), mas o `fix` confere o papel antes de reaproveitar um token: um valor só recebe um token cujo papel combina com a propriedade e o seletor dele.
- **Valores diferentes podem querer dizer a mesma coisa.** Um `max-width` repetido nos containers das páginas com valores um pouco diferentes provavelmente é uma decisão escrita de vários jeitos.
- **O contexto vem do próprio código:** a propriedade, o seletor, as declarações ao lado e quantas vezes o valor se repete no mesmo papel. A detecção é por propriedade: um valor vira candidato a token qualquer que seja o contexto. O contexto decide a consolidação de valores próximos, a revisão e o encaixe de token no `fix`.
- **Uma troca pode mover um valor, nunca uma relação.** Antes de trocar um valor próximo, o elemento é analisado por inteiro: um `:hover` continua diferente da base, o texto mantém o contraste, o espaçamento interno continua menor que o externo, um botão pequeno continua menor que um grande. Uma troca que quebraria uma dessas relações é bloqueada, com o motivo ([guardas de coerência](fix.md#valores-próximos-de-um-token---approximate)).

## Princípios

- Nada é alterado sem um pedido explícito, e o `--dry-run` mostra as mudanças antes. Um valor que só está perto de um token só muda com a sua autorização.
- Toda sugestão vem com um motivo.
- A mesma entrada sempre gera a mesma saída.
- Um arquivo quebrado nunca interrompe a análise dos outros.
- O TokenTidy não coleta dados de uso e não envia nada para fora da sua máquina.
