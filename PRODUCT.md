# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Electron (casca desktop) + React + Vite na interface, escolhido pelo Josh em 2026-12-10. Motor: ComfyUI em Python, rodando como processo local.

## Users

Dois públicos, com o simples em primeiro lugar (confirmado pelo Josh):

- Criadores que querem gerar imagem e vídeo bons sem entender de nós, modelos ou memória de vídeo.
- Criadores avançados, incluindo o próprio Josh, que já usam ComfyUI e querem o mesmo poder a um clique.

Usam no próprio computador, com placas de vídeo que vão de 4 GB a 16 GB ou mais, NVIDIA ou AMD.

## Product Purpose

FramesUI é um app desktop de geração de imagem e vídeo por IA que roda no computador do usuário. Existe para entregar o poder do ComfyUI sem a montagem manual: instala o motor sozinho, reconhece a placa e oferece blocos prontos de alto nível. Sucesso é o usuário abrir o app e gerar, em qualquer placa NVIDIA ou AMD, sem configurar nada.

## Positioning

- Funciona bem em placas menores: escolhe a configuração e a versão de modelo que cabem na placa.
- Blocos de alto nível bem feitos, em vez de dezenas de nós soltos.
- Código aberto (GPL-3.0), com o motor do ComfyUI intacto por baixo.

## Operating Context

- A primeira tela faz imagem e vídeo no mesmo lugar (confirmado pelo Josh).
- Gerações levam de segundos a minutos; o usuário acompanha o progresso e revê resultados anteriores.
- Modelos são arquivos de vários GB guardados no disco do usuário.
- A interface original do ComfyUI fica disponível como "modo avançado" até o FramesUI ter seu próprio canvas de nós.

## Capabilities and Constraints

- Hoje: instala o motor, detecta a placa, gera imagem com modelos do tipo checkpoint (SD 1.5, SDXL). Verificado numa AMD RX 9070.
- Formato de arquivo próprio do FramesUI (planejado; ainda não definido).
- Canvas de nós próprio (planejado, por último).
- Venda de acesso a modelos de ponta por API (planejado; preço, login e pagamento não definidos).
- Geração de vídeo: decidida como parte da primeira tela, ainda não implementada.

## Brand Commitments

- Nome: FramesUI.
- Direção visual (decidida pelo Josh em 2026-12-10): a estrutura da referência que ele enviou (lateral de seções, abas Imagem/Vídeo/Fluxo, palco e compositor, painel Básico/Avançado, rodapé de estado), em preto 3D estilizado no nível da Revolut. Sem roxo. Um acento só (laranja).
- Só dado real na interface: nenhum número, modelo ou métrica inventados.
- Marca: as três molduras empilhadas desenhadas na lateral (provisória; não há logo oficial).
- Interface em 8 idiomas, com o inglês como principal (decidido pelo Josh em 2026-12-14).

## Evidence on Hand

- Imagem real gerada pelo motor do FramesUI: `.verify/motor-teste.png`.
- Artes da vitrine de abertura e dos cards de estilo geradas pelo próprio motor (Z-Image-Turbo Int8): `src/renderer/assets/vitrine/` e `src/renderer/assets/styles/` (origem em `origem.json` de cada pasta).
- Não há logo oficial, depoimentos, números de uso nem preços. Não inventar.

## Product Principles

1. Simples primeiro, poder a um clique.
2. Qualquer placa: a limitação do hardware é problema do FramesUI, não do usuário.
3. O motor fica intacto; o valor do FramesUI está por cima dele.
4. Dizer a verdade sobre tempo, memória e erro, em linguagem clara.
