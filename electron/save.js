/* Salvar arquivo no Windows: janela nativa "Salvar como" (escolhe pasta e nome). Separado do main.js para poder ser testado. */
"use strict";
const path = require("path");

function cleanName(n) {
  const base = String(n || "arquivo").split(/[\\/]/).pop().replace(/[:*?"<>|]+/g, "-").trim();
  return base || "arquivo";
}
function filtersFor(name) {
  const ext = path.extname(name).replace(".", "").toLowerCase();
  const out = [];
  if (ext) out.push({ name: ext.toUpperCase(), extensions: [ext] });
  out.push({ name: "Todos os arquivos", extensions: ["*"] });
  return out;
}
/* deps: { dialog, fs, win, defaultDir } injetados para teste */
async function saveFile(deps, req) {
  try {
    const name = cleanName(req && req.name);
    if (!req || !req.data || typeof req.data.length !== "number" || req.data.length === 0) return { error: "arquivo vazio" };
    const r = await deps.dialog.showSaveDialog(deps.win || null, { defaultPath: deps.defaultDir ? path.join(deps.defaultDir, name) : name, filters: filtersFor(name) });
    if (r.canceled || !r.filePath) return { canceled: true };
    await deps.fs.promises.writeFile(r.filePath, Buffer.from(req.data));
    return { path: r.filePath };
  } catch (e) {
    return { error: String(e && e.message ? e.message : e) };
  }
}
module.exports = { saveFile, cleanName, filtersFor };
