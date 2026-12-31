#!/usr/bin/env bash
# Lê o PR e deixa o comentário na saída "text" do passo (.github/workflows/review.yml). Falha do modelo não reprova o PR, mas é dita no
# comentário: silêncio passaria por "sem problemas".
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [ -z "${MISTRAL_API_KEY:-}" ]; then
  echo '::notice::No MISTRAL_API_KEY secret: this pull request was not read.'
  exit 0
fi

work=$(mktemp -d)
MOST=400000
git diff "$BASE...HEAD" -- . ':(exclude)package-lock.json' ':(exclude).github/review/requirements.txt' > "$work/all.diff"
# O corte por tamanho pode cair no meio de uma letra com acento, e o Vibe recusa texto que não é UTF-8.
{ head -c "$MOST" "$work/all.diff" | iconv -c -f utf-8 -t utf-8 || true; } > "$work/diff"

python3 -m venv "$work/venv"
"$work/venv/bin/pip" install --quiet --disable-pip-version-check --require-hashes --no-deps --only-binary :all: -r "$here/requirements.txt"
export VIBE_HOME="$work/home"
mkdir "$VIBE_HOME"
cp "$here/config.toml" "$VIBE_HOME/"

# O teto é em tokens (texto lido e escrito, somando todos os passos): o Vibe não sabe o preço deste modelo, conta zero, e um teto em
# dinheiro nunca pararia. Uma leitura comum gastou 251 mil.
# O erro do serviço vem no stderr com a resposta dele, e o registro daqui é público: só o código de saída aparece.
code=0
"$work/venv/bin/vibe" --prompt-file "$work/diff" --system-prompt-file "$here/prompt.md" --enabled-tools read_file --approval-policy ask \
  --max-turns 20 --max-tokens 400000 --time-limit 300 --output-dir "$work/out" --output text > "$work/answer" 2> /dev/null || code=$?
echo "vibe: exit $code"
# Quanto a leitura gastou, para acompanhar a cota.
jq -c '{outcome, steps, usage}' "$work/out/export.json" || true

{
  if [ "$code" = 0 ] && grep -q '[^[:space:]]' "$work/answer"; then
    # Nenhum nome citado pelo modelo avisa uma pessoa de verdade.
    head -c 20000 "$work/answer" | sed $'s/@/@\u200b/g'
    [ "$(wc -c < "$work/all.diff")" -le "$MOST" ] || printf '\n\n_This change is too large: only its first part was read._'
  else
    echo "The automatic review did not run this time (code $code). Nothing was checked."
  fi
  printf '\n\n<sub>Automatic review by Mistral. It can be wrong.</sub>\n'
} > "$work/comment"
end="end-$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
{ echo "text<<$end"; cat "$work/comment"; echo "$end"; } >> "$GITHUB_OUTPUT"
