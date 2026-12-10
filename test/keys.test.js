const test = require("node:test");
const assert = require("node:assert");
const K = require("../src/keys.js");
const fs = require("fs"), vm = require("vm");
const html = fs.readFileSync(__dirname + "/../dist/Forja-de-Personagens-PS2.html", "utf8");
const coreSrc = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
const sb = { window: {}, console }; sb.self = sb.window; vm.createContext(sb); vm.runInContext(coreSrc, sb);
const C = sb.window.ForjaCore || sb.ForjaCore;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + " != " + b);

function base() {
  let c = K.newClip("t"); c.duracao = 4; c.ease = "linear";
  c = K.record(c, 0, { armR: [0, 0, 0] }, 0, { armR: true }).clip;
  c = K.record(c, 2, { armR: [0, 0, -90] }, 0, { armR: true }).clip;
  return c;
}

test("interpola linear entre keyframes e segura as pontas", () => {
  const c = base();
  near(K.sample(c, 1).joints.armR[2], -45);
  near(K.sample(c, -5).joints.armR[2], 0);
  near(K.sample(c, 3.9).joints.armR[2], -90);
});
test("suave e degrau mudam a curva; suave é simétrica", () => {
  const c = base(); c.ease = "suave";
  near(K.sample(c, 1).joints.armR[2], -45);
  assert.ok(Math.abs(K.sample(c, 0.5).joints.armR[2]) < 22.5);
  c.ease = "degrau";
  near(K.sample(c, 1.9).joints.armR[2], 0);
  near(K.sample(c, 2).joints.armR[2], -90);
});
test("trilhas são por junta: keyframe que não cita a junta não interrompe a interpolação", () => {
  let c = base();
  c = K.record(c, 1, { armR: [0, 0, -45], headX: 0, head: [10, 0, 0] }, 0, { head: true }).clip;
  near(K.sample(c, 1).joints.head[0], 10);
  near(K.sample(c, 3).joints.head[0], 10); // só um keyframe mencionou a cabeça: segura
  assert.strictEqual(c.keyframes.length, 3);
});
test("gravar no mesmo instante substitui; instantes são ajustados ao fps", () => {
  let c = base();
  c = K.record(c, 2.004, { armR: [0, 0, -30] }, 0, { armR: true }).clip;
  assert.strictEqual(c.keyframes.length, 2);
  near(K.sample(c, 2).joints.armR[2], -30);
});
test("limites: ângulos e duração são contidos, lixo é rejeitado", () => {
  assert.deepStrictEqual(K.cleanRot([999, -999, "x"]), [180, -180, 0]);
  assert.strictEqual(K.sanitize("{ruim").ok, false);
  assert.strictEqual(K.sanitize({ keyframes: 3 }).ok, false);
  const r = K.sanitize({ nome: " X ", duracao: 9999, fps: 1, keyframes: [
    { tempo: 0, ossos: { head: [1, 2, 3], asa: [1, 1, 1] } }, { tempo: "a" }, null, { tempo: 0, ossos: { armL: [5, 0, 0] } }] });
  assert.ok(r.ok);
  assert.strictEqual(r.clip.nome, "X");
  assert.strictEqual(r.clip.duracao, 60);
  assert.strictEqual(r.clip.fps, 12);
  assert.strictEqual(r.clip.keyframes.length, 1);
  assert.deepStrictEqual(Object.keys(r.clip.keyframes[0].ossos).sort(), ["armL", "head"]);
  assert.ok(r.notices.length);
});
test("round-trip de JSON preserva o clipe", () => {
  const c = base();
  const back = K.sanitize(JSON.stringify(c));
  assert.deepStrictEqual(back.clip, c);
});
test("mover, excluir, mudar duração e fechar ciclo", () => {
  let c = base();
  assert.ok(K.moveKey(c, 1, 0).error);
  c = K.moveKey(c, 1, 3).clip;
  near(c.keyframes[1].tempo, 3);
  const loop = K.closeLoop(c);
  assert.strictEqual(loop.clip.keyframes.length, 3);
  near(loop.clip.keyframes[2].tempo, 4);
  near(K.sample(loop.clip, 4).joints.armR[2], 0);
  assert.strictEqual(K.setDuration(loop.clip, 2).keyframes.length, 1);
  assert.strictEqual(K.removeKey(c, 0).keyframes.length, 1);
  assert.ok(K.closeLoop(K.newClip()).error);
});
test("quadril: só aparece quando editado e é interpolado", () => {
  let c = K.newClip(); c.ease = "linear";
  c = K.record(c, 0, { head: [0, 0, 0] }, 0.1, { head: true, _quadril: true }).clip;
  c = K.record(c, 1, { head: [0, 0, 0] }, 0.3, { head: true }).clip;
  assert.ok(K.hasHips(c));
  near(K.sample(c, 0.5).hipsY, 0.2);
});
test("espelho troca L e R e inverte Y e Z", () => {
  assert.strictEqual(K.mirrorName("armL"), "armR");
  assert.strictEqual(K.mirrorName("head"), "head");
  assert.deepStrictEqual(K.mirrorRot([10, 20, -30]), [10, -20, 30]);
});
test("converter animação procedural dá keyframes editáveis que reproduzem o ciclo", () => {
  const c = K.fromProcedural(C.animate, "andar", C.ANIMS.andar.period, 1, 16, "Andar");
  assert.ok(c.keyframes.length === 17);
  c.ease = "linear";
  for (const t of [0, 0.3, 0.55, 0.9]) {
    const a = C.animate("andar", t, 1), s = K.sample(c, t);
    near(s.joints.thighL[0], a.joints.thighL[0], 2.5);
  }
  assert.strictEqual(K.fromProcedural(C.animate, "nenhuma", 0, 1), null);
});
test("bake gera amostras regulares do começo ao fim", () => {
  const c = base(), b = K.bake(c);
  assert.strictEqual(b.times.length, 4 * 30 + 1);
  near(b.times.at(-1), 4);
  near(b.frames[60].joints.armR[2], -90);
});

test("junta que entra depois do começo é presa em zero no primeiro keyframe (o movimento parte do descanso)", () => {
  let c = K.newClip(); c.ease = "linear"; c.duracao = 4;
  c = K.record(c, 0, { head: [0, 0, 0] }, 0, { head: true }).clip;
  c = K.record(c, 2, { armR: [0, 0, -90], head: [0, 0, 0] }, 0, { armR: true }).clip;
  near(K.sample(c, 0).joints.armR[2], 0);
  near(K.sample(c, 1).joints.armR[2], -45);
  // quadril novo depois do começo também parte de zero
  c = K.record(c, 3, { armR: [0, 0, -90] }, 0.1, { _quadril: true }).clip;
  near(K.sample(c, 0).hipsY, 0);
  near(K.sample(c, 3).hipsY, 0.1);
});
