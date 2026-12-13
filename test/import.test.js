// Importação unificada: o tipo vem do conteúdo, cada arquivo vai para o importador certo, erros dizem o que houve.
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree } = require("./free-helpers");

const tick = () => new Promise((r) => setTimeout(r, 5));
const HEAD = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0]).buffer;
const bytes = (s) => new TextEncoder().encode(s).buffer;
const file = (name, content) => {
  const buf = typeof content === "string" ? bytes(content) : content;
  return { name, size: buf.byteLength, arrayBuffer: async () => buf };
};
const BASE = { name: "Teste", base: "humano", parts: { head: "padrao" } };
const CHAR = JSON.stringify({ name: "Importado", base: "humano", parts: {} });
const CLIP = JSON.stringify({ nome: "Aceno", duracao: 2, fps: 30, loop: true, ease: "suave", keyframes: [{ tempo: 0, ossos: {} }, { tempo: 1, ossos: {} }] });
const toastOf = (a) => a.env.get("toast").textContent;
async function pick(a, id, files) { a.env.get(id).files = files; a.env.get(id).listeners.change[0](); await tick(); await tick(); }
const freeDoc = (a) => { a.click("mode-free"); a.env.frames(1); a.click("f-json"); };

function freeJson(a) {
  enterFree(a);
  a.add("Olho");
  return JSON.stringify(a.doc());
}

test("os seletores aceitam .glb e .json (inclusive .criatura.json) em todos os lugares", () => {
  const a = boot();
  for (const id of ["glb-file", "f-glb-file", "f-json-file", "imp-file", "imp-file-kf"]) {
    const acc = a.env.get(id).attributes && a.env.get(id).attributes.accept;
    assert.ok(acc === undefined || /\.glb/.test(acc) && /\.json/.test(acc), id + " " + acc);
  }
  const html = require("fs").readFileSync(require("path").join(__dirname, "..", "dist", "Forja-de-Personagens-Criador-Livre.html"), "utf8");
  for (const id of ["glb-file", "f-glb-file", "f-json-file", "imp-file", "imp-file-kf"]) {
    const m = new RegExp('<input type="file" id="' + id + '" accept="([^"]*)"').exec(html);
    assert.ok(m, "seletor " + id + " existe");
    assert.ok(/\.glb/.test(m[1]) && /\.json/.test(m[1]) && /gltf-binary/.test(m[1]) && /application\/json/.test(m[1]), id + ": " + m[1]);
  }
});

test("JSON de personagem aberto como arquivo no modo Personagem carrega o personagem", async () => {
  const a = boot();
  await pick(a, "imp-file", [file("meu.json", CHAR)]);
  assert.strictEqual(JSON.parse(a.env.store["forja.atual"]).name, "Importado");
  assert.match(toastOf(a), /Personagem carregado/);
});

test("JSON de personagem aberto no Criador Livre troca de modo e carrega", async () => {
  const a = boot();
  enterFree(a);
  await pick(a, "f-json-file", [file("outro.json", CHAR)]);
  assert.strictEqual(JSON.parse(a.env.store["forja.atual"]).name, "Importado");
  assert.strictEqual(a.env.get("mode-char").attrs["aria-pressed"], "true");
  assert.match(toastOf(a), /modo Personagem/);
});

test("JSON de criatura aberto no modo Personagem abre o Criador Livre e carrega", async () => {
  const a = boot();
  const json = freeJson(a);
  a.click("mode-char"); a.env.frames(1);
  a.click("f-new"); // limpa
  await pick(a, "imp-file", [file("bicho.criatura.json", json)]);
  assert.strictEqual(a.env.get("mode-free").attrs["aria-pressed"], "true");
  assert.ok(a.doc().instances.length >= 1, "criatura carregada");
});

test("clipe JSON entra no editor de keyframes, de qualquer modo", async () => {
  const a = boot();
  await pick(a, "imp-file-kf", [file("aceno-animacao.json", CLIP)]);
  assert.strictEqual(JSON.parse(a.env.store["forja.kf"]).nome, "Aceno");
  assert.match(toastOf(a), /Clipe carregado|keyframe|Clipe/i);
  const b = boot();
  enterFree(b);
  await pick(b, "f-json-file", [file("aceno-animacao.json", CLIP)]);
  assert.strictEqual(JSON.parse(b.env.store["forja.kf"]).nome, "Aceno");
  assert.strictEqual(b.env.get("mode-char").attrs["aria-pressed"], "true");
});

test(".glb: no Criador Livre vira peça; no modo Personagem vai para o leitor de corpo", async () => {
  const a = boot();
  const T = a.env.T;
  a.env.stats.fakeScene = () => { const g = new T.Group(); g.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({}))); return g; };
  enterFree(a);
  await pick(a, "imp-file", [file("garra.glb", HEAD)]);
  assert.strictEqual(a.env.get("f-assets").children.length, 1, "peça apareceu em Minhas peças");
  a.click("mode-char"); a.env.frames(1);
  const before = a.env.stats.loaded;
  await pick(a, "imp-file", [file("corpo.glb", HEAD)]);
  assert.strictEqual(a.env.stats.loaded, before + 1, "corpo foi para o leitor GLB do modo Personagem");
  assert.strictEqual(a.env.get("f-assets").children.length, 1, "e não virou peça do Criador Livre");
});

test("erros têm mensagem clara: JSON quebrado, JSON desconhecido, PNG, zip, vazio, texto qualquer, .gltf", async () => {
  const a = boot();
  const cases = [
    ["a.json", '{"name": "x", ', /corrompido ou incompleto/],
    ["b.json", '{"nada": 1}', /não reconheci este JSON/],
    ["c.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).buffer, /PNG é só uma imagem/],
    ["d.zip", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]).buffer, /\.zip/],
    ["e.json", new ArrayBuffer(0), /vazio/],
    ["f.txt", "olá mundo", /formato não reconhecido/],
    ["g.gltf", '{"asset":{"version":"2.0"},"meshes":[],"nodes":[],"scenes":[]}', /\.gltf|\.glb/],
  ];
  for (const [name, content, re] of cases) {
    await pick(a, "imp-file", [file(name, content)]);
    assert.match(toastOf(a), re, name);
    assert.ok(toastOf(a).startsWith(name + ":"), "a mensagem diz qual arquivo falhou: " + toastOf(a));
  }
  assert.strictEqual(JSON.parse(a.env.store["forja.atual"] || "{}").name === "Importado", false, "nada foi alterado por arquivo inválido");
});

test("arquivo grande demais e arquivo ilegível são recusados com aviso", async () => {
  const a = boot();
  await pick(a, "imp-file", [{ name: "grande.glb", size: 70 * 1024 * 1024, arrayBuffer: async () => HEAD }]);
  assert.match(toastOf(a), /grande\.glb: arquivo muito grande/);
  await pick(a, "imp-file", [{ name: "ruim.json", size: 10, arrayBuffer: async () => { throw new Error("x"); } }]);
  assert.match(toastOf(a), /ruim\.json: não consegui ler/);
});

test("várias peças .glb de uma vez entram no Criador Livre; o corpo do modo Personagem usa só um", async () => {
  const a = boot();
  const T = a.env.T;
  a.env.stats.fakeScene = () => { const g = new T.Group(); g.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({}))); return g; };
  enterFree(a);
  const H2 = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]).buffer;
  await pick(a, "f-glb-file", [file("a.glb", HEAD), file("b.glb", H2)]);
  assert.strictEqual(a.env.get("f-assets").children.length, 2);
  a.click("mode-char"); a.env.frames(1);
  await pick(a, "glb-file", [file("c.glb", HEAD), file("d.glb", HEAD)]);
  await tick();
  assert.match(toastOf(a), /um corpo GLB por vez/);
});

test("as caixas de texto também reconhecem o tipo certo e mantêm as mensagens antigas para texto inválido", async () => {
  const a = boot();
  a.env.get("json-box").value = "isto não é json";
  a.click("import-json");
  assert.match(toastOf(a), /não é um JSON válido/);
  a.env.get("json-box").value = '{"x":1}';
  a.click("import-json");
  assert.match(toastOf(a), /não descreve um personagem/);
  a.env.get("json-box").value = CLIP;
  a.click("import-json");
  assert.strictEqual(JSON.parse(a.env.store["forja.kf"]).nome, "Aceno", "clipe colado na caixa de personagem vai para o editor de keyframes");
  a.env.get("kf-json-box").value = CHAR;
  a.click("kf-json-load");
  assert.strictEqual(JSON.parse(a.env.store["forja.atual"]).name, "Importado", "personagem colado na caixa de clipes vai para o personagem");
  enterFree(a);
  a.env.get("f-json-box").value = "[1,2]";
  a.click("f-load");
  assert.match(toastOf(a), /Criador Livre/);
});
