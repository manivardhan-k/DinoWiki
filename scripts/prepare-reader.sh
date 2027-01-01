#!/usr/bin/env bash
# Run from the repository root. The demo and CI use the same frozen inputs.
set -eu
if ! command -v uv >/dev/null; then
  echo "Install uv (https://docs.astral.sh/uv/) and run setup again. For the atlas alone, run npm run dev." >&2
  exit 1
fi

cd services/ml
uv sync --locked
reader() {
  .venv/bin/python -m "dinowiki_ml.$1" "${@:2}"
}

echo "Preparing the catalog and search models. Verified files are reused."
reader corpus
reader corpus --catalog
for model in minilm bge; do
  reader embeddings provision "$model"
  reader embeddings build "$model"
  reader embeddings build "$model" --catalog
  reader embeddings build "$model" --catalog --include-supplementary
done

echo "Checking the paper archive and building the literature index."
reader papers fetch
reader papers verify
reader paper_passages build
reader embeddings build minilm --literature
reader embeddings build bge --literature
