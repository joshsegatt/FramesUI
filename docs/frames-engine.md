# Frames Engine: plano

Status: aprovado pelo dono em 2026-12-18. **Fases 1 e 2 feitas** no repositório [joshsegatt/frames-engine](https://github.com/joshsegatt/frames-engine): os ramos `upstream` (ComfyUI v0.48.0) e `main`, o CI, o teste de igualdade (9 casos iguais pixel a pixel) e as mudanças mínimas na base (sem a interface web e a documentação embutida, a versão do Frames Engine 1.0.0 no log e no `/system_stats`, e `tools/frames/sync.py`, provado trazendo a v0.49.3 numa cópia descartável). Testes de engenharia da fase 2: a igualdade na configuração real (motor sem a interface e a documentação), um controle negativo (escurecer a imagem em 0,1% é pego), todas as rotas do servidor comparadas com o ComfyUI (`tools/frames/routes.py`, 62 rotas, 2 diferenças esperadas), e testes de unidade da página, das dependências, da versão e das falhas do `sync.py`, cada um conferido desfazendo a mudança que cobre. **Fase 3 feita** (branch `nvidia/frames-engine-fase-3`, tag `v1.0.0` do Frames Engine): o app aceita os dois motores (`ENGINES` em `src/engine/install.mjs`, pasta `engine-frames`, chave `FRAMES_ENGINE=frames`), cada motor com a sua foto das bibliotecas das extensões e o registro de quais extensões estão no Python dele (`base.libs`). Com a chave ligada, na RTX 5070 Ti em 2026-12-19: `verify`, `verify:lang`, `verify:first`, `verify:sleep`, `verify:cli`, `verify:mcp`, `verify:agent`, `verify:carousel` e `verify:light` passam; `eval:image` dá 4,62 com as 120 imagens iguais byte a byte às do ComfyUI; `eval:agent` dá os mesmos 90/93/90/85%; `eval:carousel` dá 100% dos planos, 10 de 12 iguais (os 2 panoramas mudam a cada rodada também no ComfyUI). O motor liga em 5 a 8 s, como o ComfyUI. Sem a chave, `verify` continua passando no ComfyUI. Não rodou: `verify:ext` (pede a KJNodes fora do PC, e ela está instalada) e a prova na RX 9070 (fase 5). **Fase 4 feita** (branch `nvidia/frames-engine-fase-4`, Frames Engine 1.1.0 e 1.1.1): `frames_nodes/` com Save GIF (`FramesSaveGIF`, o GIF do app byte a byte; desde a 1.1.1, com o LZW do Pillow, que dá os mesmos bytes umas 15 vezes mais rápido), Layer on Every Frame (`FramesLayerOnFrames`) e Crop by Numbers (`FramesCrop`), carregados por `init_frames_nodes` no `nodes.py` (11 linhas); o app usa cada um quando o catálogo do motor tem (`src/engine/framesnodes.mjs`). Medido no motor de verdade, com o mesmo vídeo LTX de 121 quadros: o GIF sai igual byte a byte nos três tamanhos e mais rápido (o grande, 4,0 s contra uns 6,9 s do caminho antigo, motor e app somados); a camada do texto dá os mesmos pixels nos 121 quadros com o pico de memória do motor em 3,7 GB contra 9,2 GB; o recorte dá os mesmos pixels. O teste de igualdade continua 9 de 9. `verify`, `verify:first`, `verify:carousel` e `verify:agent` passam no Frames Engine e no ComfyUI (o `verify:agent` só no Frames Engine), e as provas conferem o nó de cada motor (sem os nós no Frames Engine, a do GIF falha). **Fase 5 feita** (branch `nvidia/frames-engine-fase-5`): o Frames Engine é o padrão. `engineKind` decide uma vez por processo: a chave `FRAMES_ENGINE` ou, sem ela, o disco (PC novo vai direto ao Frames Engine; quem tem o ComfyUI de antes fica nele, sem atualizá-lo, enquanto o Frames Engine instala ao lado do zip, sem tela, e liga na abertura seguinte; o Frames Engine que não liga na troca grava `engine-frames.switch-failed` e o app reabre sozinho no ComfyUI até sair outra versão). `verify:switch` prova isso no app de verdade numa pasta montada como a de uma instalação 0.10.0 (o ComfyUI v0.48.0, histórico, ajustes e modelos deste PC): gera no ComfyUI enquanto o Frames Engine instala ao lado, a abertura seguinte liga nele com as imagens e os ajustes de antes e gera com o mesmo modelo, e com o Frames Engine quebrado o app reabre no ComfyUI, não tenta de novo e volta ao Frames Engine quando a marca sai. Controles negativos: 7 nos testes e 2 no app (sem a instalação ao lado, sem a volta ao ComfyUI), todos pegos. Prova na RX 9070 feita em 2026-12-19: `verify:switch` no código e no app empacotado (`FRAMES_APP`), a troca real em `D:\Frames` (o Frames Engine pronto ao lado em 22 s, nenhuma das 91 imagens do Histórico perdida), `verify:amd` 16 de 17 (o `eval:agent` passa do tempo nos dois motores, 2,8 s por plano na placa), `eval:image` 4,64 contra 4,67 e a igualdade do motor no mesmo ruído que o ComfyUI tem nesta placa, e os testes do motor. Dela saíram três correções: a foto das bibliotecas do motor ativo no `verify:ext`, a instalação ao lado só com `NEED_GB` livres no disco e a volta ao ComfyUI só antes de o Frames Engine ligar no processo (`switchBack`). A atualização de verdade foi provada na RX 9070 em 2026-12-20, com o app instalado: a 0.10.0 (o instalador publicado, sha512 conferido) numa pasta de dados só com o ComfyUI v0.48.0, 5 imagens e os ajustes deste PC gerou, o atualizador baixou a 0.12.0 publicada e mostrou "Reiniciar e atualizar", ao fechar o instalador trocou a versão, a 0.12.0 abriu no ComfyUI de reserva e gerou enquanto o Frames Engine v1.1.1 instalava ao lado, e a abertura seguinte ligou no Frames Engine com as 7 imagens, os 12 ajustes iguais e o mesmo modelo (Anima Base v1), em 3 minutos no total. Falta só apagar o ComfyUI de reserva numa versão seguinte. **Fase 6 feita** em 2026-12-20, com os textos aprovados pelo dono: no `frames-engine`, o README com o FramesUI 0.12.0, o CONTRIBUTING próprio em `.github/` (o do ComfyUI fica na raiz sem mudança, para as versões deles entrarem sem conflito), os modelos de issue e de PR, o `ROADMAP.md`, o Discussions ligado e as páginas de versão da v1.0.0, v1.1.0 e v1.1.1; a página Frames Engine no site do framesui.org (`framesUIweb`) e na documentação do app (`site/guide/frames-engine.md`).

## O que é

O **Frames Engine** é o motor oficial do FramesUI, no repositório público `joshsegatt/frames-engine` (GPL-3). Ele é um fork do ComfyUI que acompanha a origem.

| O que queremos | Como fica |
|---|---|
| Marca | FramesUI |
| Recursos | os do FramesUI, dentro do motor |
| Comunidade | própria |
| Versões | no nosso ritmo |
| Relação com o ComfyUI | idêntico a ele, para trazer cada atualização que valer a pena (modelos novos, correções, velocidade) |

O modelo é o do Brave com o Chromium. A base é deles e quase intocada. O que é nosso fica em camadas separadas, pequenas e listadas, reaplicadas a cada versão que decidirmos trazer.

## O que não muda (garantias)

- **O app só troca quando estiver provado.** Ele continua ligando o ComfyUI de hoje (`ENGINE_TAG` em `src/engine/install.mjs`) até o Frames Engine passar em todas as provas e evals. A troca é uma decisão do dono.
- **A conversa entre app e motor continua a mesma.** O app fala com o motor só pela API HTTP/WebSocket (`src/engine/client.mjs`). O Frames Engine mantém essa API igual, então nada do app que monta pedidos muda.
- **Extensões e fluxos da comunidade continuam funcionando.** Os nomes internos do motor (`comfy`, `comfy_extras`, o formato dos nós e o `/object_info`) ficam iguais. As extensões importam esses nomes, e renomeá-los quebraria todas elas.
- **Os dados de quem usa ficam onde estão.** Modelos, histórico e ajustes ficam em `FRAMES_HOME/data`. O motor novo é instalado numa pasta ao lado, e o antigo fica de reserva por uma versão.

## Arquitetura: duas camadas sobre a base

### Base
O ComfyUI numa versão fixa (começando pela `v0.48.0`, a mesma do app hoje), espelhada no ramo `upstream` do nosso repositório.

### Camada 1: núcleo, mudanças mínimas e listadas
Cada mudança é um commit pequeno, com o porquê escrito em `PATCHES.md`. A meta é poucas mudanças, para trazer as versões deles sem conflito.

| Mudança | Como | Mexe no código deles? |
|---|---|---|
| Sem a interface web deles (138 MB do `comfyui-frontend-package`) e sem a documentação embutida (86 MB do `comfyui-embedded-docs`) | `--front-end-root` aponta para uma página mínima nossa; os dois pacotes saem do nosso `requirements.txt` | Só o `requirements.txt` |
| Sem os nós pagos de nuvem | `--offline` (ou `--disable-partner-nodes`), já no motor. **Adiado (fase 3):** o app esconde os fluxos prontos pagos pelo `python_module` desses nós no `/object_info` (`main.mjs`); com eles desligados, o filtro não os reconhece e os fluxos pagos passariam a aparecer. Só entra com um filtro novo e teste próprio, por decisão do dono | Não |
| A marca nos textos que alguém vê (log de início, nome do servidor, `/system_stats`) | Troca de texto, sem renomear módulos | Poucos arquivos |
| Padrões do Frames ao ligar (`--disable-auto-launch`, prévia, extensões só da lista curada) | Hoje vêm de `src/engine/run.mjs`; continuam vindo de lá | Não |

O `rebrand` do app (`src/engine/templates.mjs`) continua valendo para os títulos dos fluxos prontos, que vêm do pacote de fluxos prontos (MIT).

### Camada 2: `frames_nodes/`, os recursos do Frames
Um pacote nosso dentro do motor, carregado como os nós nativos (`comfy_extras`), sem alterar arquivos deles. Os candidatos, um a um:

- **GIF:** hoje o processo principal monta o GIF com os quadros que o motor devolve (`src/engine/animation.mjs`). Vira um nó `FramesSaveGIF`.
- **Recorte por números estável:** o panorama do Carrossel usa o `ImageCrop`, que o motor marcou como obsoleto. Vira um nó nosso, que não muda sem aviso.
- **Camada de texto sobre vídeo:** hoje são três nós padrão (`withOverlay`). Vira um nó `FramesTextLayer`.
- **Conferência das extensões pela impressão digital:** hoje é feita pelo app antes de ligar (`src/engine/extensions.mjs`). Pode ir para o motor como segunda barreira.
- **Recursos novos que só o Frames tem:** entram aqui, com teste.

Um recurso só vai para o motor quando ganha algo com isso (velocidade, menos memória, um passo a menos). O resto continua no app.

### Marca e atribuição
- **Nome:** "ComfyUI" é marca da Comfy Org. O Frames Engine não usa o nome nem o logo deles como se fossem nossos.
- **Atribuição:** o README e o `NOTICE.md` dizem de onde vem o código e qual a versão base, como pede a GPL-3 (o mesmo que o `NOTICE.md` do app já faz).

## Repositório `joshsegatt/frames-engine`

**Ramos**
- `upstream`: o espelho das tags da Comfy-Org, sem nenhuma mudança.
- `main`: o `upstream` mais a nossa pilha (camada 1 e `frames_nodes/`).

**Versões**
- O número é nosso: Frames Engine 1.0.0, 1.1.0…
- Cada versão diz a base nas notas ("base ComfyUI v0.48.0") e no `/system_stats`.

**Arquivos nossos no repositório**
- `PATCHES.md`: cada mudança na base e por quê.
- `tools/frames/sync.py`: traz uma tag nova da origem com um merge (não rebase, para não reescrever o histórico público), resolve sozinho o conflito do `requirements.txt` e para listando os outros, se houver.
- Testes do `frames_nodes/`.
- Teste de igualdade (abaixo).
- README, CONTRIBUTING, código de conduta, SECURITY, modelos de issue e PR, notas de versão.

**CI (GitHub Actions)**
- Roda os testes deles (`tests-unit`), os nossos e a importação de todos os nós.
- Gera o pacote da versão (zip), que o app baixa como baixa o ComfyUI hoje (git ou zip, `install.mjs`).

## "Idêntico", com prova

Um teste de igualdade roda no PC com placa, como as provas do app.

1. **Pedidos fixos, com seed fixa:**
   - imagem: Z-Image Turbo, FLUX.2 Klein, Mage-Flow Turbo;
   - edição, ampliar, remover fundo;
   - um vídeo curto: Causal Forcing e um LTX curto;
   - texto: o Qwen3-VL do Agente.
2. Cada pedido roda no ComfyUI da versão base e no Frames Engine da mesma base, e o teste compara os arquivos (hash dos pixels, quadros e texto).
3. **O piso de ruído vem antes.** A placa pode dar pequenas diferenças entre duas rodadas do mesmo motor. Por isso o teste mede primeiro a base contra ela mesma. A regra é: o Frames Engine não pode diferir da base mais do que a base difere dela mesma.
4. Isso roda a cada versão nossa e a cada sincronização com a origem.

## No app (FramesUI)

**Duas fontes de motor no instalador**
- `install.mjs` passa a ter duas fontes: `comfy` (hoje) e `frames` (repo, zip e tag do Frames Engine).
- O motor novo instala em `FRAMES_HOME/engine-frames`, ao lado do atual.
- A escolha do PyTorch por placa (`torchArgs`) e as bibliotecas travadas das extensões continuam iguais.

**Chave escondida para testar**
- `FRAMES_ENGINE=frames` (nas provas e para o dono) liga o motor novo.
- Ninguém mais vê essa opção até a troca.

**Provas nos dois motores**, com a chave:
- todas as `verify*`;
- `eval:image`, `eval:agent` e `eval:carousel`, que precisam dar a mesma nota.

**A troca**
- Numa versão do app, o padrão vira `frames`.
- A atualização instala o motor novo ao lado e só troca depois de ele ligar. Esse caminho já existe para a troca de versão ("a versão nova não ficou pronta, a atual foi mantida"), e o mecanismo de motor que não ligou (`held`) já cobre a volta.
- O ComfyUI antigo fica de reserva por uma versão e depois é apagado para liberar espaço.

**Depois da troca**
- O `CLAUDE.md` muda a regra de arquitetura ("ComfyUI intacto, não é fork" passa a "Frames Engine, fork que acompanha o ComfyUI").
- A atualização do motor continua sendo trocar uma tag: a do Frames Engine.

## Ritmo de atualização

**Quando trazer uma versão nova do ComfyUI**
- **Normal:** a cada duas semanas, ou quando sair um modelo que importa.
- **Correção de segurança:** assim que sair.

**Cada sincronização segue os mesmos passos**
1. `tools/frames/sync.py` com a tag nova.
2. Testes e teste de igualdade.
3. Versão nova do Frames Engine.
4. O app sobe a tag num PR, com as provas.

**Versões deles que quebram algo** (nó obsoleto, fluxo pronto que mudou): esperam a correção ou entram com um ajuste em `frames_nodes/`. Nunca na pressa.

## Comunidade

- **Repositório público, GPL-3.** O README explica o que é o Frames Engine, a relação com o ComfyUI e a atribuição.
- **Para contribuir:** CONTRIBUTING (como rodar, testar e propor um nó), modelos de issue e PR, e GitHub Discussions para começar.
- **Para acompanhar:** um roteiro público e notas de versão que dizem a base e o que é nosso.
- **No site:** uma seção sobre o Frames Engine no site do FramesUI.
- **Compatibilidade:** as extensões do ComfyUI continuam funcionando no motor. A lista curada do app (`extensions.json`) continua sendo o que o app libera.

## Fases (cada uma com o que conta como pronta)

1. **Repositório e espelho**
   - Feito: `joshsegatt/frames-engine` com `upstream` na `v0.48.0` e o `main` igual a ela.
   - Pronto quando: o CI roda os testes deles, e o teste de igualdade passa (o `main` ainda é a base pura).
2. **Camada 1**
   - Feito: sem a interface web e a documentação embutida, offline, a marca nos textos, `PATCHES.md` e `tools/frames/sync.py`.
   - Pronto quando: o teste de igualdade passa, e a instalação fica uns 220 MB menor.
3. **O app aceita os dois motores**
   - Feito: duas fontes em `install.mjs`, a pasta `engine-frames` e a chave `FRAMES_ENGINE`.
   - Pronto quando: todas as provas e evals passam com a chave ligada, e as notas dos evals batem.
4. **`frames_nodes/`**
   - Feito: os nós do GIF, do recorte estável e da camada de texto, com teste. O app passa a usá-los quando o motor é o Frames Engine.
   - Pronto quando: as provas passam nos dois motores, porque o app ainda precisa funcionar no ComfyUI até a troca.
5. **A troca**
   - Feito: uma versão do app com o padrão `frames`, o motor antigo de reserva e a regra do `CLAUDE.md` atualizada.
   - Pronto quando: a atualização de uma instalação 0.10.0 real passa para o motor novo sem perder modelos, histórico ou ajustes.
6. **Comunidade**
   - Feito: README, CONTRIBUTING, Discussions, roteiro e a seção no site.
   - Pronto quando: o dono aprova o texto público.

As fases 1 a 3 não mexem no que o usuário vê. A fase 5 é a única que muda o padrão.

## Riscos

| Risco | Como lidar |
|---|---|
| Conflito ao trazer versões deles | Mudanças mínimas na base; o que é nosso fica em `frames_nodes/`; `tools/frames/sync.py` para e lista os conflitos (o do `requirements.txt`, que se repete a cada versão, ele resolve sozinho) |
| Custo de manutenção (cada sincronização leva tempo) | Ritmo fixo e o teste de igualdade automático |
| Diferenças da placa no teste de igualdade | Medir o piso de ruído da base antes de comparar |
| A origem remover algo que usamos (o `ImageCrop` antigo, um fluxo pronto) | Nó estável nosso; o teste de igualdade e as provas acusam antes da versão |
| Pacotes pip da Comfy-Org (`comfy-kitchen` Apache-2.0, `comfy-aimdo`, fluxos prontos MIT) | Continuam vindo da origem; conferir a licença de cada um na fase 1 |
| Uso indevido da marca "ComfyUI" | Só a atribuição; nenhum nome ou logo deles como nosso |

## Decisões que ficam com o dono

1. Aprovar este plano e a mudança da regra de arquitetura (só na fase 5).
3. **Nós pagos de nuvem (`--offline`):** ligar no Frames Engine, com um filtro dos fluxos pagos que não dependa do `/object_info`, ou deixar como hoje (os nós carregados e os fluxos escondidos pelo app).
2. **Prova na RX 9070 na fase 5.** A troca de motor mexe em tudo, inclusive na AMD. A sugestão é fazer essa prova, mesmo dispensada para os blocos de hoje.
3. O texto público do README e do site (fase 6).
4. Criar o repositório `joshsegatt/frames-engine` no GitHub. É público e leva o nome do projeto, então precisa do sim antes.
