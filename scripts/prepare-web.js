#!/usr/bin/env node
/* Prepara a pasta www/ que o Capacitor empacota no APK:
   - copia o HTML final da Forja;
   - troca os scripts do Three.js r128 (CDN) por cópias locais em www/vendor/three, para o app abrir sem internet;
   - injeta a ponte nativa (native-shim.js) para salvar arquivos no Android. */
"use strict";
const fs = require("fs");
const path = require("path");

const CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/([A-Za-z0-9_./-]+\.js)/g;

function prepare(opts) {
  const root = opts.root;
  const src = path.resolve(root, opts.src || "dist/Forja-de-Personagens-Criador-Livre.html");
  const out = path.resolve(root, opts.out || "www");
  const modules = path.resolve(root, opts.nodeModules || "node_modules");
  if (!fs.existsSync(src)) throw new Error("HTML não encontrado: " + src + " (rode scripts/build-html.sh antes)");
  let html = fs.readFileSync(src, "utf8");
  const files = [];
  html = html.replace(CDN, function (_, rel) { files.push(rel); return "vendor/three/" + rel; });
  if (!files.length) throw new Error("Nenhum script do Three.js r128 encontrado no HTML.");
  const uniq = Array.from(new Set(files));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  uniq.forEach(function (rel) {
    const from = path.join(modules, "three", rel), to = path.join(out, "vendor", "three", rel);
    if (!fs.existsSync(from)) throw new Error("Arquivo ausente no pacote three@0.128.0: " + rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  });
  if (html.split("<body>").length !== 2) throw new Error("Esperava exatamente um <body> no HTML.");
  html = html.replace("<body>", '<body><script src="native-shim.js"></script>');
  fs.writeFileSync(path.join(out, "index.html"), html);
  fs.copyFileSync(path.join(__dirname, "native-shim.js"), path.join(out, "native-shim.js"));
  return { out, vendored: uniq };
}

if (require.main === module) {
  const r = prepare({ root: path.resolve(__dirname, ".."), src: process.argv[2] });
  console.log("www pronto em " + r.out + " com " + r.vendored.length + " scripts do Three.js locais.");
}
module.exports = { prepare };
