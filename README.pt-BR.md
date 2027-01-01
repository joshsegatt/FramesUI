<p align="center">
  <img src="build/icon.png" width="112" alt="FramesUI">
</p>

<h1 align="center">FramesUI</h1>

<p align="center">
  <b>Imagem e vídeo com IA no seu computador.</b><br>
  Local por padrão, sem assinatura e sem fila de servidor: a sua placa de vídeo faz o trabalho.
</p>

<p align="center">
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI-Setup.exe"><img alt="Baixar para Windows" src="brand/readme/download-windows.pt-BR.svg" height="48"></a>
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI.AppImage"><img alt="Baixar para Linux (beta)" src="brand/readme/download-linux.pt-BR.svg" height="48"></a>
</p>

<p align="center">
  <a href="https://github.com/joshsegatt/FramesUI/releases/latest"><img alt="Versão beta mais nova" src="https://img.shields.io/github/v/release/joshsegatt/FramesUI?style=flat-square&label=beta&labelColor=26262b&color=26262b"></a>
  <img alt="Windows 10 e 11 · Linux" src="https://img.shields.io/badge/Windows%2010%20e%2011%20%C2%B7%20Linux-26262b?style=flat-square">
  <img alt="Placas NVIDIA e AMD" src="https://img.shields.io/badge/NVIDIA%20%C2%B7%20AMD-26262b?style=flat-square">
  <a href="LICENSE"><img alt="Licença GPL-3.0" src="https://img.shields.io/badge/GPL--3.0-26262b?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://framesui.org/">Site</a> · <a href="https://joshsegatt.github.io/FramesUI/">Documentação (em inglês)</a> · <a href="README.md">English</a> · <b>Português (Brasil)</b>
</p>

<p align="center">
  <img src="site/public/media/pt-BR/home.jpg" alt="Tela inicial do FramesUI" width="100%">
</p>

---

## Baixar

**Documentação (em inglês):** [joshsegatt.github.io/FramesUI](https://joshsegatt.github.io/FramesUI/)

**[Baixe o instalador na página de versões](https://github.com/joshsegatt/FramesUI/releases/latest)** e abra o `FramesUI-Setup-<versão>.exe`.

**Linux (beta):** a mesma página tem um AppImage (`chmod +x` e abra; ele avisa quando sai uma versão nova) e um `.deb` para Ubuntu e Debian (`sudo apt install ./FramesUI-<versão>-amd64.deb`). Veja [Instalar no Linux](https://joshsegatt.github.io/FramesUI/guide/install#linux).

Na primeira abertura, o FramesUI instala sozinho tudo o que o motor precisa (Python, PyTorch da sua placa e bibliotecas), mostrando o passo em que está. Não precisa ter nada instalado antes.

**O que você precisa**

- Windows 10 ou 11, 64 bits, ou Linux num PC de 64 bits (beta).
- Uma placa de vídeo **NVIDIA** (GeForce RTX ou GTX) ou **AMD** (Radeon RX 7000 ou 9000).
- Uns **25 GB livres**: o motor ocupa perto de 10 GB, e cada modelo de imagem, de 6 a 12 GB.

Antes de baixar qualquer coisa, o FramesUI confere o espaço e a placa e avisa se algo não bate. Com outra placa ele ainda instala, mas roda no processador: funciona, só que leva minutos por imagem.

> **Aviso do Windows no beta.** O instalador ainda não tem assinatura digital, então o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações → Executar assim mesmo**.

**Idiomas:** inglês, português do Brasil, espanhol, francês, alemão, russo, chinês simplificado e japonês. O FramesUI abre no idioma do seu Windows; dá para trocar em **Ajustes**.

---

## O que dá para fazer

### Escreva e gere

Ainda não tem modelo? O FramesUI indica um que cabe na sua placa: um clique baixa e já faz a primeira imagem. Os downloads usam várias conexões ao mesmo tempo, mostram a velocidade e o tempo que falta, e continuam de onde pararam se a internet cair. Achou outro no Hugging Face ou no Civitai? Cole o link na página **Modelos**.

Descreva a imagem, escolha a proporção e clique em **Gerar imagem**. Embaixo de cada resultado fica o texto e o modelo que o geraram; **Variação** gera de novo com tudo igual e seed nova, e **Usar configurações** devolve tudo ao painel. Dá para clicar em **Gerar imagem** várias vezes seguidas: os pedidos esperam na **Fila**, onde cada um pode ser cancelado. Se você for fazer outra coisa, o Windows avisa quando a fila termina.

<img src="site/public/media/pt-BR/result.jpg" alt="Resultado com texto, modelo e ações" width="100%">

### Escreva na sua língua

Os modelos entendem melhor o inglês, então o FramesUI traduz o que você escreve antes de gerar. Isso acontece no seu computador, com um modelo de texto que já vem com o Z-Image-Turbo ou o Krea-2, e leva poucos segundos. O resultado mostra o seu texto e o em inglês; o que está entre aspas fica como você escreveu. Com **Melhorar o prompt** ligado, o mesmo modelo também transforma um prompt curto numa descrição completa, do jeito que cada modelo de imagem entende melhor (vem desligado; medido com o teste de qualidade de imagem do `npm run eval:image`). Com **Melhor resultado** ligado, ele faz várias opções e um modelo de visão local põe primeiro a mais fiel ao prompt.

Qual modelo de texto escreve para o Agente, o Carrossel e o Estúdio depende da sua placa: **Ajustes → Desempenho → Modelos de texto** mostra cada um com o tamanho e o que ele faz, e dá para baixar um mais leve ou um melhor. O Automático usa o melhor que você tem para a sua placa. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/your-card#text-models).

### Estilos de estúdio

Seis estilos (Editorial, Cinema, Produto, Analógico, Anime e Monocromático): cada um traz um exemplo pronto e acrescenta o que a foto precisa (luz, lente, acabamento). As imagens dos cards foram geradas pelo próprio FramesUI.

<img src="site/public/media/pt-BR/styles.jpg" alt="Vitrine de estilos" width="100%">

### Fluxos prontos

Mais de 270 fluxos do motor, organizados por objetivo: criar imagem, editar imagem, vídeo e ferramentas. Cada card diz se **cabe na sua placa**, fica lento ou não cabe, e os que já estão baixados aparecem primeiro. **Baixar tudo** traz os modelos que faltam de uma vez.

<img src="site/public/media/pt-BR/templates.jpg" alt="Galeria de fluxos prontos" width="100%">

### Qualquer fluxo vira uma tela simples

**Usar** abre o fluxo no modo simples, com só os controles que importam (descrição, imagens de entrada, formato, duração e seed). Os nós ficam a um clique, em **Ver nós**.

<img src="site/public/media/pt-BR/simple-mode.jpg" alt="Fluxo pronto no modo simples" width="100%">

### Histórico e favoritos

Tudo o que você gera fica no **Histórico**, sem limite, e dá para achar por uma palavra do texto ou pelo modelo. O botão da estrela mostra só os seus **Favoritos**. **Selecionar** apaga vários de uma vez, ou tudo, para a Lixeira, e **Desfazer** traz de volta. **Ajustes → Geral → Backup** copia tudo o que você fez para uma pasta, para restaurar aqui ou em outro computador.

Cada resultado também fica salvo, organizado, numa pasta que você escolhe (por padrão `Imagens\FramesUI`): imagens, vídeos e GIFs em pastas separadas, uma por mês, com a data e o começo do que você pediu no nome do arquivo. Desligue o salvar automático para guardar só o que você salvar com o botão **Salvar**.

### Ampliar

**Ampliar** aumenta um resultado, ou uma foto sua (arraste ou cole), em 2x ou 4x recriando o detalhe, e mostra a original e a ampliada lado a lado. Na primeira vez ele baixa o modelo que faz isso (3,7 GB). **Rápido** usa o Real-ESRGAN (67 MB): nítido em segundos em qualquer placa, o padrão nas placas com menos de 8 GB.

<img src="site/public/media/pt-BR/upscale.jpg" alt="Original e ampliada lado a lado" width="100%">

### Editar

Abra um resultado ou uma foto sua, clique em **Editar** e diga o que mudar: tire a bicicleta, troque a jaqueta por uma vermelha, escreva outra coisa na placa. Se quiser, pinte o lugar. O que fica fora da mudança continua com os pixels exatos da original. Leva cerca de 10 segundos numa placa de 16 GB e usa o FLUX.2 Klein 4B, cuja licença (Apache 2.0) permite uso comercial. O download é de 9 GB, ou 4 GB para quem já tem o Z-Image.

**Texto** escreve as palavras exatas onde você pinta (uma placa, uma vitrine, uma caneca): um modelo de visão lê o que saiu e tenta de novo quando uma letra sai errada. **O que mudou** destaca a área que a edição mexeu, e **Última pintura** pinta o mesmo lugar de novo.

### Remover fundo

**Remover fundo**, nas ações de um resultado ou de uma foto sua, recorta o assunto e salva um PNG transparente. Leva cerca de um segundo; na primeira vez ele baixa o modelo (410 MB). **Fundo novo** põe atrás dele uma cor, o fundo original desfocado como no modo retrato do celular, ou um lugar que você descreve, com os pixels do assunto mantidos.

### Expandir e Trocar a luz

**Expandir** põe mais cena em volta da imagem, num formato novo (quadrado, vertical, widescreen) ou com mais espaço, e mantém os pixels da original no meio. **Trocar a luz** faz a mesma imagem com outra iluminação: hora dourada, noite, neon, estúdio ou uma que você descreve. Os dois usam o FLUX.2 Klein, o modelo do Editar, e levam poucos segundos.

### Comparar modelos

Em **Comparar modelos**, na aba **Imagem**, escolha até mais três dos seus modelos. **Gerar** faz o mesmo pedido em cada um, com a mesma seed, e mostra os resultados lado a lado com o tempo de cada modelo. Todo resultado entra também no Histórico.

### Referências

Adicione até quatro fotos em **Referências**, na aba **Imagem**, e diga o que manter de cada uma: a pessoa, o estilo ou o produto. O FLUX.2 Klein gera uma imagem nova que mantém isso, como a mesma pessoa em outra cena ou o seu produto num anúncio.

### Guiar por uma foto

Na aba **Imagem**, com o Z-Image Turbo, escolha uma foto em **Guiar por uma foto** e a imagem nova segue o **Contorno**, a **Profundidade** ou a **Pose** das pessoas dela. O painel mostra o que a imagem vai seguir antes de gerar.

### Vídeo

Texto para vídeo e imagem para vídeo com o Wan 2.2 ou, com som, o LTX 2.3, em formato widescreen, vertical ou quadrado; o Causal Forcing faz um rascunho rápido de imagem para vídeo em 480p. Uma imagem inicial vira o primeiro quadro. **Fazer GIF** transforma um vídeo em GIF ou WebP animado, sem som, para mandar em qualquer lugar.

<img src="site/public/media/pt-BR/video.jpg" alt="Vídeo gerado" width="100%">

### Editor de nós

Para quem quer montar o próprio fluxo: busca de nós, grupos, desfazer e refazer, copiar e colar, executar até um nó, fila com miniatura e tempo de cada nó. Abre fluxos `.json` do ComfyUI (inclusive dentro de imagens `.png`) e salva no formato `.frames`. Fica leve mesmo com centenas de nós (há um teste de desempenho com 315).

<img src="site/public/media/pt-BR/editor.jpg" alt="Editor de nós com fila" width="100%">

### Seus modelos, sem mistério

Tudo o que está no disco, pelo que faz (criar, editar, vídeo, ferramentas), com a marca da empresa que fez, nome legível, tamanho, se cabe na placa e quais fluxos usam cada arquivo. Selos tirados do nome do arquivo dizem como os pesos estão guardados (FP8, INT8) e quais modelos são versões rápidas. Antes de remover, o FramesUI diz o que para de funcionar.

<img src="site/public/media/pt-BR/models.jpg" alt="Página Modelos" width="100%">

### Extensões revisadas

Pacotes de nós da comunidade, só de uma lista curada e numa versão revisada. O FramesUI confere o código toda vez que o motor liga e protege o PyTorch da sua placa na instalação.

<img src="site/public/media/pt-BR/extensions.jpg" alt="Extensões" width="100%">

### Lote

Uma ferramenta em todas as imagens de uma pasta: **Ampliar**, **Remover fundo** ou a mesma mudança do **Editar** em todas. Os resultados vão para uma pasta nova com os nomes das originais, e as originais nunca mudam. Você vê quantas estão prontas e quanto tempo falta, pode parar e continuar depois (mesmo fechando o app), e uma imagem que falha não para as outras. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/batch).

### Modelos pagos

Opcional: GPT Image, Gemini, FLUX, Seedream, Veo, Seedance e dezenas de outros, na sua própria conta do [OpenRouter](https://openrouter.ai). Você vê o preço antes de cada pedido e quanto cada resultado custou. A chave é cifrada pelo sistema e não pode ser usada por agentes de fora nem pela linha de comando, todo pedido exige fornecedores que não treinam com os seus dados, e as fotos vão sem o local e os dados da câmera. O FramesUI não cobra nada por cima. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/paid-models).

### Som

**Foto que fala**: uma foto e um áudio viram um vídeo em que a pessoa fala ou canta, com os lábios acompanhando (LTX-2.3), até 10 segundos por vez. **Música**: uma música inteira a partir do estilo e da sua letra, ou instrumental, de 10 segundos a 4 minutos (ACE-Step 1.5). As músicas vão para o Histórico como o resto, e qualquer uma pode ser cantada por uma foto. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/sound).

### Carrossel

Posts do Instagram com até 20 slides, do tema até os arquivos para subir, com 9 modelos prontos (luxo discreto, pôster, grade suíça, papel, jornal antigo, filme granulado, noite tech, neo-brutalista e agência) ou um estilo escolhido pelo tema. O modelo de texto local planeja os slides (o gancho na capa, layouts como lista, passo a passo, número grande e comparação, uma chamada no fim, uma tipografia para o tema, a legenda e até 5 hashtags); o FLUX.2 Klein faz as imagens, todas no visual da capa que você escolhe entre 4 opções, ou como um panorama contínuo entre os slides; o modelo de visão local confere cada slide com a capa e refaz o que destoa; e o FramesUI escreve o texto nelas com o seu kit da marca (cores, tipografia e logo), então as letras saem sempre certas e continuam editáveis. Você vê o post como ele aparece no celular e exporta `01.jpg`, `02.jpg`… em 1080×1350 com a legenda, numa pasta ou num `.zip`. Qualquer slide pode virar um vídeo curto e sem som no LTX-2.3, com o texto em cada quadro. As regras de segurança rodam no seu computador: tema impróprio é recusado, foto de pessoa precisa da autorização dela e todo arquivo leva a marca "feito com IA" que o Instagram lê. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/carousel).

### Diretor (beta)

Um filme curto a partir de uma ideia, plano a plano, no seu computador, no **Estúdio**, a aba contornada no topo com cinco estúdios: **Cinema**, **Anime**, **Drama curto** (personagens que falam, com voz e lábios juntos), **Anúncio** (a partir de uma foto do seu produto) e **Clipe** (a sua música, com alguém que canta). O modelo de texto local escreve o roteiro (personagens, lugares e cada plano com enquadramento, movimento de câmera e segundos); o FLUX.2 Klein desenha a folha de cada personagem em três vistas e a imagem de cada lugar, que você aprova antes de qualquer vídeo; depois, o primeiro quadro de cada plano, com as folhas de referência, conferido pelo modelo de visão local contra o elenco; o Wan 2.2 transforma cada quadro em vídeo com o movimento de câmera dele (o LTX-2.3, quando o plano tem voz ou música), e o plano que continua começa no último quadro do anterior; o FramesUI junta os planos no filme e, no Anime e no Drama curto, monta com cortes: desenhos segurados, quadros de impacto e efeitos sonoros na luta, cortes na fala, reações e legendas no drama. Cada filme abre numa mesa em que os planos são cartões que você arrasta para mudar a ordem, liga como corte ou continuação e edita um a um, com a linha do tempo embaixo. Cada personagem tem uma ficha travada (rosto, pele, olhos, cabelo, corpo, mãos, roupa, pés e jeito de se mover) que entra em todo quadro, vídeo e conferência, e você salva personagens e lugares para chamar em outros filmes com @. Escolha o visual do filme inteiro pela imagem (hora dourada, noir, noite neon e mais cinco) e o movimento de câmera e o enquadramento de cada plano numa grade de vídeos feitos pelo mesmo modelo de vídeo. Escolha a câmera, a lente e a luz do filme, o ângulo de cada plano e o que cada personagem sente. Se quiser, um plano pode ser filmado por um modelo pago, como o Muse Video 2, na sua própria conta do OpenRouter, com o preço antes de confirmar. Vertical 9:16 ou horizontal 16:9, até 30 segundos (60 no drama curto), com trilha se você quiser. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/director).

### Agente

Peça com suas palavras: "deixa de noite e depois tira o fundo", ou "uma raposa na neve, 4 opções". O **Agente** planeja os passos com um modelo de texto no seu computador, mostra para você e só executa quando você confirma. Ele gera, edita, amplia, tira o fundo, expande, troca a luz e faz vídeo, e encadeia um passo no outro. Entende pedido escrito às pressas (erro de digitação, gíria, idiomas misturados), lembra da conversa ("agora em aquarela", "amplia a segunda"), escolhe o formato pela finalidade da imagem e só faz uma pergunta curta quando não há com o que trabalhar. Você vê o trabalho: a resposta sai escrita ao vivo, cada passo mostra a prévia do motor e, com o Qwen3-VL, ele olha a sua imagem antes de planejar e confere o resultado depois. Ele também consulta lugares e pessoas reais na Wikipédia, desligado até você ligar; só as palavras da busca saem do seu computador. [Como funciona](https://joshsegatt.github.io/FramesUI/guide/agent).

### Agentes de fora (MCP)

Agentes de IA do seu computador, como o Claude Code, o Claude Desktop ou o Cursor, podem gerar, editar e ver seus resultados pelo MCP. Fica desligado até você ligar em Ajustes, nada fica aberto na rede, e baixar, apagar e mudar ajustes sempre pedem sua permissão na janela antes. [Como ligar um](https://joshsegatt.github.io/FramesUI/guide/agents).

### Linha de comando

O comando `framesui` usa o FramesUI de qualquer terminal, para scripts e lotes: `framesui image "a red paper boat on a lake" --count 4 --out barcos`, `framesui upscale foto.jpg`, `framesui cutout foto.jpg`, `framesui edit foto.jpg "deixa de noite"`, `framesui history raposa --json`. Ele passa pela mesma fila, pelo mesmo histórico e pelos mesmos limites da janela, mostra cada passo enquanto trabalha e se instala em Ajustes com um clique. [Como usar](https://joshsegatt.github.io/FramesUI/guide/cli).

---

## Feito para a sua placa

- **Modo de memória**: Automático, Economia (pesos em fp8, metade da memória) ou Máxima qualidade. Placas de até 8 GB começam no Rascunho e na Economia.
- **Cabe na placa**: o selo de cada modelo e fluxo vem da memória real da sua placa e do seu PC.
- **Motor que dorme**: depois de 10 minutos parado, ele fecha e devolve a memória do PC e da placa. Volta sozinho quando você gerar.
- **Rodapé ao vivo**: placa, memória de vídeo em uso, fila e espaço livre.

### Ajude a testar a sua placa

O FramesUI foi testado numa AMD Radeon RX 9070 e numa NVIDIA GeForce RTX 5070 Ti, as duas de 16 GB. Se você tem outra placa, principalmente de 8 a 12 GB, **[conte como rodou](https://github.com/joshsegatt/FramesUI/issues/new?template=tested-on-my-card.yml)**: leva dois minutos.

## Privacidade

- Tudo roda no seu computador. O motor só escuta em `127.0.0.1`, e as suas imagens, vídeos e textos ficam no PC. São três exceções, todas desligadas até você ligar: **Modelos pagos** (o que você escreve e coloca vai para o OpenRouter e para a empresa do modelo), a **Wikipédia** do Agente (só as palavras da busca) e os **agentes de fora**, por MCP (o agente pode ler o seu Histórico e ver prévias dos resultados; se o modelo dele rodar na internet, isso vai para a empresa dele).
- O FramesUI usa a internet para baixar o motor, os modelos que você escolher e as atualizações (conferidas no GitHub). Ao colar o link de um modelo, ele lê aquela página no Hugging Face ou no Civitai. Alguns nós de extensão baixam modelos do Hugging Face quando você os usa; a página Extensões avisa quais.
- **Copiar diagnóstico** (em Ajustes e na tela de erro) junta versões, placa e os últimos erros, sem a sua pasta nem o seu nome. Nada é enviado: você cola onde quiser.

## Atualizações

O FramesUI confere as versões publicadas aqui no GitHub, ao abrir e de tempos em tempos, e avisa quando há uma nova. Baixar é o seu clique, a não ser que você ligue **Atualizar sozinho** em Ajustes; depois, **Reiniciar e atualizar** instala. Histórico, modelos e extensões ficam na pasta de dados e não se perdem.

## Atalhos

| Onde | Atalho | O que faz |
|---|---|---|
| Imagem e Vídeo | `Ctrl + Enter` | Gera |
| Imagem e Vídeo | Arrastar uma foto, ou `Ctrl + V` | Abre a foto (no Vídeo: imagem inicial) |
| Editor de nós | `Ctrl + Enter` | Executa (de novo, entra na fila) |
| Editor de nós | `/` ou dois cliques no fundo | Busca de nós |
| Editor de nós | `Ctrl + Z` / `Ctrl + Y` | Desfaz / refaz |
| Editor de nós | `Ctrl + C` / `Ctrl + X` / `Ctrl + V` / `Ctrl + D` | Copia, recorta, cola, duplica |
| Editor de nós | `Ctrl + A` / `Ctrl + G` | Seleciona tudo / agrupa |
| Editor de nós | `Shift` + arrastar no fundo | Seleção por área |
| Editor de nós | `Ctrl + O` / `Ctrl + S` | Abre / salva fluxo |

## Como funciona

O FramesUI é a casca: um app Electron com interface e editor de nós próprios. A geração é feita pelo **[Frames Engine](https://github.com/joshsegatt/frames-engine)**, o motor do próprio FramesUI: um fork do **[ComfyUI](https://github.com/Comfy-Org/ComfyUI)** que acompanha as versões dele, com poucas mudanças listadas e nós próprios, numa versão fixada. O FramesUI instala o motor numa pasta de dados (no disco com mais espaço), liga ele só neste computador e conversa com ele pela API local.

## Para desenvolvedores

```powershell
npm install
npm start            # abre o app (instala o motor na primeira vez)
npm test             # testes
npm run typecheck    # tipos
npm run verify       # abre o app real, gera imagens e salva prints em .verify/
npm run verify:first # primeira imagem, histórico grande e avisos, numa pasta de dados à parte
npm run verify:lang  # passa por todos os idiomas no app real
npm run verify:agent # o Agente no app real: plano, confirmação, execução
npm run verify:cloud    # modelos pagos contra um OpenRouter de mentira neste PC: chave, preço, clique duplo, falhas, fechar o app
npm run verify:batch    # uma pasta de imagens em Ampliar, Remover fundo e Editar, parando, fechando e falhando no caminho
npm run verify:sound    # uma música, uma foto que canta, arquivos do computador e as recusas, no app real
npm run verify:montage  # a montagem de uma luta e de um drama no app real: cortes, legendas, sem clarões, e um motor sem os nós da montagem
npm run verify:studios  # um filme em cada um dos outros estúdios, da ideia ao som final, no app real
npm run verify:carousel # kit da marca, um carrossel de 10 slides com a conferência do visual, exportação em pasta e .zip, e um panorama, no app real
npm run eval:director # o roteiro de 13 ideias de filme em 7 idiomas; --studio all para os outros estúdios; com --film, um filme inteiro pelo motor
npm run eval:agent   # quantas vezes o modelo local planeja certo (150 pedidos em 8 idiomas)
npm run eval:lips    # o quanto a boca acompanha o áudio, contra controles (-- --voices <pasta de .wav>)
npm run eval:talk    # as falas de um drama curto: ouvidas de volta, e sem palavras queimadas na imagem
npm run eval:music   # as músicas: tempo, silêncio, distorção e quanto da letra é ouvido de volta
npm run bench        # desempenho do editor de nós com 315 nós
npm run dist         # instalador do Windows em release/ (não publica nada)
```

Detalhes de arquitetura e regras do projeto: [`docs/architecture.md`](docs/architecture.md). Um resumo em inglês: [`docs/architecture-en.md`](docs/architecture-en.md).

### Traduções

O texto no código é em inglês, e cada idioma é um arquivo em [`src/locales`](src/locales). Achou uma frase estranha no seu idioma? Corrija nesse arquivo e abra um pull request. O `npm test` confere se não falta nada.

## Quem ajudou

O FramesUI é melhor por causa destas pessoas. Obrigado!

| Quem | O que fez |
|---|---|
| [<img src="https://github.com/AyushPaul26.png?size=80" width="40" alt=""><br>AyushPaul26](https://github.com/AyushPaul26) | Escreveu os testes da seleção de uma parte da foto por clique ou por texto. ([#174](https://github.com/joshsegatt/FramesUI/pull/174)) |
| [<img src="https://github.com/sogav21.png?size=80" width="40" alt=""><br>sogav21](https://github.com/sogav21) | Juntou os atalhos de teclado em [uma página do guia](https://joshsegatt.github.io/FramesUI/guide/shortcuts). ([#178](https://github.com/joshsegatt/FramesUI/pull/178)) |
| [<img src="https://github.com/epangar.png?size=80" width="40" alt=""><br>epangar](https://github.com/epangar) | Fez o projeto avisar de qual versão do Node.js ele precisa. ([#195](https://github.com/joshsegatt/FramesUI/pull/195)) |
| [<img src="https://github.com/Brilliancoder.png?size=80" width="40" alt=""><br>Brilliancoder](https://github.com/Brilliancoder) | Corrigiu um teste que falhava ao acaso em computadores ocupados. ([#203](https://github.com/joshsegatt/FramesUI/pull/203)) |
| [<img src="https://github.com/techkayacodes.png?size=80" width="40" alt=""><br>techkayacodes](https://github.com/techkayacodes) | Evitou que textos entre aspas alemãs, russas e japonesas fossem traduzidos por engano. ([#251](https://github.com/joshsegatt/FramesUI/pull/251)) |
| [<img src="https://github.com/justahumanbuddy.png?size=80" width="40" alt=""><br>justahumanbuddy](https://github.com/justahumanbuddy) | Criou um teste que protege os degradês dos GIFs. ([#252](https://github.com/joshsegatt/FramesUI/pull/252)) |
| [<img src="https://github.com/surya57596.png?size=80" width="40" alt=""><br>surya57596](https://github.com/surya57596) | Colocou os ícones do Kolors e do LongCat na página Modelos. ([#269](https://github.com/joshsegatt/FramesUI/pull/269)) |

Quer entrar nesta lista? Escolha uma das [issues abertas](https://github.com/joshsegatt/FramesUI/issues), que em geral não precisam de placa de vídeo, e leia [como contribuir](CONTRIBUTING.md) (em inglês).

O FramesUI é grátis. Se ele é útil para você, dá para [apoiar o projeto](https://github.com/sponsors/joshsegatt).

## Licença e créditos

O FramesUI é software livre sob a **[GPL-3.0](LICENSE)**.

- Motor: [Frames Engine](https://github.com/joshsegatt/frames-engine) (GPL-3.0), fork do [ComfyUI](https://github.com/Comfy-Org/ComfyUI) (GPL-3.0), de comfyanonymous e colaboradores.
- Editor de nós: [React Flow](https://github.com/xyflow/xyflow) (MIT).
- Ícones: [Phosphor Icons](https://phosphoricons.com) (MIT).
- Fonte: [Geist](https://vercel.com/font) (SIL OFL 1.1).

A licença vale para o código. O nome e o logo do FramesUI ficam de fora: uma versão modificada precisa de nome e logo próprios.

Avisos completos em [`NOTICE.md`](NOTICE.md).
