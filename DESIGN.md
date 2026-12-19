---
name: FramesUI
description: App desktop de geração de imagem e vídeo por IA em grafite macio; peças com sombra em camadas, lajes de trabalho, campos afundados e um único acento laranja.
colors:
  bg: "#0a0a0c"
  well: "#0c0c0f"
  ambient: "#16161a"
  side-top: "#0e0e11"
  side-bottom: "#0c0c0f"
  s1: "#111114"
  s2: "#1b1b1f"
  s3: "#2a2a30"
  slab-top: "#17171a"
  raised-top: "#303036"
  raised-bottom: "#29292e"
  line: "rgb(255 255 255 / 0.07)"
  text: "#f4f4f6"
  text-2: "#a6a6ae"
  text-3: "#86868f"
  white-top: "#ffffff"
  white-bottom: "#efeff2"
  accent: "#ff6a1a"
  accent-light: "#ff8a3d"
  ok: "#35d07f"
  danger: "#ff7b72"
typography:
  display:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "88px"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.05em"
    fontFeature: "'ss01', 'cv11', 'tnum'"
  display-aside:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.02em"
  hero:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.045em"
  hero-narrow:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "42px"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.045em"
  page-title:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 640
    lineHeight: 1.45
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 640
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 650
    letterSpacing: "-0.02em"
  section:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 640
    letterSpacing: "-0.02em"
  prompt:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "15.5px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'ss01', 'cv11'"
  control:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.45
  label:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.45
  caption:
    fontFamily: "'Geist', 'Segoe UI', system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  glyph: "3px"
  xs: "8px"
  s: "10px"
  m: "14px"
  l: "22px"
  pill: "99px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.white-top}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "9px 30px 9px 26px"
  button-primary-disabled:
    backgroundColor: "{colors.s2}"
    textColor: "{colors.text-3}"
  button-raised:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "9px 18px"
  button-raised-small:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  button-icon:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    width: "42px"
  link:
    textColor: "{colors.text-2}"
    typography: "{typography.label}"
    rounded: "{rounded.s}"
    padding: "4px 2px"
  link-hover:
    textColor: "{colors.text}"
  tabs:
    backgroundColor: "{colors.well}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.m}"
    padding: "4px"
  tabs-thumb:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
    rounded: "{rounded.s}"
    padding: "8px 12px"
  nav-item:
    textColor: "{colors.text-2}"
    typography: "{typography.body}"
    rounded: "{rounded.m}"
    padding: "10px 12px"
  nav-item-current:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
  side-list-item:
    textColor: "{colors.text-2}"
    typography: "{typography.control}"
    rounded: "{rounded.s}"
    padding: "6px 8px"
  queue-readout:
    textColor: "{colors.text-2}"
    typography: "{typography.control}"
  style-card:
    backgroundColor: "{colors.s1}"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.m}"
  model-card:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.m}"
    padding: "8px 14px 8px 8px"
  input-field:
    backgroundColor: "{colors.well}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.s}"
    padding: "11px 12px"
  format-option:
    backgroundColor: "{colors.s2}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.s}"
    padding: "10px 0 8px"
  format-option-selected:
    backgroundColor: "{colors.raised-top}"
    textColor: "{colors.text}"
  composer:
    backgroundColor: "{colors.slab-top}"
    textColor: "{colors.text}"
    rounded: "{rounded.l}"
    padding: "10px"
  composer-field:
    backgroundColor: "{colors.well}"
    textColor: "{colors.text}"
    typography: "{typography.prompt}"
    rounded: "{rounded.m}"
    padding: "14px 16px"
  stage:
    backgroundColor: "{colors.slab-top}"
    rounded: "{rounded.l}"
  panel:
    backgroundColor: "{colors.slab-top}"
    rounded: "{rounded.l}"
    padding: "12px 14px 20px"
  rows:
    backgroundColor: "{colors.slab-top}"
    textColor: "{colors.text}"
    rounded: "{rounded.l}"
    padding: "4px 16px"
  tile:
    backgroundColor: "{colors.slab-top}"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.l}"
    padding: "8px 8px 12px"
  disk-readout:
    backgroundColor: "{colors.slab-top}"
    textColor: "{colors.text-3}"
    typography: "{typography.caption}"
    rounded: "{rounded.m}"
    padding: "12px 14px"
---

# Design System: FramesUI

## Overview

**Desenho de 2026-12-16 (dono, com páginas de referência e a folha de componentes): vale sobre tudo o que vem abaixo.**
- Cores: fundo `#101114`, navegação `#16171B` (lateral e barra do topo), painel `#1C1E23`, divisória `#303239`, secundário `#ACB0BB`, texto `#F5F5F7`, ação `#FF802E`, sucesso `#79DFB4`. Sem degradê nas superfícies: painel liso com fio de 1px da divisória.
- Fonte: Inter (variável, OFL, `assets/fonts/Inter-Variable.woff2`), em todo o texto da interface. A Geist fica só para o texto dos slides do Carrossel.
- Medidas: botão principal de 42px, controles de 38 a 40px; título 30, seção 18, texto e navegação 14, metadados 12; espaços 4/8/12/16/24/32; raios 9/14/16; ícones de 18px com traço de 1,7.
- Botão principal: laranja cheio com texto escuro (`#101114`) e o ícone de brilho ("Gerar imagem"); some a pílula branca. Secundário: fundo da navegação ou transparente com fio da divisória.
- Moldura: a barra do topo cruza a janela, com a marca e o botão de recolher a lateral à esquerda. A lateral agrupa Início, Agente, Carrossel e Fluxos prontos; "Biblioteca" com Histórico, Favoritos, Modelos e Extensões; "Favoritos recentes"; Ajustes e o cartão da placa (nome, ponto de estado, memória de vídeo e barra) no pé. Acabou o rodapé de estado.
- Aba Imagem: painel "Configuração" (Básico/Avançado, Modelo, "+ Comparar modelos", Proporção em teclas com o laranja na escolhida, Resolução, Quantidade, Estilo, Traduzir prompt, "Abrir no editor de fluxo"); "+ Referência" no campo de texto; "Estilos" com imagem larga e o nome embaixo.
- O Agente se chama Cue e tem um mascote feito da marca, que olha, pisca e reage ao que acontece.

**Direção (dono, 2026-12-14): acabamento de app desktop da Apple e da Revolut: botões suaves, sombras macias, mesmo layout. Sem roxo. Substitui o "preto 3D" de 2026-12-10.**

**O que mudou no acabamento, e vale sobre qualquer trecho abaixo que ainda descreva o anterior:**
- O fundo é grafite quase preto (`bg`), não preto puro: em preto puro a sombra não existe.
- Acabou o reflexo de 42% (`--sheen`) e a aresta escura embaixo. O volume vem de uma face quase lisa, um fio de luz no topo e sombra em três camadas (`--raised-shadow`).
- Onde uma peça corre ou o fundo já é escuro (abas, filtros, formatos, busca, seletor de idioma) usa-se o trilho (`--track`, branco a 5%). A cavidade (`--well`) fica para campo dentro de laje.
- Item atual da lateral: véu branco a 8,5%, sem relevo. Filtro escolhido: pílula clara com texto escuro. Formato escolhido: véu laranja a 10% e fio de 1,5px.
- Nada brilha: barras de progresso, GPU pronta e card escolhido não têm halo. Ao passar o mouse, cards sobem 3 ou 4px e a sombra cresce (`--lift-shadow`).
- Botão apertado encolhe para 97%; o hover é um véu de luz de 6% sobre o material (na pílula branca, um véu escuro de 6%), sem filtro.
- A marca é um F laranja (`#ff6200`) em que o braço do meio é um quadro solto (`brand/frames-mark.svg`); no nome, "UI" vai em 380 e `text-2`.
- Peça que muda de lugar desliza com `--glide` (sem passar do ponto): o destaque da lateral, o formato e os seletores são uma peça só, presa ao item escolhido por âncora de CSS (`anchor-name`).
- Ícones da lateral e das abas são desenho próprio (`NavIcon.tsx`, grade de 24, traço de 1,7): cada um faz o gesto do que representa, uma vez, ao passar o mouse ou virar o atual. Os demais ícones seguem na Phosphor.
- Espera: a marca em partículas (`Mark3D.tsx`) responde ao mouse; embaixo, quatro etapas que vêm do motor (Preparar, Carregar, Criar, Finalizar). Só "Criar" tem medida; nas outras corre uma luz.
- A abertura é a vitrine em vídeo (`Showcase.tsx`): título de 34px no canto, crédito com pausa e "Recriar" na base direita, quatro traços de cena no alto.

Este registro descreve a interface construída em `src/renderer`, não um plano. O fundo é preto puro com uma luz ambiente quase imperceptível vinda de cima, e todo o volume é desenhado por luz: cada material tem uma face em degradê, uma aresta iluminada no topo e, nas peças que se apertam, um reflexo que cobre os 42% de cima. São três materiais com papéis fixos. O relevo é a peça mais clara, para o que se aperta ou está ativo. A laje é o plano de trabalho, um grafite baixo onde o conteúdo e os controles ficam apoiados. A cavidade é preto puro afundado, para o que se preenche.

A estrutura é a de um app de criação conhecido: barra lateral de seções, abas de modo no topo, palco e compositor no centro, ajustes à direita e rodapé de estado. A densidade é de ferramenta (corpo de 14px, rótulos de 12.5px). Cor fora do preto e do grafite só aparece em três lugares: o laranja de acento, o verde e o vermelho de status, e as imagens. Toda imagem da interface saiu do próprio motor do FramesUI: as geradas pelo usuário, a arte de abertura (molduras pretas com fio laranja) e as seis capas dos cards de estilo, com origem registrada ao lado dos arquivos. Todo número na tela vem do motor ou do disco.

**Key Characteristics:**
- Preto puro de fundo; três materiais (relevo, laje, cavidade) com luz de cima.
- Um único acento laranja para foco, progresso, opção escolhida e ícone ativo; o que está aceso emite um brilho curto da própria cor.
- Ação principal em pílula branca com volume, uma por tela.
- Geist em todo o texto, pesos de 640 a 680 nos títulos, numerais tabulares em todo dado.
- A peça ativa desliza; as telas se cruzam; nada quica.
- Sem roxo e sem gradiente de duas cores.

## Colors

Oito funções nomeadas, servidas por vinte e um tokens. Os valores normativos estão no frontmatter; aqui fica o papel de cada função.

### Primary
- **Laranja** (`accent`, `accent-light`): o único acento. `accent` é o anel de foco do teclado (2px, afastado 2px), o fio de 1px em volta de campo em foco e de formato selecionado, o anel de 2px do card de estilo escolhido, o trilho preenchido do slider, o ícone do item ativo na lateral, a estrela de favorita, a marca de escolhido no card, o contorno da marca, o cursor e a seleção de texto (a 35%). `accent-light` existe em um lugar só: a ponta inicial do degradê da barra de passos, que vai dele até `accent`. Com alfa, o mesmo laranja faz os brilhos de emissão (ver Elevation & Depth).

### Secondary
- **Branco de volume** (`white-top`, `white-bottom`): degradê vertical de branco a cinza claro, reservado ao que é a ação ou o pegador: a pílula "Gerar" e o polegar do slider, os dois com as mesmas pontas. O texto sobre ele é `bg`.

### Tertiary
- **Ok** (`ok`): "GPU pronta" no rodapé (texto e ponto de 7px aceso) e "Em uso" na lista de modelos.
- **Perigo** (`danger`): texto da mensagem de erro e origem do fundo dela (16% de `danger` misturado em `bg` por `color-mix`).

### Neutral
- **Preto** (`bg`, `well`, `ambient`, `side-top`, `side-bottom`): `bg` é a janela. `ambient` é a luz de teto: um radial de 120% por 60% ancorado acima do topo, de `ambient` a `bg` em 55%. `well` é o fundo das cavidades e tem o valor de `bg`: nada afunda abaixo de preto puro. `side-top` e `side-bottom` são o degradê vertical da lateral; o rodapé usa `side-bottom` liso. Preto com alfa é toda sombra e todo véu.
- **Grafite** (`s1`, `s2`, `s3`, `slab-top`, `raised-top`, `raised-bottom`): `s1` é o fundo sob as imagens (cards de estilo, miniaturas) e a base da laje. `slab-top` é o topo da laje. `s2` é a opção de formato em repouso e a pílula principal desabilitada. `s3` é o trilho vazio do slider e da barra de passos e o polegar da barra de rolagem. `raised-top` e `raised-bottom` são as pontas do degradê do relevo, o grafite mais claro do sistema.
- **Linha** (`line`): branco a 7%. Divisa da lateral, do rodapé e entre linhas de lista (sombra interna de 1px, não borda) e fio em volta de miniaturas. Branco com alfa é também toda aresta de luz e o reflexo (de 4% a 25%, valores em Elevation & Depth), e a 4% é o hover dos itens da lateral.
- **Texto** (`text`, `text-2`, `text-3`): `text` é conteúdo, títulos, item ativo e o contorno da miniatura selecionada. `text-2` é rótulo de campo, item em repouso, parágrafo de apoio e ação em texto. `text-3` é placeholder, dica, metadado, contagem ao lado do título de página, rodapé e rótulo de grupo na lateral.

### Named Rules
**A Regra do Laranja Único.** Há um acento, e ele marca estado: foco, progresso, quanto do controle está preenchido, qual opção está escolhida, qual seção está ativa. Na interface construída ele nunca preenche botão nem pinta texto; pinta ícone, fio e trilho. Roxo está fora por decisão do dono. Exceção aprovada pelo dono (2026-12-16): no Agente, cada ferramenta tem a sua cor no ícone e num véu dela (criar azul `oklch(.80 .085 245)`, mudar verde-água `oklch(.82 .075 190)`, acabamento areia `oklch(.85 .075 90)`, pensar neutro), para dizer de relance o que cada passo faz. Fora desses quadrados de ferramenta, nenhuma outra cor; o estado (rodando, pronto) continua laranja.

**A Regra do Branco Único.** Uma pílula branca por tela: a ação que faz o trabalho acontecer. Enquanto gera, ela dá lugar ao "Cancelar" em relevo escuro.

## Typography

**Display Font:** Geist (variável, 100 a 900; com Segoe UI, system-ui)
**Body Font:** Geist (a mesma família em todo o texto)

**Character:** Uma família só, auto-hospedada em `src/renderer/assets/fonts` sob licença OFL, com as alternativas `ss01` e `cv11` ligadas no corpo inteiro. A hierarquia vem do tamanho, de pesos intermediários que só a fonte variável oferece (640, 650, 680) e de espaçamento negativo que aperta conforme o tamanho cresce.

**Decisão do dono (2026-12-10):** Geist foi escolhida explicitamente pelo dono para todo o texto do FramesUI, no lugar da fonte da plataforma. O aviso de "fonte muito usada" do detector é conhecido e aceito; não é pendência deste sistema.

### Hierarchy
- **Display** (650, 88px, 1, -0.05em, tabular): o passo atual durante a geração. O total ao lado usa **Display-aside** (28px, -0.02em, `text-3`), que também serve "Carregando o modelo" antes do primeiro passo.
- **Hero** (650, 52px, 1, -0.045em, até 14ch, `text-wrap: balance`): o título sobre a arte de abertura. Abaixo de 1240px de largura cai para **Hero-narrow** (42px).
- **Page-title** (640, 32px, -0.035em): título das páginas Histórico, Favoritos e Modelos, com a contagem em 13px `text-3` tabular na mesma linha de base.
- **Headline** (640, 30px, 1.1, -0.02em, `text-wrap: balance`): título dos avisos de estado (motor ligando, motor não ligou, vídeo indisponível), em bloco centralizado de até 30rem.
- **Title** (18px): a marca na lateral (680, -0.03em) e o número de espaço livre em disco (650, -0.02em).
- **Section** (640, 15px, -0.02em): títulos de seção na área de trabalho ("Comece em segundos", "Recentes", "Modelos de imagem", "LoRAs"). O parágrafo sob o título de abertura e o texto dos estados vazios usam 15px em 400.
- **Prompt** (400, 15.5px, 1.5): o texto que o usuário escreve no compositor.
- **Body** (400, 14px, 1.45): padrão. Itens da lateral usam 14px em 500; botões e nomes de modelo, 14px em 600. Abas e seletores segmentados usam 13.5px em 600.
- **Control** (600, 13px): leitura da fila e nome do card de estilo. Em 400: favoritos da lateral, legenda do azulejo, mensagem de erro.
- **Label** (600, 12.5px): rótulos dos campos em `text-2`, botões pequenos e ação em texto. Em 400: metadados do resultado e apoio ao lado de título de seção.
- **Caption** (400, 12px, `text-3`): dicas sob os campos, aviso do compositor, metadados do azulejo, rodapé, rótulo do espaço em disco. Em 600 é o rótulo de grupo na lateral ("Favoritos"). O rótulo numérico das opções de formato usa 11.5px.

Parágrafos de apoio nas páginas ficam limitados a 60ch; texto de estado vazio, a 34ch.

### Named Rules
**A Regra do Numeral Fixo.** Todo número que muda ou se compara (passos, seed, dimensões, segundos, memória, fila, contagens, espaço em disco) usa `font-variant-numeric: tabular-nums`.

**A Regra do Aperto Progressivo.** O espaçamento entre letras fecha com o tamanho: 0 no corpo, -0.02em em seção e aviso, -0.035em no título de página, -0.045em no título de abertura, -0.05em na contagem.

## Layout

Grade fixa que ocupa a janela inteira, sem rolagem de página: três linhas (topo de 56px, área flexível, rodapé de 32px) e três colunas (lateral de 224px, área de trabalho flexível, painel de ajustes de 320px). A lateral ocupa topo e meio; o rodapé atravessa tudo. O painel só existe no modo Imagem; nas outras vistas a área de trabalho toma a largura dele. As medidas de topo, lateral e rodapé são custom properties (`--top`, `--side`, `--foot`) porque o processo principal usa as mesmas para encaixar o modo Fluxo, cujo editor de nós não pertence a este sistema.

A barra superior é a região de arrastar da janela e reserva 156px à direita para os botões nativos; as abas de modo ficam numa pílula no centro da janela (não do cabeçalho), com três colunas iguais de no mínimo 112px; em janela estreita voltam para o lado. A lateral empilha marca, seções, os quatro favoritos mais recentes (quando existem) e o mostrador de disco no pé, e rola por dentro se faltar altura. A área de trabalho rola na vertical, com 16px entre blocos. O palco tem altura `clamp(300px, 50vh, 620px)`; abaixo dele vêm o compositor, os cards de estilo e os Recentes. O painel de ajustes é uma laje com a altura do próprio conteúdo, alinhada ao topo, com 16px de margem à direita, que rola por dentro se passar da altura disponível.

Há três grades de imagem. Cards de estilo: seis colunas iguais em proporção 5:4. Recentes: preenchimento automático com colunas de no mínimo 150px, proporção 4:3. Histórico e Favoritos: azulejos com colunas de no mínimo 280px e 16px de intervalo, cada imagem na proporção real. As duas primeiras usam 10px de intervalo. A lista de modelos tem largura máxima de 720px.

Dois pontos de quebra. Abaixo de 1400px os cards de estilo passam a três colunas em 16:9. Abaixo de 1240px a coluna do painel encolhe para 280px e o título de abertura cai para 42px.

O ritmo de espaçamento é de base 4 (4, 8, 12, 16, 20), em valores literais no CSS. Usos recorrentes: 4 entre itens da lateral e de margem interna dos trilhos; 8 entre rótulo e controle, entre botões do resultado e dentro do azulejo; 12 entre ícone e texto e sob títulos de seção; 16 nas margens e entre blocos da área de trabalho; 20 entre blocos da lateral e entre itens do rodapé. Passos ópticos frequentes e deliberados: 10 de margem interna da laje do compositor e entre cards e miniaturas, 14 entre miniatura e texto em linha de lista, e 22 entre campos do painel. A arte de abertura respira 40px 44px; a barra de passos fica a 28px das laterais e 22px da base do palco.

## Elevation & Depth

O sistema é de relevo por luz. Cada material se define pela face (degradê vertical, mais claro em cima), pelas arestas (fio iluminado no topo, contorno fino em volta) e, no relevo, por um reflexo e uma sombra projetada curta. Toda aresta e todo reflexo é branco com alfa; toda sombra é preto com alfa. Cor em sombra só existe como brilho de emissão: o que está aceso (progresso, estado pronto, opção escolhida, foco do prompt) irradia a própria cor.

### Shadow Vocabulary
- **Relevo** (`--raised` + `--raised-shadow`): face `linear-gradient(180deg, #2c2c33 0%, #17171a 100%)` com `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.2), inset 0 -1px 0 rgb(0 0 0 / 0.6), inset 0 0 0 1px rgb(255 255 255 / 0.06), 0 6px 16px rgb(0 0 0 / 0.5)`: aresta iluminada em cima, aresta escura embaixo, fio de 6% em volta e sombra projetada curta. Sempre com o reflexo por cima da face. Para o que se aperta e para o que está ativo: botões, item atual da lateral, peça deslizante dos seletores, formato selecionado, card do modelo.
- **Reflexo** (`--sheen`: `linear-gradient(180deg, rgb(255 255 255 / 0.1) 0%, rgb(255 255 255 / 0) 42%)`): luz de cima refletida. Vai sobre toda face em relevo (`background: var(--sheen), var(--raised)`) e sobre o vidro dos cards de estilo.
- **Laje** (`--slab` + `--slab-shadow`): face `linear-gradient(180deg, #16161a 0%, #0b0b0d 60%)` com `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.11), inset 0 0 0 1px rgb(255 255 255 / 0.05)`. O plano de trabalho: palco, compositor, painel de ajustes, listas de modelos, azulejos, estados vazios e mostrador de disco. Sem reflexo e sem sombra projetada.
- **Cavidade** (`--well` + `--well-shadow`): fundo `#000000` com `box-shadow: inset 0 2px 4px rgb(0 0 0 / 0.9), inset 0 0 0 1px rgb(255 255 255 / 0.07)`. Para o que se preenche ou onde uma peça corre: campo do prompt, campos e seletor do painel, trilho dos seletores segmentados, aviso de lista vazia dentro do painel. Fica dentro de uma laje; o trilho de abas do topo é a única cavidade direto sobre o fundo.
- **Tecla** (`background: var(--s2)`; `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08)`): a opção de formato em repouso, apoiada na laje.
- **Pílula branca** (`background: linear-gradient(180deg, #ffffff 0%, #d9d9de 100%)`; `box-shadow: inset 0 1px 0 #fff, inset 0 -2px 0 rgb(0 0 0 / 0.14), 0 8px 26px rgb(255 255 255 / 0.12), 0 8px 22px rgb(0 0 0 / 0.6)`): a ação principal. Luz em cima, quina escura de 2px embaixo, halo branco suave e sombra projetada.
- **Polegar do slider** (`background: linear-gradient(180deg, #ffffff, #d9d9de)`; `box-shadow: 0 2px 6px rgb(0 0 0 / 0.7), 0 0 0 3px rgb(255 106 26 / 0.15)`): o mesmo branco de volume em um círculo de 18px, com anel laranja tênue.
- **Card de imagem** (`box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08), 0 10px 24px rgb(0 0 0 / 0.6)`; por cima, vidro com `background: var(--sheen), linear-gradient(0deg, rgb(0 0 0 / 0.85) 0%, transparent 55%)` e `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.25), inset 0 0 0 1px rgb(255 255 255 / 0.08)`): cards de estilo. O véu da base dá leitura ao nome; a aresta de 25% é a mais forte do sistema.
- **Imagem gerada** (`box-shadow: 0 0 0 1px rgb(255 255 255 / 0.08), 0 30px 70px rgb(0 0 0 / 0.8)`): a sombra mais larga, sobre a laje do palco.
- **Fio de imagem pequena** (`box-shadow: 0 0 0 1px var(--line)`, ou branco a 8% sobre relevo): miniaturas de Recentes, de favoritos, de modelo.
- **Fio de foco e de seleção** (`0 0 0 1px var(--accent)`, somado à sombra do material): campo em foco e formato selecionado.
- **Divisa** (`inset -1px 0 0 var(--line)` na lateral, `inset 0 1px 0 var(--line)` no rodapé e entre linhas de lista): separa sem usar borda.

### Brilho de emissão
Sombra sem deslocamento, na cor de quem emite. São cinco, todos em estado aceso:
- **Barra de passos** (`0 0 12px rgb(255 106 26 / 0.8)`), sobre o degradê `linear-gradient(90deg, #ff8a3d, var(--accent))`.
- **Ponto de GPU pronta** (`0 0 8px rgb(53 208 127 / 0.7)`).
- **Card de estilo escolhido** (`0 0 0 2px var(--accent), 0 12px 30px rgb(255 106 26 / 0.18)`).
- **Campo do prompt em foco** (`0 0 24px rgb(255 106 26 / 0.12)`, somado ao fio de foco).
- **Halo da pílula branca** (`0 8px 26px rgb(255 255 255 / 0.12)`).

### Luz ambiente e véus sobre imagem
- **Teto** (`radial-gradient(120% 60% at 50% -10%, #121216 0%, var(--bg) 55%)` no corpo): dá chão e teto ao preto.
- **Arte de abertura no palco**: dois véus de preto, `linear-gradient(90deg, rgb(0 0 0 / 0.85) 0%, transparent 60%)` e `linear-gradient(0deg, rgb(0 0 0 / 0.7) 0%, transparent 50%)`, para o título ler à esquerda e embaixo.
- **Arte de abertura como fundo de estado** (avisos e estados vazios): a mesma imagem a 30% ou 35% de opacidade, recortada por `mask-image: radial-gradient(ellipse at 50% 50%, #000 10%, transparent 70%)` (75% nos estados vazios).
- **Cápsula de vidro escuro** (`background: rgb(0 0 0 / 0.55)`; `backdrop-filter: blur(18px)`; `box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12), inset 0 0 0 1px rgb(255 255 255 / 0.06)`): a única superfície translúcida. Existe para a contagem de passos ler sobre a prévia ao vivo, que é uma imagem que muda a cada passo.

### Named Rules
**A Regra dos Três Materiais.** Relevo para o que se aperta ou está ativo; laje para o plano de trabalho; cavidade para o que se preenche. A ordem de claridade é fixa: relevo acima da laje, laje acima do fundo, cavidade em preto puro.

**A Regra da Luz de Cima.** Aresta clara e reflexo ficam na parte de cima, aresta escura e sombra embaixo; na cavidade, a sombra interna cai do topo; a luz ambiente vem do teto. Nenhuma peça inverte essa direção.

**A Regra do Aceso.** Brilho colorido só sai do que está em estado aceso e na cor desse estado. Peça em repouso não brilha. A única exceção é o botão do Agente na lateral (dono, 2026-12-19): é o diferencial do app e brilha sempre, com uma luz laranja que corre devagar pela borda (5 s por volta) e um halo laranja que respira; com movimento reduzido e na aba Fluxo, a borda fica acesa e parada (qualquer animação constante tirava de 10% a 15% dos quadros do editor de nós no bench).

## Shapes

Cantos generosos em três passos mais a pílula, e dois passos pequenos para objetos pequenos. Grande (22px) para as lajes: palco, compositor, painel, listas, azulejos, estados vazios, avisos e a cápsula da contagem. Médio (14px) para itens da lateral, trilho dos seletores, campo do prompt, cards de estilo, card do modelo, miniaturas de Recentes, imagens dentro de palco e azulejo, e mostrador de disco. Pequeno (10px) para campos, peça deslizante, opções de formato, botão de ícone, favoritos da lateral, miniaturas de modelo e a mensagem de erro. Mínimo (8px) para a miniatura de 34px dos favoritos. Glifo (3px) para o retângulo de proporção nas opções de formato. Pílula (99px) para botões, barra de passos, trilho do slider e polegar da barra de rolagem. Círculo para o ponto de status e o polegar do slider. O raio diminui a cada nível de encaixe.

Não há borda desenhada: contornos são sombras de 1px (`line`, aresta de luz ou `accent`). Ícones são SVG de traço 1.5px com pontas e junções arredondadas, desenhados em caixa de 20 e exibidos em 18px (15px nos botões pequenos, 14px em marcas e setas), na cor do texto. Dois ícones são preenchidos: o de tocar na pílula branca e a estrela de favorita, esta em `accent`. A marca são três quadrados arredondados empilhados em diagonal (26px), os dois de trás em branco a 35% e 65% e o da frente com contorno `accent`.

## Components

Controles com peso físico: o que se aperta tem volume e reflexo, o que se preenche tem fundo, e os dois ficam apoiados em uma laje.

### Buttons
- **Shape:** pílula (99px), 14px em peso 600, ícone à esquerda com 8px de intervalo, texto em uma linha.
- **Alturas:** 40px a ação principal, 36px o botão em relevo, 30px o pequeno, 36×36 o de ícone. A altura é mínima: um rótulo longo quebra em vez de cortar.
- **Primary:** pílula branca (ver Elevation & Depth), texto `bg`, ícone de tocar preenchido, padding 0 28px 0 24px. Hover: véu escuro de 6%. Desabilitada: `s2` liso, texto `text-3`, sem volume nem halo.
- **Em relevo:** relevo com reflexo, texto `text`, padding 0 16px. Hover: véu de luz de 6%. Desabilitado (todo botão, não só o principal): `s2` liso, sem relevo, texto `text-3`. Usada em "Cancelar", "Tentar de novo", "Ir para imagem", "Abrir pasta de modelos".
- **Em relevo, pequena:** o mesmo botão em 12.5px, padding 6px 12px, ícone de 15px a 6px do texto. Ações do resultado ("Favoritar", "Usar seed", "Copiar imagem", "Mostrar na pasta"), "Usar" na lista de modelos, "Abrir pasta" no painel. Quando é um alternador ligado (favorita), o ícone fica preenchido em `accent`.
- **De ícone:** relevo quadrado de 36px com canto de 10px, ao lado de um campo ("Sortear seed"). Tem rótulo acessível e dica.
- **Ação em texto:** sem fundo, 12.5px em 600, `text-2` que passa a `text` no hover. Só "Ver tudo" em Recentes.
- **Hover / Focus:** ao pressionar, os botões encolhem para 97% e a sombra encosta. Foco do teclado com anel `accent` de 2px afastado 2px, em todo elemento focável.

### Chips
- **Interruptor:** liga e desliga uma opção ("Rodar os planos sem perguntar", "Permitir agentes de fora"): trilho de 32×20 em `s3`, polegar branco de 16px que desliza; ligado, trilho em `accent`. O rótulo fica ao lado, em 13px `text-2`.
- **Fila:** à direita da barra superior, uma pílula de 36px sem material: ícone e "Fila" em `text-2` (13px, 600), contagem em `text` tabular; hover e aberta, fundo `s2`. Abre o popover da Fila (380px), onde o Cancelar de cada pedido fica quieto e ganha relevo na linha sob o mouse.

### Cards / Containers
- **Palco:** laje com canto de 22px, conteúdo recortado. Mostra um de três estados: arte de abertura com título, geração em andamento ou resultado.
- **Resultado:** imagem contida no palco, canto de 14px, sombra de imagem gerada. Abaixo, em linha centralizada que quebra se faltar largura: metadados em `text-3` tabular (dimensões, passos, seed, segundos) e os botões pequenos em relevo, com 8px entre eles.
- **Card de estilo:** botão com a capa em tela cheia, canto de 22px, véu na base, nome em 15px 650 no pé. Hover: sobe 3px e a capa amplia 4% em 0.6s, sem reflexo que atravessa. Escolhido: anel `accent` de 2px afastado 2px por um respiro escuro e uma marca de visto em `accent` antes do nome. Desabilitado enquanto gera: 60% de opacidade. Com o campo do prompt vazio, escolher um card preenche um exemplo pronto; o aviso do compositor passa a dizer o que o estilo acrescenta.
- **Miniatura (Recentes):** botão 4:3, canto de 14px, fundo `s1`, fio `line`. Hover sobe 2px. Selecionada: contorno de 2px em `text`, afastado 2px.
- **Azulejo (Histórico e Favoritos):** botão em laje, canto de 22px, padding 8px 8px 12px. Imagem na proporção real com canto de 14px; abaixo, o prompt em 13px cortado em duas linhas e os metadados em 12px `text-3` tabular. Hover sobe 2px.
- **Lista de modelos:** uma laje única (canto de 22px, padding 4px 16px) com linhas de 12px de respiro separadas por divisa `line`. Na página Modelos, cada linha abre com a peça da marca: 40px em relevo, canto de 10px, a marca oficial de quem fez em uma cor (`text`, 20px, por máscara) ou, sem marca, o ícone da categoria em `text-2`; o modelo em uso ganha um fio de `ok` a 45%. Depois, nome em 600 com reticências e os selos: precisão em 11px 600 `text-2` sobre `track`, canto de 6px; versão (Turbo, Destilado) só com fio `line` e texto em `text`. Embaixo, empresa em `text-2` e o resto em `text-3` tabular. À direita, "Em uso" em `ok` com visto ou o botão pequeno "Usar", e "Remover". As categorias são títulos h2 com a contagem e o tamanho em `text-3`; acima delas, a busca e os chips de categoria da galeria de fluxos.
- **Estado vazio:** laje de no mínimo 360px com a arte de abertura esmaecida ao fundo e uma frase centralizada de 15px em `text-2`.
- **Aviso de estado:** bloco centralizado, sem material, com Headline, parágrafo e botão em relevo; nos avisos de espera a arte de abertura esmaecida fica ao fundo.
- **Painel de ajustes:** laje com canto de 22px e padding 12px 14px 20px; dentro, o seletor Básico e Avançado e os campos, com 22px entre eles.
- **Mostrador de disco:** laje com canto de 14px no pé da lateral; rótulo de 12px em `text-3` sobre o número em Title.

### Inputs / Fields
- **Style:** cavidade, canto de 10px, padding 11px 12px, sem borda. Rótulo de 12.5px em 600 acima, com o valor atual em `text` tabular alinhado à direita quando existe; dica de 12px em `text-3` abaixo.
- **Focus:** fio `accent` de 1px somado à sombra da cavidade.
- **Disabled:** 50% de opacidade. O painel trava enquanto gera.
- **Seletor:** a mesma cavidade, com seta própria de 12px em traço 1.5px a 12px da borda direita. A lista aberta (`appearance: base-select`) é um popover: opções de 32px com canto de 10px, véu de 6% no hover e o visto `accent` à direita da escolhida; grupos em 11.5px 600 `text-3` com divisa `line`. Teclado e leitor de tela são os do select nativo.
- **Popover:** Fila e menus ("Mais ações", Ampliar, Retoque) na mesma superfície (`--pop`, grafite um pouco acima da laje, com `--pop-shadow`), canto de 14px e 6px de padding. Abre subindo 4px e aparecendo em 0.2s. O que está rodando na Fila tem um ponto laranja aceso antes do estado; o texto continua `text-2`.
- **Card do modelo:** peça em relevo com reflexo (canto de 14px, padding 8px 14px 8px 8px): miniatura de 48px com canto de 10px, nome em 600 e "Imagem · instalado" em 12px `text-3`, seta à direita. A lista nativa fica invisível por cima do card inteiro, então teclado e leitor de tela funcionam; o foco desenha o anel `accent` em volta do card.
- **Slider:** trilho de 4px em `s3`, preenchido em `accent` até o valor; polegar de branco de volume, 18px, com anel laranja tênue.
- **Campo com ação:** campo e botão de ícone lado a lado, 8px entre eles.
- **Vazio em linha:** cavidade com uma frase em 12px `text-3` e um botão pequeno à direita ("Nenhum LoRA instalado").
- **Compositor:** laje com canto de 22px e 10px de padding. Em cima, o campo do prompt em cavidade (canto de 14px, padding 14px 16px), que em foco recebe o fio `accent` e um brilho laranja tênue; embaixo, sobre a própria laje, uma linha com o aviso em `text-3` (cortado com reticências se faltar espaço) e o botão de ação à direita.

### Navigation
- **Lateral:** fundo em degradê `side-top` a `side-bottom`. Itens em linha, ícone de 18px e rótulo de 14px em 500, canto de 14px, padding 10px 12px, `text-2`. Hover: branco a 4% e `text`. Atual: relevo com reflexo, `text`, ícone em `accent`. "Início" continua atual nos modos Vídeo e Fluxo.
- **Favoritos na lateral:** rótulo de grupo em 12px 600 `text-3`, depois até quatro linhas com miniatura de 34px (canto de 8px, fio `line`) e o prompt em 13px `text-2` cortado com reticências. Hover: branco a 4% e `text`.
- **Seletor segmentado:** cavidade com canto de 14px e 4px de padding, dividida em colunas iguais; uma única peça em relevo com reflexo (canto de 10px) desliza até a opção ativa em 0.45s. Opções em 13.5px 600, padding 8px 12px, `text-2`; a ativa em `text`. Desabilitada: 40% de opacidade. Usos: nível dos ajustes, qualidade e quantidade no painel.
- **Modo no topo (Imagem, Vídeo, Fluxo):** pílula de 40px no centro da janela, trilho com sombra interna, três colunas iguais de no mínimo 112px; a peça em relevo é uma pílula de 32px que desliza até o modo atual em 0.45s e some quando a tela atual não é um modo. Opções em 13.5px 600 com o ícone; hover acende a palavra e um véu de 5%. É uma `tablist`: setas trocam o foco, Enter abre.
- **Rodapé de estado:** faixa de 32px em `side-bottom`, 12px tabular em `text-3`; "GPU pronta" em `ok` com ponto aceso, placa, memória em uso e, à direita, imagens concluídas e versão.

### Agente
- **Conversa:** coluna de leitura. A pessoa em pílula à direita; o agente com avatar de 28px em relevo (um arco laranja gira em volta enquanto ele pensa ou roda), o registro do que fez, a resposta ao vivo e o plano.
- **Ferramenta:** quadrado de 24px com canto de 8px: o ícone da ferramenta em duotone, na cor da família, sobre um véu dela a 14% e um fio dela a 24% (pensar: trilho e fio `line`). No registro, 20px com canto de 6px.
- **Estados do passo:** com o plano esperando o clique, as cores inteiras (é quando a pessoa lê o plano); esperando durante a execução, a 55% e menos saturado; rodando com o ícone respirando e um arco laranja que corre em volta do quadrado; pronto com o selo laranja de visto (13px) no canto de baixo; falhou com o selo vermelho de X, sem tremer. Tudo para com movimento reduzido.
- **Pergunta de volta:** as respostas como botões pequenos logo abaixo da frase; "Tentar de novo" e "Tentar de novo do passo N" no mesmo molde.

### Opções de formato
Cinco botões em grade com 6px de intervalo, cada um com o glifo da proporção (contorno de 1.5px, canto de 3px) sobre o rótulo numérico tabular. Repouso: tecla em `s2` com aresta de luz e `text-2`. Selecionado: relevo com reflexo, `text` e fio `accent` de 1px.

### Geração em andamento (assinatura)
Enquanto gera, o palco mostra a prévia ao vivo da imagem (contida, canto de 14px, 85% de opacidade e saturação a 90%) e, centralizada por cima, a cápsula de vidro escuro com o passo atual em Display de 88px, o total ao lado em 28px `text-3` e, abaixo, "passos" com o tempo decorrido. Cada passo novo entra subindo 6px. Na base do palco, uma barra em pílula de 4px com trilho `s3` e preenchimento em degradê laranja aceso acompanha o avanço. Antes do primeiro passo, o numeral dá lugar a "Carregando o modelo" em 28px.

### Mensagem de erro
Faixa ancorada na base do palco, a 16px das bordas: canto de 10px, padding 10px 14px, texto `danger` de 13px sobre o fundo derivado de `danger`. Texto selecionável.

### Superfícies do navegador
- **Barra de rolagem:** o polegar some até o mouse passar sobre a área que rola; então aparece em `s3`, 4px dentro do trilho de 10px.
Seleção de texto em `accent` a 35%, cursor em `accent`, barra de rolagem de 10px com polegar `s3` em pílula. Texto da interface não é selecionável, exceto mensagens de erro e metadados do resultado.

### Movimento
- **Curva única:** `cubic-bezier(0.16, 1, 0.3, 1)` (token `--ease`), desaceleração longa, sem ultrapassar o alvo.
- **Estado (0.2s a 0.25s):** cor, fundo, sombra, brilho e a pressão dos botões.
- **Troca de tela (0.28s):** View Transitions do navegador ao mudar de seção, abrir um resultado ou voltar ao início; cruzamento simples da área inteira.
- **Elevação de imagem (0.3s a 0.35s):** miniatura e azulejo sobem 2px, card de estilo sobe 3px; a capa do card amplia em 0.6s.
- **Passo (0.35s):** o numeral da contagem entra de 40% de opacidade e 6px abaixo.
- **Progresso (0.4s):** largura da barra de passos.
- **Peça deslizante (0.45s):** a peça em relevo dos seletores segmentados.
- **Revelação (0.7s na imagem gerada, 1s na arte de abertura):** a imagem entra saindo de desfoque de 14px e escala 1.015.
- **Movimento reduzido:** com `prefers-reduced-motion`, animações e transições são desligadas e a troca de tela acontece sem transição.

## Do's and Don'ts

### Do:
- **Do** usar `--raised` com `--raised-shadow` e `--sheen` no que se aperta ou está ativo, `--slab` com `--slab-shadow` no plano de trabalho, e `--well` com `--well-shadow` no que se preenche.
- **Do** apoiar cavidades e peças em relevo em uma laje; a cavidade é preto puro e precisa de algo mais claro em volta para aparecer.
- **Do** manter aresta de luz e reflexo em cima e a aresta escura embaixo em toda peça.
- **Do** escrever sombra como preto com alfa e luz como branco com alfa, reaproveitando os valores listados em Elevation & Depth.
- **Do** reduzir o raio a cada nível de encaixe: 22px na laje, 14px ou 10px no que está dentro, 8px em miniatura pequena.
- **Do** manter uma única pílula branca por tela, na ação principal.
- **Do** usar `accent` para foco, progresso, preenchimento de controle, opção escolhida e ícone do item ativo.
- **Do** usar um seletor segmentado com peça deslizante para escolha entre duas a quatro opções curtas.
- **Do** deixar sem material o que só se lê (fila, rodapé, metadados).
- **Do** usar imagens geradas pelo motor do FramesUI como capa e arte, com a origem registrada em JSON ao lado do arquivo.
- **Do** usar `tabular-nums` em todo número que atualiza ou se compara.
- **Do** usar a curva `--ease` em todo movimento e desligar tudo em `prefers-reduced-motion`.
- **Do** desenhar contorno e divisa com sombra de 1px (`line` ou `accent`), como o resto do sistema.
- **Do** derivar tons de status dos tokens (`color-mix` com `bg`) em vez de escrever um hex novo.
- **Do** mostrar só números reais, vindos do motor ou do disco.

### Don't:
- **Don't** usar roxo nem gradiente de duas cores; o único degradê colorido é o laranja sobre laranja da barra de passos.
- **Don't** introduzir um segundo acento; laranja, `ok` e `danger` são toda a cor da interface.
- **Don't** usar `accent` como fundo de botão ou cor de texto.
- **Don't** dar brilho colorido a peça em repouso; brilho é de estado aceso e na cor do estado. A exceção é só o botão do Agente na lateral.
- **Don't** usar superfície translúcida com desfoque fora de texto sobre imagem ao vivo; painéis, cards e barras são opacos.
- **Don't** inverter a luz (aresta clara embaixo, escura em cima) nem dar relevo ao que se preenche.
- **Don't** usar curva com quique ou que ultrapasse o alvo.
- **Don't** trocar a família tipográfica nem misturar uma segunda; Geist é decisão do dono.
