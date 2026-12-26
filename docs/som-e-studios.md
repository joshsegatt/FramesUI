# Som, modelos pagos, conta e studios: plano da noite de 2026-12-22

Pedido do dono: áudio e música do melhor nível, com lábios sincronizados e clipes de música; modelos pagos com a chave de quem usa, guardada com segurança; login com banco livre e grátis; e os outros studios, cada um no nível de estúdio de verdade.

## Regras desta noite
- Uma branch por bloco. O dono autorizou downloads, push, PR, merge (com tudo provado e o CI verde) e a versão até as 6h; conta em serviço continua sendo com ele.
- Cada bloco só conta como pronto com prova no app real. O que não deu para provar fica escrito.

## Licenças, lidas no Hugging Face em 2026-12-22
| Modelo | Para quê | Licença | Situação |
|---|---|---|---|
| LTX-2.3 | vídeo com fala e som; boca seguindo um áudio (`video_ltx2_3_ia2v`) | LTX-2 Community (grátis abaixo de US$ 10 milhões de receita) | já no PC |
| ACE-Step 1.5 | música com voz e letra | MIT | baixar: turbo 4,79 GB + leitores 1,19 e 3,71 GB + VAE 0,34 GB |
| InfiniteTalk | boca em vídeo longo | Apache-2.0 | baixar: Wan 2.1 I2V 14B 16,6 GB + 5,13 GB + 0,74 GB + 0,19 GB |
| Qwen3-TTS | voz de texto, clona voz | Apache-2.0 | sem nó no motor |
| YuE 2 | música | CC BY-NC 4.0 | recusado: não comercial |
| MiniMax Music 3 | música | o pacote diz Apache-2.0, outra fonte diz CC BY-NC no original | fora até ler a licença original |
| Anima | imagem de anime | não comercial (a imagem gerada pode ser vendida) | fora do Studio: a licença não deixa uso comercial |
| Stable Audio 3 | efeitos | Stability Community, original com acesso controlado | fora |

## Blocos
1. **Fala, lábios e clipe** (`nvidia/som`): no Vídeo, a pessoa da foto fala ou canta um áudio enviado; e a música do ACE-Step.
2. **Modelos pagos** (`nvidia/modelos-pagos`): OpenRouter com a conta da própria pessoa (OAuth com PKCE ou chave colada por ela), guardada com o `safeStorage` do Electron, só no processo principal, fora do backup, do log e do diagnóstico. Cada geração paga diz o que sai do PC e quanto custa antes do clique.
3. **Conta** (`nvidia/conta`): opcional, o app inteiro continua sem ela. Supabase (código livre, dá para hospedar): 50 mil usuários por mês no grátis, mas o projeto grátis pausa depois de uma semana parado. PocketBase avisa que ainda não é para produção.
4. **Studios** (`nvidia/studios`): Anime, Drama curto, Anúncio e Clipe, sobre a mesa do Cinema.
