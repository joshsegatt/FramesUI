# FramesUI x ComfyUI: o que falta para igualar

Levantamento de 2026-12-20: o ComfyUI de hoje (núcleo v0.49.0 de 15/12, interface v1.62.3; o nosso motor está na v0.48.0), o código do FramesUI e o que falta para rodar no Linux. Fontes do ComfyUI: docs.comfy.org e os repositórios Comfy-Org (releases). Os pontos marcados "a medir" não foram provados.

**Feito desde então (2026-12-22):** no editor, os itens 1 a 5 e 9 (menos fixar nó, estilo das ligações e colar entre apps) e o áudio do item 6; o Linux em beta. Continuam faltando: 3D e pré-visualização de vídeo no editor, máscara no editor, subfluxos, e as listas de modelos e tipos de resultado abaixo.

## Onde o FramesUI já está na frente

- **Sem nuvem e sem conta.** O Agente, o MCP e a CLI rodam no PC. No ComfyUI, o agente da janela manda os dados para o serviço deles, o MCP hospedado pede conta e o MCP local não tem senha nenhuma.
- **Agentes de fora com o sim da pessoa.** O nosso MCP tem token, cartão de aprovação na janela e o que pode ou não pode. O deles roda o que chegar.
- **Extensões revisadas.** Lista curada, commit fixo e impressão digital conferida a cada abertura. Eles têm o Manager com níveis de segurança e o registro com varredura, mas qualquer pacote entra.
- **Ferramentas prontas no modo simples:** Editar com pintura e texto, Expandir, Trocar a luz, Fundo novo, Carrossel, GIF, Comparar modelos, Referências, Melhor resultado e Melhorar o prompt. O "Apps" deles cobre só parte disso (remover fundo, estender vídeo, trocar personagem, anúncio de produto).
- **Pedido em qualquer língua**, traduzido no PC, e a interface em 8 idiomas com o português.
- **Instalação de um clique** que escolhe o PyTorch pela placa, downloads em várias conexões que continuam de onde pararam, motor que dorme e a versão certa do modelo para cada placa.

## O que falta: editor de nós

Em ordem de quanto o usuário do ComfyUI sente falta.

1. **Pular e silenciar nó** (bypass e mute, Ctrl+B e Ctrl+M). Hoje só são resolvidos ao abrir um fluxo; no editor não existem. *Pequeno.*
2. **Nós de nota e reroute.** As notas são descartadas ao abrir um fluxo do ComfyUI (com aviso), e os reroutes viram ligações diretas. *Pequeno.*
3. **Modelos faltando ao abrir um fluxo do ComfyUI.** Só os nós faltando são acusados. O `.json` deles traz o link de cada modelo (`properties.models`), e o ComfyUI oferece baixar. *Médio, alto valor.*
4. **Salvar no formato do ComfyUI** (`.json` do editor e pedido de API). Hoje só salva `.frames`, e quem quer levar o fluxo para o ComfyUI não consegue. *Pequeno a médio.*
5. **Abas de fluxo:** vários fluxos abertos ao mesmo tempo. Hoje é um só. *Médio.*
6. **Resultado de áudio, 3D e vídeo de pré-visualização dentro do editor.** Hoje o editor só devolve imagens, e o fluxo de áudio ou 3D roda sem mostrar o resultado. *Médio.*
7. **Pintar a máscara dentro do editor** (o Mask Editor deles). A pintura já existe no Editar do modo simples e pode ser reaproveitada. *Médio.*
8. **Subfluxos** (subgraphs): juntar vários nós num só, editar e reaproveitar. Hoje são desmontados ao abrir. *Grande.*
9. **Acabamento:** recolher, fixar, colorir e renomear nó; estilo das ligações (reta, curva, escondida); alinhar e distribuir; colar entre apps pela área de transferência. *Pequeno cada um.*

## O que falta: modelos

1. **LoRA nos modelos atuais.** Hoje é uma LoRA só, e só nos checkpoints antigos (SD1.5/SDXL). Não funciona no Z-Image, no FLUX.2 nem no Wan, e não dá para usar duas ao mesmo tempo. *Médio.*
2. **Baixar modelo por link** (Hugging Face ou Civitai), só `.safetensors`, como o ComfyUI faz. Hoje só baixa o que os fluxos prontos pedem. *Médio.*
3. **Treinar LoRA.** O ComfyUI tem nós nativos de treino (Train LoRA, Save LoRA, dataset). No modo simples isso viraria "treine o seu rosto, personagem ou estilo com 10 a 20 fotos". *Grande, e é a base do Modo Diretor (ver abaixo).*
4. **Trazer a v0.49.0 do ComfyUI** para o motor: ACE Music V1 Flash, nós de textura sem emenda (Seamless Tiling) para Flux, Qwen e Z-Image, nós de Chat e CUDA graphs para LTX-AV. É o ritmo normal do motor (`sync.py`, testes, igualdade). *Pequeno.*

## O que falta: tipos de resultado e o resto

- **Música e áudio no modo simples** (ACE-Step, ACE Music). Hoje vão para o editor, que não mostra o resultado. *Médio.*
- **3D no modo simples** (Hunyuan3D, TRELLIS.2), com visualizador. *Grande.*
- **Processar uma pasta inteira** (ampliar, recortar ou editar 50 fotos de uma vez). Não existe; a CLI ajuda, mas uma por uma. *Médio.*
- **Mais extensões na lista curada.** Hoje são 3: GGUF, KJNodes e Video Helper Suite. Cada uma nova precisa de revisão do código. *Pequeno por extensão.*

## Linux

O núcleo já é quase todo portátil: caminho do Python, pasta de dados (`~/Frames`), nome do `uv`, ligar e desligar o motor e o nome da placa lido do motor. O que impede de rodar:

1. **Detecção da placa** (`gpuNames` em `install.mjs`) usa PowerShell e no Linux devolve vazio. A AMD ficaria sem ROCm, rodando no processador. Troca: `nvidia-smi`, ou `lspci`/`/sys/class/drm` para AMD.
2. **O `uv`** é baixado só na versão do Windows. No Linux é o `.tar.gz` próprio.
3. **Abrir o `.zip` do motor:** o `tar` do Linux não abre zip. Isso quebra a instalação sem git e a instalação ao lado do Frames Engine. Troca: baixar o `.tar.gz` no Linux.
4. **Espaço livre medido no disco errado:** mede `/`, não a pasta de dados. Com `/home` separado, os 25 GB podem barrar ou passar errado.
5. **`setAppUserModelId`** é chamado sem conferir o sistema. Provavelmente quebra a abertura no Linux (a medir).
6. **Empacotamento:** hoje só gera o instalador do Windows. Faltam o AppImage e o `.deb`, e o AppImage se atualiza sozinho com o mesmo `electron-updater`.

Funciona, mas quebra recurso:

- **MCP e CLI** falam por um pipe nomeado do Windows; no Linux viram um socket. A CLI é um `.cmd`; no Linux vira um script em `~/.local/bin`.
- **A pasta de resultados escolhida pela pessoa** é recusada se não começar com letra de disco.
- **A volta automática ao motor anterior** (`app.relaunch`) precisa de ajuste no AppImage.
- **O CI e as provas** só rodam no Windows.

**Tamanho:** de 1 a 2 dias para rodar, mais 2 a 4 para os recursos e o empacotamento, mais a prova numa máquina Linux de verdade, com NVIDIA e com AMD. O macOS é bem maior: não tem ramo de PyTorch para a Apple, o fp8 do modo Economia não existe no MPS, e o app precisa de assinatura e notarização. Fica para depois.

**O que o Linux dá a quem usa:**

- **AMD com ROCm oficial.** No Linux é o caminho principal da AMD; no Windows ainda é recente.
- **Mais placas AMD.** No Linux as Radeon mais antigas rodam com `HSA_OVERRIDE_GFX_VERSION`. Hoje só aceitamos RX 7000 e 9000.
- **Talvez sem a folga de memória na AMD.** O motor não enxergar a memória que outros programas usam (o que obriga o `--vram-headroom` e deixava tudo de 3 a 5 vezes mais lento) é um problema do Windows. No Linux pode sumir (a medir).
- **Público que hoje usa o ComfyUI no Linux** por desempenho, e PCs dedicados a gerar.
- **Servidor sem tela: ainda não.** Tudo passa pela janela do Electron. Seria trabalho novo.

## Recomendação de ordem

1. **Pacote do editor** (itens 1, 2, 3 e 4 do editor): pular nó, notas e reroutes, baixar modelos faltando e salvar no formato do ComfyUI. É o que mais faz quem vem do ComfyUI se sentir em casa, e cabe numa rodada.
2. **Linux** (NVIDIA e AMD, AppImage e `.deb`), com a prova numa máquina Linux de verdade.
3. **LoRA nos modelos atuais e treino de LoRA.** É o que segura o mesmo personagem de um plano para o outro, e é o alicerce do Modo Diretor.
4. **Modo Diretor**, com plano próprio.

## Por que o treino de LoRA vem antes do Diretor

Nível de cinema depende de continuidade: o mesmo rosto, a mesma roupa e a mesma luz em todos os planos. As Referências (Klein, até 3 fotos) seguram isso numa imagem, mas se perdem ao longo de vários planos e no vídeo. Ferramentas como o Higgsfield resolvem com um personagem salvo, que no fundo é um modelo ajustado à pessoa. Com o treino de LoRA local (os nós já estão no motor), o Diretor ganha personagens e cenários fixos, que é exatamente onde os agentes de hoje erram.
