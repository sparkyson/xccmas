#!/bin/bash
set -euo pipefail

# Install Ollama if missing, start its local server, and download the local vision model.
MODEL="${OLLAMA_MODEL:-qwen3-vl:4b-instruct}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This setup script is for macOS." >&2
  exit 1
fi

if ! command -v ollama >/dev/null 2>&1; then
  echo "Installing Ollama using its official installer..."
  install_dir="$(mktemp -d "${TMPDIR:-/tmp}/ollama-install.XXXXXX")"
  trap 'rm -rf "$install_dir"' EXIT
  curl -fsSL https://ollama.com/install.sh -o "$install_dir/install.sh"
  /bin/sh "$install_dir/install.sh"
fi

if ! command -v ollama >/dev/null 2>&1; then
  echo "Ollama installation finished, but the ollama command is not on PATH. Install the macOS app from https://ollama.com/download and rerun." >&2
  exit 1
fi

if ! curl --silent --fail http://127.0.0.1:11434/api/version >/dev/null; then
  echo "Starting Ollama locally..."
  nohup ollama serve >"${TMPDIR:-/tmp}/xmas-ollama.log" 2>&1 </dev/null &
  ready=0
  for _ in {1..60}; do
    if curl --silent --fail http://127.0.0.1:11434/api/version >/dev/null; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ "$ready" != 1 ]]; then
    echo "Ollama did not start. Check ${TMPDIR:-/tmp}/xmas-ollama.log" >&2
    exit 1
  fi
fi

echo "Downloading local model: $MODEL"
ollama pull "$MODEL"
echo "Ready. Inference will run locally through http://127.0.0.1:11434."
