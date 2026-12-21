# Studio beta: o Cinema no nível de estúdio

Plano de 2026-12-21, noite. Branch `nvidia/studio-cinema`, sobre os Elementos da 9070 (`amd/studio-elements`, 9a71963).

## O que veio do Higgsfield Cinema Studio
Ideias de interação, não a cara: a marca, as cores e os textos continuam os do FramesUI.

Visto em higgsfield.ai/generate em 2026-12-21:
- **Vitrine.** Pôsteres em leque no topo, com o do meio maior e tocando vídeo. Embaixo, um título grande em letra condensada.
- **Barra de criação única.** O pedido fica no meio e o botão de gerar é grande, à direita. Em cima, fichas com miniatura e valor: Referências, Câmera, Paleta, Luz, cada uma mostrando "Auto" até a pessoa escolher.
- **Câmera.** Os movimentos aparecem numa grade de vídeos curtos, que tocam sozinhos: o mesmo assunto, cada um com um movimento. A pessoa escolhe vendo o movimento, não lendo o nome.
- **Paleta.** Uma grade de quadros, cada um com a faixa de cores embaixo e um nome de "look".
- **Elementos.** O @ chama personagens e lugares na barra. Nós já temos isso.

## O que entra no FramesUI

### 1. Entrada do Studio (`Studio.tsx`)
- **Vitrine em leque.** As cenas da vitrine tocam o tempo todo, mudas e em loop, com a do meio maior. Elas param:
  - quando saem da tela (`IntersectionObserver`);
  - quando a janela some;
  - com movimento reduzido, quando só fica a imagem.
- **Título.** Grande, em Anton, com a frase do Studio.
- **Barra de criação do Cinema** já na entrada: escrever a ideia ali abre o Cinema com ela, sem passar por outra tela.
- **Cartões dos studios** com vídeo tocando sempre, não só com o mouse em cima. Anime, Drama curto e Anúncio ganham vídeo feito no app, do quadro de cada um.

### 2. Começo do Cinema (a ideia)
A barra de criação passa a ter fichas com miniatura:
- **Formato** (9:16 ou 16:9), com o desenho do quadro.
- **Duração.**
- **Look** (novo): visuais prontos, cada um com um quadro de exemplo feito no app e a faixa de cores tirada do próprio quadro.
  - Na tela: grade com nome, para escolher.
  - "Auto" deixa o look que o roteiro escreve.
  - Escolhido, o look troca o `look` do roteiro antes do elenco, e o texto vai em inglês, como o do modelo.
- **Elementos**, com o @, como já é hoje.

O botão principal é grande e laranja: "Escrever o roteiro".

### 3. Mesa do filme
- **Câmera.** O `<select>` vira um seletor em grade com o vídeo de cada movimento do nosso motor:
  - são 10 clipes do Wan 2.2 5B, o mesmo modelo dos planos, todos com a mesma cena;
  - mostram o que o nosso modelo faz de verdade.
- **Enquadramento.** O `<select>` vira uma grade com 5 quadros de exemplo (geral, médio, close, close extremo, sobre o ombro), com o mesmo personagem.
- **Cartões dos planos.** O vídeo toca sozinho quando o cartão está na tela (mudo e em loop), não só com o mouse em cima, e para fora da tela.
- **Filme pronto.** Ganha uma tela de estreia: o título em Anton, o filme grande com faixas pretas, a duração e os planos.

### 4. Recursos visuais
- **Arquivos.** Tudo é gerado no próprio app, sem som, com a origem em `assets/studio/origem.json` (modelo, seed, pedido e data), como a vitrine.
- **Tamanho.** Clipes de câmera pequenos (cerca de 150 KB, 3 s, 360 px de largura); cartões perto de 600 KB.
- **Revisão.** Cada clipe é conferido olhando os quadros antes de entrar: movimento errado não entra, ou entra com o nome do que o modelo faz.

## Provas
- **Testes puros** (`test/director.test.mjs`):
  - o look escolhido troca o `look` do plano e invalida as folhas;
  - "Auto" não toca no plano;
  - os 10 movimentos e os 5 enquadramentos têm recurso.
- **No app real:**
  - `npm run verify:director -- --entry`, com a entrada nova (vídeos tocando, barra de criação, ideia indo ao Cinema), o look e os seletores de câmera e enquadramento;
  - prints em `.verify/`.
- **Idiomas.** `npm run verify:lang` para os textos novos nos 8 idiomas: nada cortado nem quebrado.
- **Eval do diretor.** `npm run eval:director -- --only plans` continua em 85% ou mais.
- **Leveza.** Com a entrada aberta e os vídeos tocando, o uso de CPU fica perto do da vitrine do Início, e nenhum vídeo toca fora da tela.
- **Projeto.** `npm test` e `npm run typecheck`.
- **Revisão.** Revisão de bugs no diff antes de pedir push.

## Ordem da noite
1. Filme do `eval:director` na 5070 Ti, que é o pedido da 9070.
2. Código da interface (entrada, barra, look, seletores, mesa), sem placa.
3. Recursos visuais na placa: looks, enquadramentos, movimentos e vídeos dos cartões.
4. Provas, idiomas, guia (`site/guide/director.md`), READMEs, CLAUDE.md.
5. Revisão e relatório. Push e PR só com o sim do Josh.

## O toque do Higgsfield (estudo de 2026-12-21, lido nas classes da página)

O que muda com o mouse e o clique em higgsfield.ai/cinema-studio, tirado das classes Tailwind de cada peça (a folha de estilo deles vem de outro domínio e não se lê):

- **Fichas da barra** (Film setup, Camera): dois desenhos, um parado e um animado; o animado aparece com o mouse em cima ou com a ficha ativa (`group-hover:block`). Fundo de 5% para 8% de branco em 150 ms, e o clique encolhe a 96% (`active:scale-96`).
- **Gerar**: escurece a 90% com o mouse e a 80% no clique (`brightness`, 200 ms).
- **Grade de movimentos de câmera**: 33 vídeos com `preload="none"` e quadro parado; só os 8 à vista tocam. Com o mouse, a borda acende (branco 15%) e aparece uma pílula "Put on prompt" embaixo (`opacity` 0 a 1).
- **Vitrine**: só a do meio toca; as de lado ficam paradas, a 72% do tamanho e a 64% de distância, e as de fora da vista somem (`opacity: 0`). Na do meio, o mouse escurece 30% e mostra "Explore", que cresce de 95% a 100% em 180 ms com `cubic-bezier(0.23, 1, 0.32, 1)`.
- **Janelas**: entram e saem esmaecendo (`animate-fade-in`).

No FramesUI, com a nossa cara (laranja, não o verde deles): a ficha da Câmera toca o vídeo do movimento com o mouse em cima e volta ao começo quando ele sai; todo quadro da grade mostra "Usar" com o mouse; só a cena do meio da vitrine toca, e a de lado acende com o mouse e vem para o meio no clique; o que se clica (fichas, quadros, cartões, Escrever o roteiro) encolhe a 96%. Sem "Explore" na vitrine: as cenas dela não abrem nada, e botão sem destino seria mentira. Tudo provado no `verify:director -- --entry` com o mouse de verdade (CDP).
