# Frames

App desktop (Electron) de geração de imagem e vídeo. Código aberto, GPL-3.0.

## Arquitetura

- **Motor**: ComfyUI intacto, usado como dependência (não é fork). Fica fora do repositório, na pasta de dados (`FRAMES_HOME`, ou `Frames` no disco com mais espaço; neste PC, `D:\Frames`). A versão é fixada em `ENGINE_TAG` (`src/engine/install.mjs`).
- **Casca**: Electron. O processo principal instala e liga o motor só em 127.0.0.1, numa porta livre, e fala com ele pela API HTTP/WebSocket (`src/engine/`).
- **Interface**: própria do Frames (React + Vite em `src/renderer`). Lateral com Início, Histórico, Favoritos e Modelos; abas Imagem, Vídeo e Fluxo.
- **Editor de nós (aba Fluxo)**: próprio, em `src/renderer/flow/`, sobre o React Flow (MIT). O catálogo vem do `/object_info` do motor; a conversão editor <-> pedido do motor é pura e testada em `graph.mjs`. O motor só executa: a interface web dele não aparece em lugar nenhum.
- Imagens geradas são servidas ao renderer por `frames://output/<arquivo>`; o histórico fica em `<FRAMES_HOME>/data/frames-history.json`, sem limite de itens (`src/engine/history.mjs`: gravação que não estraga o arquivo e a volta do que o limite antigo de 500 cortou). A interface recebe as entradas sem o pedido ao motor (`forScreen`); Histórico e Favoritos (`Gallery.tsx`) entram aos poucos conforme a rolagem.
- **Abrir e salvar fluxos** (`src/renderer/flow/import.mjs`): abre o formato do Frames (`.frames`), o `.json` do editor do ComfyUI (subgrafos viram nós normais; Reroute, PrimitiveNode, notas e nós desligados são resolvidos) e o pedido de API, inclusive dentro de uma imagem `.png`. Os testes usam modelos reais do motor em `test/fixtures/comfy`.
- A ponte do preload é `window.api` (`window.frames` é propriedade nativa do navegador).
- **Idiomas** (`src/i18n.mjs`, `src/locales/*.json`): o texto no código é em inglês e é a chave da tradução: `tr('Cancel')`, `trn(n, um, vários)` para contagem (`{0}` é o número) e `msg()` em constante fora de função, traduzida com `tr()` onde aparece. O processo principal decide o idioma (Ajustes ou, em "auto", o do Windows; `FRAMES_LANG` força nas provas) e a interface pergunta no preload. Número na tela passa por `num()`. Título e descrição de fluxo pronto vêm do índice do motor em cada idioma; nome de modelo e categoria, sempre do índice em inglês. Log e diagnóstico ficam só em inglês.
- Marca: o usuário não deve ver o nome ComfyUI no app. Textos vindos do motor passam por `rebrand` (`graph.mjs`). A atribuição exigida pela GPL-3 fica em `NOTICE.md`.
- Instalação do motor sem depender do PC: sem git baixa o zip da versão fixada; sem uv baixa o uv oficial para `<FRAMES_HOME>/tools` (`src/engine/install.mjs`).
- Nunca editar arquivos dentro de `<FRAMES_HOME>/engine`: atualizar o motor é trocar a tag.
- **Modelos atuais na aba Imagem** (`src/engine/image.mjs`): o pedido sai de um fluxo pronto do motor (lista curada `IMAGE_TEMPLATES`), trocando só texto, tamanho, lote, seed e imagem de entrada. Vídeo segue o mesmo molde (`video.mjs`).
- **Modo App** (`src/engine/app.mjs`): qualquer fluxo pronto vira controles simples (descrição, evitar, imagens de entrada, formato, duração, seed) nas abas Imagem/Vídeo; os nós ficam a um clique ("Ver nós"). Fluxo que reescreve a descrição com outro modelo tem essa chave desligada: vale o texto do usuário. Fluxo cujo resultado o modo simples ainda não mostra (áudio, 3D, texto) ou que recebe vídeo abre direto nos nós, com o motivo. A galeria agrupa por objetivo (`objective`) e mostra se cabe na placa (`src/renderer/fit.ts`).
- **Extensões** (`src/engine/extensions.mjs`, lista em `extensions.json`): só as da lista curada, cada uma num commit revisado e com impressão digital (sha256 do código) calculada pelo Frames. O motor sempre liga com `--disable-all-custom-nodes` e libera só as ligadas cuja impressão bate. Bibliotecas instaladas com PyTorch/ROCm/AMD/NVIDIA/numpy travados; foto das bibliotecas (`data/extensions/base.txt`) para remover voltando ao que era; modo seguro tenta sem a última e sem nenhuma. Não usa o ComfyUI-Manager (ele instala qualquer biblioteca no Python do motor). Extensão nova na lista: revisar o código do commit, rodar `packDigest` nele e conferir as dependências.
- **Primeira abertura** (`checkSetup`/`preflight` em `install.mjs`): antes de baixar, confere espaço (`NEED_GB`) e placa (NVIDIA, ou AMD RX 7000/9000). Falta de espaço para; placa sem suporte deixa "Instalar mesmo assim". A instalação mostra 4 passos.
- **Diagnóstico** (`src/engine/diagnostics.mjs`): log local em `<FRAMES_HOME>/data/logs/frames.log` (1 MB + `.1`), com os erros de todo `handle`. "Copiar diagnóstico" em Ajustes tira a pasta e o nome do usuário; nada é enviado.
- **Atualização automática** (`electron-updater`, só no app instalado): lê as versões **publicadas** do GitHub (`build.publish`), procura ao abrir e a cada 4 horas, baixa em segundo plano e instala ao reiniciar. Rascunho não chega a ninguém. Os dados ficam em `FRAMES_HOME`, fora da pasta do app.
- **Modo de memória** (`memoryMode`/`memoryArgs` em `run.mjs`): Automático, Economia (pesos fp8) ou Máxima qualidade; guardado em `<FRAMES_HOME>/data/frames-settings.json` com a placa e a VRAM vistas por último. Trocar o modo religa o motor. Placa AMD ganha folga (`--vram-headroom`, metade da placa até 8 GB): o motor não enxerga a memória que outros programas usam. Também na AMD, `startEngine` liga a biblioteca de convoluções dela (`COMFYUI_ENABLE_MIOPEN`): sem ela, montar vídeo do LTX derruba o motor.
- **Motor que dorme** (`main.mjs`): 10 minutos sem pedido da interface e o processo do motor fecha, devolvendo a memória; o próximo `boot()` liga de novo. Todo `handle` em andamento segura o motor ligado, menos `frames:status` (rodapé). Canal novo que precisa do motor chama `await boot()` antes de usar `engine`.
- **Fila** (`handleCreate` em `main.mjs`, `src/renderer/queue.ts`): nas abas Imagem e Vídeo cada pedido tem um id da interface e quem enfileira é o motor. O andamento vem em `frames:run` com esse id; canal novo de geração usa `handleCreate` e entrega o grafo com o `run` que ele recebe. O tempo do resultado conta só enquanto roda, sem a espera.
- **Ampliar** (`src/engine/upscale.mjs`, `src/renderer/Upscale.tsx`): SeedVR2 3B, baixado na primeira vez pelo fluxo pronto do motor; 4x são dois passos de 2x. O resultado entra no histórico com `tool` e a original em `startImage`: sem variação nem configurações, e a miniatura usa a original (a ampliada tem dezenas de megapixels).
- **Editar** (`src/engine/edit.mjs`, `src/renderer/Editor.tsx`, `frames:edit`): FLUX.2 Klein 4B (Apache-2.0: modelo de ferramenta precisa permitir uso comercial), com o modelo de texto que já veio com o Z-Image (`editFiles`). Com pintura, o modelo recebe o recorte em volta dela e a pintura como segunda imagem, e só mexe numa folga em volta dela (`roomAround`); sem pintura, a imagem toda. A edição é livre e `findEdit` (no processo principal) cola na original só o que mudou encostado na pintura, com a cor acertada na emenda. O porquê de cada escolha está no topo de `edit.mjs`. Mexeu no método: rodar casos de pôr, tirar, trocar, texto, rosto e roupa, com várias seeds, antes de aceitar.
- **Remover fundo** (`src/engine/cutout.mjs`): BiRefNet, baixado na primeira vez; o resultado é um PNG transparente com `tool: 'cutout'`. Ferramenta nova segue o mesmo caminho: `toolInfo`, `toolSource` e `keepToolResult` em `main.mjs`, `useTool` em `App.tsx`.
- **Primeira imagem** (`starterOf` em `fit.ts`, bloco `.starter`): sem nenhum modelo de imagem no PC, o Início indica um que cabe na placa; um clique baixa e gera. Foto arrastada ou colada (`takePhoto` em `App.tsx`) abre no palco, vira o primeiro quadro do vídeo ou entra no fluxo aberto.
- **Aviso de pronto** (`notifyDone` em `main.mjs`): com a janela fora de foco, um aviso por fila, mais o ícone piscando na barra de tarefas (quem desligou as notificações do Windows só vê este). Um Frames só por perfil (`requestSingleInstanceLock`); as provas usam perfil próprio (`PROFILE` em `cdp.mjs`).
- **Pedido em qualquer língua** (`src/engine/translate.mjs`, `toEnglish` em `main.mjs`): texto que não está em inglês é traduzido pelo motor, com o melhor modelo de texto já instalado (`TRANSLATORS`), antes de montar o pedido; o que está entre aspas fica como foi escrito e chinês vai direto nos modelos que leem chinês (`readsChinese`). A entrada do histórico guarda o original em `prompt` e o enviado em `english`. O estilo vai separado (`add`), sempre em inglês. Sem tradutor, resposta que não serve ou erro: vai o texto original. Canal novo que recebe texto do usuário usa o `english` do `handleCreate`.
- **Versão certa do modelo** (`rightVersions` em `image.mjs`): modelo com versão inteira e compacta aparece na aba Imagem só na versão certa para a placa; par novo entra em `COMPACT`.

## Comandos

- `npm start`: abre o app.
- `npm run engine:install`: instala o motor (pode rodar de novo; retoma do que faltou).
- `npm test` e `npm run typecheck`: checks do projeto.
- `npm run icons`: gera `build/icon.ico`, `build/icon.png` e a marca a partir de `brand/*.svg`.
- `npm run dist`: gera o instalador do Windows em `release/` (NSIS, sem assinatura digital); não publica nada.
- `npm run release`: da main limpa e igual ao GitHub, gera o instalador e cria a versão no GitHub **como rascunho** (`--dry` só confere). Suba a versão antes: `npm version 0.2.0 --no-git-tag-version`, commit e push. Publicar o rascunho é decisão do dono, depois de testar o instalador.
- `npm run verify`: abre o app real, gera imagens e salva prints em `.verify/`. Mudança visual só está pronta com esses prints.
- `npm run verify:ext`: prova das extensões no app real (instala a KJNodes, executa um nó, desliga, liga e remove conferindo as bibliotecas). Mexe no motor de verdade.
- `npm run verify:lang`: passa pelos 8 idiomas no app real e acusa texto cortado, botão quebrado em duas linhas e idioma que não pegou.
- `npm run verify:first`: prova numa pasta de dados à parte (`<FRAMES_HOME>-verify`, apagada no fim) o histórico grande, a busca, a foto arrastada e colada, a primeira imagem com um clique, o aviso de pronto e a segunda abertura.
- `npm run verify:sleep`: prova do motor que dorme (espera curta, processo fechado, volta ao gerar).
- `npm run bench`: mede a leveza do editor de nós com um fluxo de 315 nós (abrir, arrastar, zoom, digitar e arrastar enquanto gera). Rodar antes e depois de mexer no editor; travada ou lentidão é bug.

O GitHub roda typecheck, testes e build em todo PR e na main (`.github/workflows/ci.yml`); na main, gera também o instalador como anexo da execução, sem publicar. As provas no app (`verify*`) precisam de placa de vídeo e só rodam no PC.

## Regras

- Texto novo da interface: em inglês no código, com a tradução nos 7 arquivos de `src/locales` (o teste acusa o que faltar). README em inglês (`README.md`) e português (`README.pt-BR.md`): mudou um, muda o outro. Título de PR em inglês: é ele que vira a nota da versão.
- Todo número na tela vem do motor ou do disco. Nada decorativo ou inventado.
- `scripts/verify.mjs` precisa falhar quando um seletor some: uma checagem que não acha o elemento não pode passar em silêncio.
- Testado em RX 9070 e RTX 5070 Ti (16 GB, 2026-12-14: instalação, imagem, tradução, Ampliar, Remover fundo e motor que dorme; vídeo só na AMD).
- Suporte a placa NVIDIA e AMD é requisito: a escolha do PyTorch por placa mora em `torchArgs` e tem teste.
- Armadilhas conhecidas: `.claude/footguns.md`.
