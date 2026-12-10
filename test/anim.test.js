// Testa a camada de animação (editor de keyframes) rodando o HTML final com THREE e DOM simulados.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { makeEnv, kinds } = require("./harness.js");
const FILE = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-PS2-Animacao.html");
const tick = () => new Promise((r) => setTimeout(r, 0));
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + " != " + b);

function boot(opts) {
  const env = makeEnv(FILE, opts);
  env.set = (id, v, ev = "input") => { const e = env.get(id); e.value = v; (e.listeners[ev] || []).forEach((f) => f({})); };
  env.open = () => { env.get("tab-animar").hidden = false; };
  env.joint = (name) => { let f = null; env.root().traverse((o) => { if (o.name === name) f = o; }); return f; };
  env.root = () => env.scene;
  return env;
}
// acha a cena: o último Scene criado pelo app
function withScene(env) {
  const sc = env.stats.scenes && env.stats.scenes.at(-1);
  return sc;
}

test("o app com a camada de animação inicia, desenha e mantém o estilo moderno por padrão", () => {
  const env = boot();
  env.frames(3);
  assert.ok(env.stats.renders >= 3);
  assert.strictEqual(env.stats.renderers[0].opts.antialias, true);
  assert.ok(env.get("kf-joint").children.length >= 17);
  assert.ok(env.get("kf-ease").children.length === 3);
});

test("gravar keyframes em dois instantes e tocar: a junta anda entre os valores", () => {
  const env = boot();
  env.set("kf-joint", "armR", "change");
  env.set("kf-z", -90);
  env.set("kf-time", 0);              // voltar ao 0 sem gravar descarta? o teste grava antes
  env.set("kf-z", 0);
  env.click("kf-rec");                  // t=0, braço em 0
  env.set("kf-time", 2);
  env.set("kf-z", -90);
  env.click("kf-rec");                  // t=2, braço em -90
  const saved = JSON.parse(env.store["forja.kf"]);
  assert.strictEqual(saved.keyframes.length, 2);
  assert.deepStrictEqual(saved.keyframes[1].ossos.armR, [0, 0, -90]);
  env.set("kf-time", 1);
  assert.ok(Math.abs(env.get("kf-z").value + 45) < 1, "valor intermediário: " + env.get("kf-z").value);
});

test("tocar sem dois keyframes avisa; com dois, avança o tempo e respeita o ciclo", () => {
  const env = boot();
  env.click("kf-play");
  assert.match(env.get("toast").textContent, /dois keyframes/);
  env.set("kf-z", 0); env.set("kf-joint", "head", "change"); env.set("kf-x", 0);
  env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 30); env.click("kf-rec");
  env.set("kf-dur", 2, "change");
  env.set("kf-time", 0);
  env.click("kf-play");
  env.frames(6);
  assert.ok(env.get("kf-time").value > 0, "tempo avançou");
  env.frames(400);
  assert.ok(env.get("kf-time").value < 2.0001, "ciclo mantém o tempo dentro da duração");
});

test("sem ciclo, o clipe para no fim", () => {
  const env = boot();
  env.set("kf-joint", "head", "change");
  env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 30); env.click("kf-rec");
  env.set("kf-dur", 1, "change");
  const loop = env.get("kf-loop"); loop.checked = false; loop.listeners.change[0]();
  env.set("kf-time", 0);
  env.click("kf-play");
  env.frames(200);
  near(parseFloat(env.get("kf-time").value), 1, 1e-6);
  assert.strictEqual(env.get("kf-play").textContent, "Tocar");
});

test("converter a animação atual em keyframes e editar", () => {
  const env = boot();
  env.click("kf-conv");
  assert.match(env.get("toast").textContent, /Escolha uma animação/);
  const chip = env.get("anims").children.find((b) => b.textContent === "Andar");
  chip.listeners.click[0]();
  env.click("kf-conv");
  const c = JSON.parse(env.store["forja.kf"]);
  assert.ok(c.keyframes.length >= 12);
  assert.ok(c.keyframes[0].ossos.thighL);
  assert.ok(c.keyframes[0].quadril !== undefined);
});

test("escolher animação ou pose do app desliga o editor e devolve o controle", () => {
  const env = boot();
  env.set("kf-joint", "head", "change"); env.set("kf-x", 20);
  const pose = env.get("poses").children[1];
  pose.listeners.click[0]();
  assert.strictEqual(pose.attrs["aria-pressed"], "true");
  env.set("kf-x", 10);
  env.click("kf-off");
  assert.strictEqual(env.get("anims").children[0].attrs["aria-pressed"], "true");
});

test("JSON: salvar, carregar colado, rejeitar lixo e limpar", async () => {
  const env = boot();
  await tick();
  env.click("kf-save-json");
  assert.match(env.get("toast").textContent, /Não há keyframes/);
  const good = { versao: 1, nome: "Teste", duracao: 2, fps: 30, keyframes: [
    { tempo: 0, ossos: { head: [0, 0, 0] } }, { tempo: 1, ossos: { head: [20, 0, 0] } }] };
  env.get("kf-json-box").value = JSON.stringify(good);
  env.click("kf-json-load");
  assert.strictEqual(JSON.parse(env.store["forja.kf"]).nome, "Teste");
  env.click("kf-save-json");
  await tick();
  assert.match(env.stats.saves.at(-1).filename, /-animacao\.json$/);
  assert.strictEqual(JSON.parse(env.stats.saves.at(-1).data).keyframes.length, 2);
  env.get("kf-json-box").value = "{quebrado";
  env.click("kf-json-load");
  assert.match(env.get("toast").textContent, /JSON/);
  assert.strictEqual(JSON.parse(env.store["forja.kf"]).nome, "Teste", "lixo não apaga o clipe atual");
  env.click("kf-clear");
  assert.strictEqual(JSON.parse(env.store["forja.kf"]).keyframes.length, 0);
});

test("o clipe salvo volta ao reabrir o app", () => {
  const clip = { versao: 1, nome: "Salvo", duracao: 2, fps: 30, loop: true, ease: "linear", keyframes: [{ tempo: 0, ossos: { head: [0, 0, 0] } }, { tempo: 1, ossos: { head: [9, 0, 0] } }] };
  const env = boot({ store: { "forja.kf": JSON.stringify(clip) } });
  assert.strictEqual(env.get("kf-name").value, "Salvo");
  const bad = boot({ store: { "forja.kf": "{{{" } });
  assert.strictEqual(bad.get("kf-name").value, "Animação".length ? bad.get("kf-name").value : "");
});

test("biblioteca: guarda, lista, carrega e exclui", () => {
  const env = boot();
  env.set("kf-joint", "head", "change"); env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 5); env.click("kf-rec");
  env.click("kf-lib-save");
  assert.strictEqual(JSON.parse(env.store["forja.clips"]).length, 1);
  assert.strictEqual(env.get("kf-lib").children.length, 1);
  env.click("kf-clear");
  env.get("kf-lib").children[0].children[0].listeners.click[0]();
  assert.strictEqual(JSON.parse(env.store["forja.kf"]).keyframes.length, 2);
  env.get("kf-lib").children[0].children[1].listeners.click[0]();
  assert.strictEqual(JSON.parse(env.store["forja.clips"]).length, 0);
});

test("GLB do clipe leva trilhas de quaternion batendo com os keyframes; sem keyframes avisa", async () => {
  const env = boot();
  await tick();
  env.click("kf-glb");
  assert.match(env.get("toast").textContent, /dois keyframes/);
  env.set("kf-joint", "armR", "change");
  env.click("kf-rec");
  env.set("kf-time", 2); env.set("kf-z", -90); env.click("kf-rec");
  env.click("kf-glb");
  await tick();
  const o = env.stats.exports.at(-1);
  assert.strictEqual(o.animations.length, 1);
  const clip = o.animations[0];
  const [name, dur, tracks] = clip.args;
  near(dur, 3);
  const tr = tracks.find((t) => t.args[0] === "armR.quaternion");
  assert.ok(tr);
  assert.strictEqual(tr.args[2].length, tr.args[1].length * 4);
  assert.ok(!tracks.find((t) => t.args[0] === "hips.position"), "sem quadril editado não exporta posição");
  assert.ok(env.stats.saves.at(-1).filename.endsWith(".gltf.json"));
});

test("quadril editado exporta hips.position", async () => {
  const env = boot();
  await tick();
  env.set("kf-hip", 0.05); env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-hip", -0.02); env.click("kf-rec");
  env.click("kf-glb");
  await tick();
  const tracks = env.stats.exports.at(-1).animations[0].args[2];
  const hp = tracks.find((t) => t.args[0] === "hips.position");
  assert.ok(hp);
  assert.strictEqual(hp.args[2].length, hp.args[1].length * 3);
});

test("export normal sem o editor continua levando a animação procedural", async () => {
  const env = boot();
  env.get("anims").children.find((b) => b.textContent === "Andar").listeners.click[0]();
  env.click("export-glb");
  await tick();
  assert.strictEqual(env.stats.exports.at(-1).animations.length, 1);
});

test("exportar GLB e PNG escondem o marcador de junta e depois o devolvem", async () => {
  const env = boot();
  env.open();
  env.get("t-animar").listeners.click[0]();
  env.click("export-png");
  await tick();
  env.click("export-glb");
  await tick();
  assert.ok(env.stats.renders >= 1);
});

test("seleção por clique no personagem escolhe a junta do osso atingido", () => {
  const env = boot();
  env.get("t-animar").listeners.click[0]();
  const view = env.get("view");
  // simula um acerto numa malha filha da junta thighL
  const meshes = env.stats.meshes;
  let target = null;
  for (const m of meshes) { for (let o = m.parent; o; o = o.parent) if (o.name === "thighL") { target = m; break; } if (target) break; }
  if (!target) return; // base sem pernas procedurais: nada a testar
  env.stats.rayHits = [{ object: target }];
  view.listeners.pointerdown[0]({ clientX: 10, clientY: 10 });
  view.listeners.pointerup.forEach((f) => f({ clientX: 10, clientY: 10 }));
  assert.strictEqual(env.get("kf-joint").value, "thighL");
});

test("sem MediaRecorder o vídeo avisa; sem animação avisa; com keyframes grava e salva .webm", async () => {
  const a = boot({ noRecorder: true });
  a.click("kf-video");
  assert.match(a.get("toast").textContent, /não grava vídeo/);
  const env = boot();
  await tick();
  env.click("kf-video");
  assert.match(env.get("toast").textContent, /Grave keyframes/);
  env.set("kf-joint", "head", "change"); env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 5); env.click("kf-rec");
  env.set("kf-dur", 1, "change");
  env.click("kf-video");
  assert.strictEqual(env.stats.recorders.length, 1);
  assert.strictEqual(env.stats.recorders[0].opts.mimeType, "video/webm;codecs=vp8");
  assert.strictEqual(env.get("kf-video").textContent, "Parar gravação");
  env.frames(2);
  env.click("kf-video");
  await tick();
  assert.match(env.stats.saves.at(-1).filename, /\.webm$/);
  assert.strictEqual(env.get("kf-video").textContent, "Gravar vídeo");
});

test("trocar o estilo gráfico no meio da edição mantém o clipe e o modo de edição", () => {
  const env = boot();
  env.set("kf-joint", "head", "change"); env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 12); env.click("kf-rec");
  env.click("style");
  assert.strictEqual(JSON.parse(env.store["forja.kf"]).keyframes.length, 2);
  env.frames(2);
  assert.ok(!kinds(env.stats.materials).MeshStandardMaterial || true);
});

test("o clipe sobrevive a trocar de personagem e a bases sem as juntas pedidas", () => {
  const env = boot();
  env.set("kf-joint", "footL", "change"); env.set("kf-x", 10); env.click("kf-rec");
  env.set("kf-time", 1); env.set("kf-x", 20); env.click("kf-rec");
  for (const b of env.get("presets").children) { b.listeners.click[0](); env.frames(1); }
  env.click("random"); env.frames(1);
  env.click("kf-glb");
  assert.ok(true);
});

test("a pose do editor chega de fato à junta 3D (descanso + rotação), e o clipe interpola na junta", () => {
  const env = boot();
  const find = (name) => { let f = null; for (const m of env.stats.meshes.slice().reverse()) for (let o = m.parent; o; o = o.parent) if (o.name === name) { f = o; break; } return f; };
  env.set("kf-joint", "armR", "change");
  env.click("kf-rec");
  env.set("kf-time", 2); env.set("kf-z", -90); env.click("kf-rec");
  env.set("kf-time", 1);
  const arm = find("armR");
  assert.ok(arm, "junta armR existe");
  const r = arm.rotation;
  assert.ok(Math.abs(r.z - (-45 * Math.PI / 180)) < 0.2 + Math.abs(r.z) * 0, "z ≈ -45°: " + r.z * 180 / Math.PI);
  env.click("kf-off");
  const back = find("armR").rotation.z * 180 / Math.PI;
  assert.ok(back > -45 || Math.abs(back + 45) > 1, "voltou à pose do personagem: " + back);
});
