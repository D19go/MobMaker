// Testa a aba "Corpo GLB" com um GLTFLoader simulado que devolve um esqueleto em T-pose.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { makeEnv } = require("./harness.js");
const R = require("../src/rig.js");
const Q = R.q;
const FILE = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-Completa.html");
const tick = () => new Promise((r) => setTimeout(r, 0));
const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) < e, a + " != " + b);

let uid = 0;
function makeFake(opts = {}) {
  const sx = (s) => (s === "L" ? 1 : -1);
  const defs = [["pelvis", null, [0, 1, 0]], ["spine_01", "pelvis", [0, 1.1, 0]], ["spine_02", "spine_01", [0, 1.3, 0]], ["neck_01", "spine_02", [0, 1.5, 0]], ["head", "neck_01", [0, 1.6, 0]]];
  ["L", "R"].forEach((s) => {
    const l = s.toLowerCase();
    defs.push(["upperarm_" + l, "spine_02", [sx(s) * 0.2, 1.5, 0]], ["lowerarm_" + l, "upperarm_" + l, [sx(s) * 0.5, 1.5, 0]], ["hand_" + l, "lowerarm_" + l, [sx(s) * 0.8, 1.5, 0]],
      ["thigh_" + l, "pelvis", [sx(s) * 0.1, 0.95, 0]], ["calf_" + l, "thigh_" + l, [sx(s) * 0.1, 0.5, 0]], ["foot_" + l, "calf_" + l, [sx(s) * 0.1, 0.08, 0.05]]);
  });
  const bones = {}, list = [];
  const mk = (name, parent, pos) => {
    const o = { uuid: "u" + ++uid, name, isBone: true, parent: null, children: [], pos,
      position: { x: 0, y: pos[1], z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; } },
      quaternion: { x: 0, y: 0, z: 0, w: 1, set(a, b, c, d) { this.x = a; this.y = b; this.z = c; this.w = d; } },
      getWorldQuaternion(q) { q.x = 0; q.y = 0; q.z = 0; q.w = 1; return q; }, // repouso com eixos locais alinhados ao mundo
      getWorldPosition(v) { v.x = this.pos[0]; v.y = this.pos[1]; v.z = this.pos[2]; return v; },
      traverse(fn) { fn(this); this.children.forEach((c) => c.traverse(fn)); },
    };
    return o;
  };
  defs.forEach(([n, p, pos]) => { const b = mk(n, p, pos); bones[n] = b; list.push(b); if (p) { b.parent = bones[p]; bones[p].children.push(b); } });
  const mesh = { uuid: "u" + ++uid, name: "corpo", isMesh: true, parent: null, children: [], geometry: { index: { count: 3000 }, attributes: {}, dispose() {} },
    material: { color: 1, map: { magFilter: 1, minFilter: 2, dispose() {} }, dispose() {} },
    morphTargetDictionary: { sorriso: 0, nariz: 1 }, morphTargetInfluences: [0, 0],
    quaternion: { x: 0, y: 0, z: 0, w: 1 }, position: { x: 0, y: 0, z: 0 },
    getWorldQuaternion(q) { q.x = q.y = q.z = 0; q.w = 1; return q; }, getWorldPosition(v) { v.x = v.y = v.z = 0; return v; },
    traverse(fn) { fn(this); }, dispose() {} };
  const root = { uuid: "u" + ++uid, name: "Scene", parent: null, isObject3D: true, children: [bones.pelvis, mesh], scale: { multiplyScalar() {} }, position: { x: 0, y: 0, z: 0 },
    updateMatrixWorld() {}, quaternion: { x: 0, y: 0, z: 0, w: 1 },
    getWorldQuaternion(q) { q.x = q.y = q.z = 0; q.w = 1; return q; }, getWorldPosition(v) { v.x = v.y = v.z = 0; return v; },
    traverse(fn) { fn(this); bones.pelvis.traverse(fn); fn(mesh); } };
  bones.pelvis.parent = root; mesh.parent = root;
  if (opts.noBones) { root.children = [mesh]; root.traverse = function (fn) { fn(this); fn(mesh); }; }
  return { scene: root, root, bones, mesh, animations: opts.noClips ? [] : [{ name: "walk" }, { name: "idle" }] };
}

function boot(fakeOpts) {
  const fake = makeFake(fakeOpts);
  const actions = [];
  const env = makeEnv(FILE, { extra: (stats) => ({
    GLTFLoader: class { parse(buf, p, ok, err) { if (fakeOpts && fakeOpts.fail) err(new Error("quebrado")); else ok(fake); } },
    Box3: class { setFromObject() { this.min = { y: 0 }; this.max = { y: 1.78 }; return this; } getSize(v) { v.y = 1.78; return v; } },
    AnimationMixer: class { constructor() { this.updates = 0; stats.mixer = this; } update() { this.updates++; } stopAllAction() { stats.stopped = (stats.stopped || 0) + 1; }
      clipAction(c) { const a = { c, reset() { return a; }, play() { a.played = true; return a; } }; actions.push(a); return a; } },
  }) });
  env.fake = fake; env.actions = actions;
  env.get("glb-norm").checked = true; // o HTML marca a caixa por padrão; o simulador não lê o atributo
  env.load = async (bytes = "glTF....") => {
    const buf = new TextEncoder().encode(bytes).buffer;
    env.get("glb-file").files = [{ name: "corpo.glb", size: buf.byteLength, arrayBuffer: () => Promise.resolve(buf) }];
    env.get("glb-file").listeners.change[0]();
    await tick(); await tick();
  };
  env.set = (id, v, ev = "input") => { const e = env.get(id); e.value = v; (e.listeners[ev] || []).forEach((f) => f({})); };
  return env;
}
// rotação de mundo de um osso a partir das locais atuais (como o Three.js)
function worldOf(fake, name) {
  const b = fake.bones[name], q = [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w];
  return b.parent && b.parent.isBone ? Q.norm(Q.mul(worldOf(fake, b.parent.name), q)) : q;
}
const dirOf = (fake, bone, child) => {
  const a = fake.bones[bone].pos, c = fake.bones[child].pos, d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d);
  return Q.rot(worldOf(fake, bone), d.map((v) => v / l));
};

test("carrega o GLB, reconhece as 17 juntas e mostra o resumo", async () => {
  const env = boot();
  await tick();
  await env.load();
  assert.match(env.get("glb-info").textContent, /17\/17/);
  assert.match(env.get("glb-info").textContent, /1\.000 triângulos|1000 triângulos/);
  assert.match(env.get("toast").textContent, /17 de 17/);
  assert.strictEqual(env.get("glb-clips").children.length, 2);
  assert.strictEqual(env.get("glb-morph").children.length, 2);
});

test("com o corpo em T-pose, o repouso endireitado deixa os braços para baixo; o editor de keyframes os move com os mesmos eixos", async () => {
  const env = boot();
  await tick(); await env.load();
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [0, -1, 0]);
  env.set("kf-joint", "armR", "change");
  env.set("kf-z", -90);
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [-1, 0, 0]);
  env.set("kf-z", 0); env.set("kf-x", -90);
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [0, 0, 1]);
});
function nearDir(a, b) { a.forEach((v, i) => near(v, b[i], 1e-4)); }

test("desmarcar 'endireitar' reproduz o repouso do arquivo (braços em T)", async () => {
  const env = boot();
  await tick(); await env.load();
  const c = env.get("glb-norm"); c.checked = false; c.listeners.change[0]();
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [-1, 0, 0]);
  c.checked = true; c.listeners.change[0]();
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [0, -1, 0]);
});

test("as animações procedurais e as poses da Forja também movem o GLB", async () => {
  const env = boot();
  await tick(); await env.load();
  env.get("poses").children.find((b) => b.textContent === "Pose T").listeners.click[0]();
  nearDir(dirOf(env.fake, "upperarm_l", "lowerarm_l"), [1, 0, 0]);
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [-1, 0, 0]);
  env.get("anims").children.find((b) => b.textContent === "Andar").listeners.click[0]();
  env.frames(30);
  const q = env.fake.bones.thigh_l.quaternion;
  assert.ok(Math.abs(q.x) + Math.abs(q.y) + Math.abs(q.z) > 1e-3, "coxa se mexe no andar");
});

test("clipes do arquivo: tocar pausa a Forja, parar devolve o controle e restaura o repouso", async () => {
  const env = boot();
  await tick(); await env.load();
  env.get("glb-clips").children[0].listeners.click[0]();
  assert.strictEqual(env.actions.length, 1);
  assert.ok(env.actions[0].played);
  env.frames(5);
  assert.ok(env.stats.mixer.updates >= 4, "mixer avança");
  const before = env.fake.bones.upperarm_r.quaternion.x;
  env.set("kf-joint", "armR", "change"); env.set("kf-z", -90);
  assert.strictEqual(env.fake.bones.upperarm_r.quaternion.x, before, "a Forja não mexe no osso durante o clipe");
  env.fake.bones.thigh_l.quaternion.x = 0.9; // simula o clipe sujando um osso
  env.click("glb-stop");
  near(env.fake.bones.thigh_l.quaternion.x, 0);
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [-1, 0, 0]); // o keyframe volta a valer
});

test("morph targets: escolher, ajustar e zerar", async () => {
  const env = boot();
  await tick(); await env.load();
  env.get("glb-morph").value = "nariz";
  env.get("glb-morph").listeners.change[0]();
  env.set("glb-morph-val", 0.5);
  assert.strictEqual(env.fake.mesh.morphTargetInfluences[1], 0.5);
  assert.strictEqual(env.fake.mesh.morphTargetInfluences[0], 0);
  env.click("glb-morph-reset");
  assert.deepStrictEqual(env.fake.mesh.morphTargetInfluences, [0, 0]);
});

test("exportar GLB com o corpo importado usa a hierarquia dele e trilhas com os nomes dos ossos dele", async () => {
  const env = boot();
  await tick(); await env.load();
  env.set("kf-joint", "armR", "change"); env.click("kf-rec");
  env.set("kf-time", 2); env.set("kf-z", -90); env.click("kf-rec");
  env.click("kf-glb");
  await tick();
  assert.strictEqual(env.stats.exportRoots.at(-1), env.fake.root);
  const tracks = env.stats.exports.at(-1).animations[0].args[2];
  const t = tracks.find((x) => x.args[0] === "upperarm_r.quaternion");
  assert.ok(t, tracks.map((x) => x.args[0]).join(","));
  assert.strictEqual(t.args[2].length, t.args[1].length * 4);
  // o último quadro da trilha é o braço aberto: aplica nos locais e confere a direção
  const last = t.args[2].slice(-4);
  Object.assign(env.fake.bones.upperarm_r.quaternion, { x: last[0], y: last[1], z: last[2], w: last[3] });
  nearDir(dirOf(env.fake, "upperarm_r", "lowerarm_r"), [-1, 0, 0]);
});

test("animação procedural também exporta com os ossos do GLB", async () => {
  const env = boot();
  await tick(); await env.load();
  env.get("anims").children.find((b) => b.textContent === "Andar").listeners.click[0]();
  env.click("export-glb");
  await tick();
  const tracks = env.stats.exports.at(-1).animations[0].args[2].map((x) => x.args[0]);
  assert.ok(tracks.includes("thigh_l.quaternion") && tracks.includes("pelvis.position"), tracks.join(","));
});

test("estilo PS2 troca os materiais do GLB por Lambert com textura sem suavização, e o moderno devolve os originais", async () => {
  const env = boot();
  await tick(); await env.load();
  const orig = env.fake.mesh.material;
  env.click("style");
  assert.strictEqual(env.fake.mesh.material.kind, "MeshLambertMaterial");
  assert.strictEqual(orig.map.magFilter, env.T.NearestFilter);
  env.click("style");
  assert.strictEqual(env.fake.mesh.material, orig);
  assert.strictEqual(orig.map.magFilter, env.T.LinearFilter);
});

test("voltar ao corpo da Forja remove o GLB e devolve o controle", async () => {
  const env = boot();
  await tick(); await env.load();
  env.click("glb-off");
  assert.strictEqual(env.get("glb-info").textContent, "Nenhum GLB carregado.");
  env.click("export-glb");
  await tick();
  assert.notStrictEqual(env.stats.exportRoots.at(-1), env.fake.root);
});

test("arquivos inválidos, GLB quebrado e GLB sem esqueleto não derrubam o app", async () => {
  let env = boot();
  await tick();
  await env.load("não é glb");
  assert.match(env.get("toast").textContent, /não é um \.glb/);
  env = boot({ fail: true });
  await tick(); await env.load();
  assert.match(env.get("toast").textContent, /Não consegui ler/);
  env = boot({ noBones: true, noClips: true });
  await tick(); await env.load();
  assert.match(env.get("glb-info").textContent, /0\/17/);
  assert.match(env.get("glb-clips").children[0].textContent, /não traz clipes/);
  env.set("kf-joint", "armR", "change"); env.set("kf-z", 30);
  env.frames(3);
  env.click("glb-off");
});

test("sem GLTFLoader o app avisa em vez de quebrar", async () => {
  const env = makeEnv(FILE);
  const buf = new TextEncoder().encode("glTF....").buffer;
  env.get("glb-file").files = [{ name: "a.glb", size: 8, arrayBuffer: () => Promise.resolve(buf) }];
  env.get("glb-file").listeners.change[0]();
  await tick(); await tick();
  assert.ok(env.get("toast").textContent.length > 0);
});
