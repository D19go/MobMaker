// Aba Visual do Criador Livre: estilo PS2 e resolução interna, sem tocar na geometria do projeto.
const test = require("node:test");
const assert = require("node:assert");
const { boot, enterFree } = require("./free-helpers");

function setup() {
  const a = boot();
  enterFree(a);
  a.add("Olho", 2);
  a.add("Cabeça");
  return a;
}
const meshes = (a) => { const out = []; a.freeRoot().traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
const tabs = (a) => a.env.get("free-tablist").children.map((c) => c.textContent);

test("a aba Visual existe na Criação Livre e mostra os estilos", () => {
  const a = setup();
  assert.ok(tabs(a).includes("Visual"), tabs(a).join(","));
  a.chip("free-tablist", "Visual").listeners.click[0]();
  assert.strictEqual(a.env.get("ftab-visual").hidden, false);
  assert.strictEqual(a.env.get("ftab-pecas").hidden, true);
  const labels = a.env.get("f-styles").children.map((c) => c.textContent);
  assert.deepStrictEqual(labels, ["Moderno", "PS2"]);
  assert.strictEqual(a.chip("f-styles", "Moderno").attrs["aria-pressed"], "true");
});

test("escolher PS2 na Criação Livre restiliza as peças e não altera o documento", () => {
  const a = setup();
  const before = JSON.stringify(a.doc());
  const nMeshes = meshes(a).length;
  assert.ok(nMeshes > 0);
  assert.ok(meshes(a).every((m) => m.receiveShadow === true), "moderno: recebe sombra");
  a.chip("f-styles", "PS2").listeners.click[0]();
  assert.strictEqual(a.env.store["forja.estilo"], "ps2", "estilo persistido");
  assert.strictEqual(a.chip("f-styles", "PS2").attrs["aria-pressed"], "true");
  assert.strictEqual(a.env.get("f-ps2-opts").hidden, false, "ajustes do PS2 aparecem");
  const after = meshes(a);
  assert.strictEqual(after.length, nMeshes, "mesma quantidade de peças");
  assert.ok(after.every((m) => m.receiveShadow === false), "PS2: sem sombra recebida (peças reconstruídas no estilo)");
  assert.strictEqual(JSON.stringify(a.doc()), before, "geometria/documento do projeto intactos");
  a.chip("f-styles", "Moderno").listeners.click[0]();
  assert.ok(meshes(a).every((m) => m.receiveShadow === true), "voltar ao moderno restaura");
  assert.strictEqual(JSON.stringify(a.doc()), before);
  assert.strictEqual(a.env.get("f-ps2-opts").hidden, true);
});

test("o controle de resolução interna do PS2 muda, persiste e fica sincronizado com o do modo Personagem", () => {
  const a = setup();
  a.chip("f-styles", "PS2").listeners.click[0]();
  a.env.get("f-ps2-scale").value = "0.35";
  a.fire("f-ps2-scale", "input");
  assert.strictEqual(a.env.get("o-f-ps2").textContent, "35%");
  assert.strictEqual(a.env.get("o-ps2").textContent, "35%", "mesmo valor do painel do Personagem");
  a.fire("f-ps2-scale", "change");
  assert.strictEqual(a.env.store["forja.ps2escala"], "0.35");
  a.env.get("f-ps2-scale").value = "5";
  a.fire("f-ps2-scale", "input");
  assert.strictEqual(a.env.get("o-f-ps2").textContent, "85%", "limitado ao máximo");
  a.env.get("f-ps2-scale").value = "0";
  a.fire("f-ps2-scale", "input");
  assert.strictEqual(a.env.get("o-f-ps2").textContent, "30%", "limitado ao mínimo");
  // o ajuste feito no modo Personagem aparece na aba Visual
  a.click("mode-char"); a.env.frames(1);
  a.env.get("ps2-scale").value = "0.6";
  a.fire("ps2-scale", "input");
  assert.strictEqual(a.env.get("o-f-ps2").textContent, "60%");
});

test("o estilo escolhido é lembrado ao reabrir", () => {
  const a = setup();
  a.chip("f-styles", "PS2").listeners.click[0]();
  const store = Object.assign({}, a.env.store);
  const b = boot(store);
  enterFree(b);
  assert.strictEqual(b.chip("f-styles", "PS2").attrs["aria-pressed"], "true");
  assert.strictEqual(b.env.get("f-ps2-opts").hidden, false);
});
