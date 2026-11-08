# ADR-003 — Identidade visual inspirada no Cartola FC

## Status

Aceita. Substitui a paleta azul do protótipo descrita no ADR-002; a decisão
de tokens como fonte única continua valendo.

## Contexto

A paleta herdada do protótipo era azul sobre grafite azulado, sem nenhuma
referência ao universo do futebol. O pedido foi uma identidade próxima do
Cartola FC: laranja de assinatura, cabeçalho laranja, verde de gramado.

## Decisão

Trocar os valores em `src/core/theme/colors.ts`, mantendo todos os nomes de
token (nenhuma tela muda por causa da cor) e acrescentando os que faltavam.

| Token | Valor | Uso |
|---|---|---|
| `acc` | `#FF6B00` | texto, ícone e traço de destaque sobre o escuro |
| `accStrong` | `#C94F00` | preenchimento com texto branco: botão, switch |
| `brand` | `#E35A00` | faixa do cabeçalho das telas raiz |
| `ok` / `okBg` | `#00A859` / `#0F2A1C` | acerto, pontos ganhos, partida aberta |
| `field` / `fieldStripe` / `fieldLine` | `#2E9E4F` / `#36A757` / `#E8F5EC` | campo da escalação |
| `bg` / `sur` / `sur2` | `#0D0D0D` / `#161616` / `#212121` | superfícies grafite neutras |

**Por que três laranjas.** O laranja de assinatura, `#FF6B00`, com texto
branco por cima dá 2,9:1, abaixo do mínimo de acessibilidade. Ele fica para
texto e ícone sobre o fundo escuro, onde dá 6,3:1. Os botões usam
`#C94F00` (4,6:1, AA para texto normal) e a faixa do cabeçalho usa `#E35A00`
(3,7:1, AA para o título de 20pt, que conta como texto grande).

**Verde como positivo.** Antes, acerto e pontos ganhos usavam o acento azul,
a mesma cor de um botão. Com o acento laranja isso ficaria ambíguo, então o
positivo ganhou token próprio, no verde do gramado.

## Consequências

- `TopBar variant="large"` passa a desenhar a faixa laranja, e `Screen brand`
  pinta a área da barra de status para emendar com ela.
- A barra de abas ganhou rótulos traduzidos e um traço laranja na aba ativa.
- `tests/core/theme.test.ts` trava os valores **e** os contrastes mínimos de
  cada par de uso, então uma troca futura de cor que quebre a legibilidade
  falha no teste.
- O ícone do app (`assets/icon.png`, `adaptive-icon.png`) ainda é o
  provisório azul; só a cor de fundo do ícone adaptativo foi trocada.
