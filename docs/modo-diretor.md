# Modo Diretor: estudo e plano (2026-12-20)

Rascunho para decidir antes de codar. Sai de quatro pesquisas feitas no dia: Higgsfield, Buzzy (buzzy.now), melhores
modelos abertos por etapa e nuvem (OpenRouter, placas alugadas, créditos). Fontes nos relatórios; números marcados
"estimado" não foram medidos aqui.

## Em uma frase

Ideia → roteiro em planos → elenco aprovado → storyboard aprovado → um vídeo por plano → conferência automática →
filme montado. O que nos diferencia dos dois: **o modelo que vê confere cada quadro e cada plano contra a folha do
personagem e o roteiro, e refaz antes de a pessoa ver**. Nenhum dos dois faz isso, e é a maior reclamação dos usuários
deles.

## O que o Higgsfield e o Buzzy fazem para sair certo

1. **Pipeline com registros copiados ao pé da letra** (Buzzy): cada etapa recebe o registro da anterior
   (`{index, prompt, url, nodeId}`) sem o modelo de texto reescrever. A referência nunca se perde no caminho.
2. **Elenco antes de qualquer vídeo**: folha de personagem (frente, lado, 45°) e cenário em vários ângulos, aprovados
   pela pessoa, viram referência de todo quadro. Higgsfield chama de Elements (`@nome`); o modelo de texto só vê o nome,
   nunca a imagem ("imagem gasta contexto, vídeo muito mais").
3. **Quadro-chave primeiro**: storyboard de imagens (Popcorn, até 8 quadros em sequência; grade 3×3 de opções por plano)
   e só depois o vídeo, começando do quadro escolhido.
4. **Vocabulário de set em vez de parâmetro**: câmera, lente, focal, abertura, luz com nome de set, época. O Higgsfield
   testou cada combinação com operadores de verdade, tirou as que não mudavam a imagem e exagerou as que mudavam.
5. **Gênero e ritmo comandam a câmera**: escolhe-se drama, ação, terror… e ritmo (calmo, dinâmico, plano único); o
   movimento segue as convenções do gênero.
6. **Projeto trava o visual**: luz, óptica, paleta e época iguais em todos os planos.
7. **Encadeamento**: último quadro de um plano vira o primeiro do próximo; primeiro e último quadro quando precisa
   chegar num lugar.
8. **Editar por diferença** (Buzzy): mudou o roteiro, só os personagens e planos afetados são refeitos.
9. **"Skills" por modelo**: cada modelo de vídeo tem o seu jeito de receber o prompt.
10. **Prévia e confirmação** antes de toda geração cara.

**Onde eles erram** (o que fazemos melhor): sem conferência automática; personagem desvia com 3+ pessoas e em clipe
longo; o agente do Higgsfield trava as referências antes de a pessoa revisar; Buzzy sem linha do tempo (só junta os
clipes); trocar de modelo no meio da história desvia; custo escondido e "ilimitado" com letra miúda (Trustpilot 1,4 no
Buzzy).

## Como fica no FramesUI

Quase tudo já existe no app e é reaproveitado:

| Etapa | O que faz | De onde vem |
|---|---|---|
| Roteiro | modelo de texto local escreve os planos em JSON; campos conferidos um a um e erros devolvidos ao modelo | `readPlan` do Agente, `carouselSystem` |
| Elenco | folha de personagem e de cenário, aprovar ou refazer | Klein com Referências (Editar), Carrossel |
| Storyboard | primeiro quadro de cada plano com o elenco de referência, grade de opções | Klein, `best.mjs` |
| Plano em vídeo | imagem para vídeo com o movimento pedido; primeiro e último quadro na continuidade | Modo App (`video.mjs`), fila `handleCreate` |
| Conferência | o modelo que vê compara com a folha e com o plano, refaz uma vez, mostra a nota | `EYES`, `checkSystem` do Carrossel |
| Montagem | ordem, cortes, cor igual em todos os planos, música, exportar MP4 | ffmpeg no processo principal |

**Cada plano** (campos do JSON): duração, enquadramento (geral, médio, close…), movimento de câmera, lente, quem
aparece (`@id` do elenco), emoção, ação, diálogo, luz, transição para o próximo. O **projeto** guarda gênero, ritmo,
época, paleta, formato e o modelo de vídeo (um só por filme, para não desviar).

## Modelos abertos por etapa (local, 16 GB)

Só entra modelo **livre para uso comercial**, porque o Diretor vai ser Pro.

- **Roteiro e conferência**: Qwen3-VL 8B (já é o `EYES`); candidato Qwen3.5-9B (Apache-2.0), a medir.
- **Elenco e quadros**: FLUX.2 Klein 4B (já no app); Qwen-Image-Edit-2511 (melhor com várias pessoas, 20B, a medir em
  16 GB); HiDream-O1 (MIT, até 10 referências). Personagem fixo opcional: LoRA do Klein 4B pelo nó de treino do motor
  (15 a 30 imagens; tempo estimado de 30 a 90 min).
- **Vídeo**: Wan 2.2 (Apache-2.0, primeiro e último quadro, VACE para referências) como padrão; LTX-2.3 (já no app) e
  LTX-2.5 (vários planos de uma vez e com som) como opção, porque a licença só é grátis abaixo de US$ 10 milhões de
  receita.
- **Câmera**: Wan 2.2 Fun Camera e Uni3C (no motor); LoRAs de câmera do LTX.
- **Fala**: Qwen3-TTS (Apache-2.0, português, clona voz com 3 s) e InfiniteTalk (Apache-2.0, boca acompanha a fala, no
  motor). O TTS não tem nó no motor: nó próprio no Frames Engine.
- **Música**: ACE-Step 1.5 (MIT, menos de 4 GB). Efeitos: Stable Audio 3 Small-SFX (licença a ler).
- **Acabamento**: RIFE (quadros a mais), RelayVSR ou SeedVR2 (ampliar), cor igualada ao quadro-chave.

**Fora**: MiniMax H3 (o melhor vídeo aberto, mas proibido nos EUA e na Europa), Qwen-Image-2.1 (pesquisa),
HunyuanVideo (fora da Europa), HoloCine (não comercial) e todo modelo aberto de som a partir do vídeo (MMAudio,
ThinkSound: não comerciais).

Estimado: 20 a 60 minutos de placa para um filme de 6 a 10 planos. Medir.

## Três motores para o mesmo Diretor

1. **Local** (grátis): os modelos acima, na placa da pessoa.
2. **API pela OpenRouter**: uma chave para texto, imagem, vídeo, voz e música. Vídeo por segundo: Wan 3.0 US$ 0,05 a
   0,10 (480p/720p), Veo 3.1 Fast US$ 0,10, Kling v3, Seedance 2.x, Runway 4.5. Pedido assíncrono com webhook assinado;
   falha não é cobrada. Filme de 60 s a preço de custo: US$ 4 a 8 (Wan 3.0 ou Veo Fast 720p), uns US$ 25 no Veo 3.1.
   A pessoa liga **a própria conta** pelo OAuth da OpenRouter (a chave fica guardada com o `safeStorage` do Electron e
   só o processo principal usa). Revender acesso aos modelos é proibido pelos termos; cobrar pelo nosso recurso
   (o Diretor) usando a OpenRouter por dentro deve ser aceito, mas pedir confirmação por escrito antes.
3. **Nuvem do FramesUI**: o Frames Engine em placas alugadas, pago com créditos. RunPod Serverless (por segundo;
   RTX 5090 US$ 1,89/h, H100 US$ 5,89/h) ou Modal (liga mais rápido, H100 US$ 4,29/h). Custo estimado: imagem
   1024 px ~US$ 0,002; 5 s de Wan 2.2 720p (4 passos) ~US$ 0,05 a 0,15; 5 s de LTX-2.3 ~US$ 0,03. Concorrentes cobram
   2 a 3 vezes o custo.

## Plano Pro, beta e página própria

- **Grátis**: Diretor local. **Pro**: Diretor aprimorado (API e Nuvem), créditos, recursos que dependem de servidor.
- **Créditos**: pacotes e assinatura pelo Stripe Checkout; **livro-caixa próprio** só de acréscimos; reservar o custo
  estimado ao enviar, acertar ao terminar e devolver sozinho se falhar, cancelar ou a moderação barrar. Pré-pago, limite
  de pedidos ao mesmo tempo e de gasto por dia, chave de idempotência em todo pedido.
- **Beta**: entra com selo Beta, uma página que não é a do app: vídeo em tela cheia, fundo escuro, vocabulário de set,
  equipamento que imita objeto real, prévia de cada opção em vídeo curto, tempo (ou crédito) no botão antes de gerar.
  Desenho pela skill `impeccable` (modo Experience), com DESIGN.md próprio.

## Riscos legais (antes da nuvem)

- O motor é GPL-3.0: rodar como serviço não obriga a publicar código. O worker ComfyUI do RunPod é **AGPL**: escrever
  o nosso, ou publicar as mudanças.
- Na nuvem **nós somos quem gera**: moderação do pedido e do resultado, marca de IA legível por máquina (EU AI Act
  art. 50, desde 2026-12-02: C2PA além do IPTC que já pomos), retirada em 48 h pelo TAKE IT DOWN Act, prevenção e
  denúncia de abuso infantil.
- LTX na nuvem: a licença proíbe produto que "concorra diretamente" com a Lightricks; pedir licença por escrito. FLUX.2
  dev e Klein 9B: não comerciais para servir.
- Nenhuma chave de provedor dentro do app (o código é público). Gasto de nuvem pedido por MCP ou CLI espera o cartão
  na janela, como download e apagar.

## Fases

1. **Diretor local v1**: roteiro, elenco, storyboard, vídeo por plano, conferência, montagem sem som. Formato 9:16 e
   16:9, até 30 s (6 a 8 planos). Junto: `eval:director` (roteiros por gênero e idioma, meta como o do Agente) e a medida
   de consistência (o `EYES` conferindo o personagem plano a plano) antes e depois de cada mudança.
2. **Som**: TTS, boca, música, efeitos; linha do tempo leve (cortar, trocar ordem, transição, legenda).
3. **API pela OpenRouter** (conta da própria pessoa): o mesmo Diretor com modelos de nuvem escolhidos por plano.
4. **Créditos e Nuvem do FramesUI**: servidor, Stripe, livro-caixa, moderação, RunPod ou Modal. Mexe com dinheiro e
   login: plano próprio e o sim do dono antes.
5. **Página Pro em beta**.

## Decisões em aberto

- Formato e duração da v1 (proposta: 9:16 e 16:9, até 30 s).
- Wan 2.2 como vídeo padrão (livre) ou LTX-2.3, que já está no PC e é mais rápido mas tem limite de receita.
- A ordem das fases 3 e 4 (OpenRouter com a conta da pessoa antes de créditos próprios é o caminho sem cobrança e sem
  risco de revenda).
