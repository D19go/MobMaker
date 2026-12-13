#!/usr/bin/env bash
# Depois de "npx cap add android": instala o plugin próprio (salvar com seletor de pasta e rotação de tela)
# e garante que a atividade não seja recriada ao girar a tela (nada se perde com a rotação).
set -euo pipefail
cd "$(dirname "$0")/.."
PKG_DIR=android/app/src/main/java/com/forjadepersonagens/app
test -d "$PKG_DIR" || { echo "Pasta do pacote não encontrada: $PKG_DIR"; exit 1; }
cp android-native/ForjaNativePlugin.java "$PKG_DIR/ForjaNativePlugin.java"
cp android-native/MainActivity.java "$PKG_DIR/MainActivity.java"
MANIFEST=android/app/src/main/AndroidManifest.xml
grep -q 'android:configChanges="[^"]*orientation' "$MANIFEST" || { echo "Manifesto sem configChanges de orientação"; exit 1; }
grep -q 'screenSize' "$MANIFEST" || { echo "Manifesto sem screenSize em configChanges"; exit 1; }
# sem screenOrientation fixa no manifesto: quem decide é o plugin (a preferência salva)
sed -i 's/android:screenOrientation="[^"]*"//' "$MANIFEST"
echo "Plugin nativo instalado em $PKG_DIR"
