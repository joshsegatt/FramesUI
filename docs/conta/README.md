# Conta do FramesUI: como ligar

O código da conta está pronto e testado contra um servidor de mentira, mas **escondido**: sem o endereço do projeto em `ACCOUNT` (`src/engine/account.mjs`), nada aparece em Ajustes. Falta criar o projeto, que é do dono.

## Por que Supabase

- Código aberto (Apache-2.0), feito sobre o Postgres e o GoTrue. Se um dia o plano grátis não servir, o mesmo banco roda num servidor próprio, sem mudar o app.
- O plano grátis basta para começar. Ele pausa o projeto depois de uma semana sem uso. Confira os limites de hoje na página de preços deles.
- O app fala com ele por HTTP, sem biblioteca nova.

## Passos

1. Crie o projeto em supabase.com, numa região da União Europeia (os emails são dados pessoais).
2. No SQL Editor, rode `docs/conta/schema.sql`.
3. Em Authentication > Email Templates, em **Magic Link** e em **Confirm signup**, o texto precisa ter `{{ .Token }}`: é o código que a pessoa digita no app. Sem isso chega só um link, que o app não usa.
4. Em Authentication > Providers > Email, deixe o código com 6 números e a validade em 10 minutos.
5. Em Authentication > SMTP, ligue um serviço de email seu. O de teste do Supabase manda pouquíssimos por hora.
6. Em Project Settings > API Keys, copie o endereço do projeto e a chave **publicável** (`sb_publishable_...`) para `ACCOUNT`. A secreta nunca vai para o app nem para o repositório.
7. Rode `npm test` e entre com um email seu.

## Antes de abrir para o público

- Uma política de privacidade que diga: o que é guardado (o email e a data), para quê, onde, e como apagar (Ajustes > Conta > Apagar conta).
- Conferir com duas contas de teste que uma não lê a linha da outra.

## O que a conta não faz ainda

Só entra, sai e apaga. O campo `plan` existe para o Pro, mas nada no app olha para ele, e nenhum pagamento está ligado.
