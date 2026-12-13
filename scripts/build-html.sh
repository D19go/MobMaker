#!/usr/bin/env bash
# Gera os HTML em dist/ aplicando os patches em cadeia sobre src/Forja-2.0-original.html.
# O resultado final (Criador Livre) é dist/Forja-de-Personagens-Criador-Livre.html.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
python3 build/patch_ps2.py
python3 build/patch_anim.py
python3 build/patch_glb.py
python3 build/patch_free.py
python3 build/patch_settings.py
python3 build/patch_import.py
echo "HTML final: dist/Forja-de-Personagens-Criador-Livre.html"
