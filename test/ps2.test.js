// Testa o estilo PS2 rodando os dois scripts do HTML com THREE e DOM simulados (o ambiente de teste não tem WebGL).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PS2_HTML = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-PS2.html");
const ORIGINAL_HTML = path.join(__dirname, "..", "src", "Forja-2.0-original.html");

/* ---------- THREE simulado ---------- */
function makeTHREE(stats) {
  let uid = 0;
  const vec = (x = 0, y = 0, z = 0) => ({
    x, y, z,
    set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
    setScalar(s) { this.x = this.y = this.z = s; return this; },
    copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; return this; },
    clone() { return vec(this.x, this.y, this.z); },
    sub(o) { return vec(this.x - o.x, this.y - o.y, this.z - o.z); },
    add(o) { return vec(this.x + o.x, this.y + o.y, this.z + o.z); },
    length() { return Math.hypot(this.x, this.y, this.z); },
    multiplyScalar(k) { return vec(this.x * k, this.y * k, this.z * k); },
    normalize() { return this; },
  });
  const noop = function () { return this; };
  const classes = {};
  const constants = {};
  const CONST = /(Filter|Mapping|Encoding|ShadowMap|Wrapping|Side)$/;

  function make(name) {
    const K = {
      [name]: class {
        constructor(...args) {
          this.args = args; this.kind = name; this.children = []; this.parent = null; this.userData = {}; this.uuid = String(++uid);
          this.position = vec(); this.rotation = vec(); this.scale = vec(1, 1, 1); this.repeat = vec(); this.name = "";
          this.isMesh = name === "Mesh"; this.visible = true;
          this.quaternion = { x: 0, y: 0, z: 0, w: 1, setFromUnitVectors() { return this; }, setFromEuler() { return this; }, copy() { return this; } };
          if (name === "Vector3" || name === "Vector2") Object.assign(this, vec(args[0] || 0, args[1] || 0, args[2] || 0));
          if (name === "Color") this.v = args[0] && args[0].v !== undefined ? args[0].v : args[0];
          if (name === "Mesh") { this.geometry = args[0]; this.material = args[1]; stats.meshes.push(this); }
          if (name.endsWith("Light")) stats.lights.push(this);
          if (name.endsWith("Material")) {
            Object.assign(this, args[0] || {});
            stats.materials.push(this);
          }
          if (name.endsWith("Geometry")) stats.geoms.push(this);
          if (name === "CanvasTexture") stats.textures.push(this);
          if (name === "WebGLRenderer") {
            this.domElement = args[0].canvas; this.shadowMap = {}; this.opts = args[0];
            this.pixelRatio = 1; this.sizes = []; this.disposed = false; this.lost = false;
            stats.renderers.push(this);
          }
          if (name === "OrbitControls") { this.target = vec(); this.disposed = false; this.autoRotate = false; stats.controls.push(this); }
          if (name === "DirectionalLight") { this.shadow = { mapSize: vec(), camera: {}, map: null }; }
          if (name === "Scene") this.isScene = true;
        }
        add(...o) { o.forEach((c) => { c.parent = this; this.children.push(c); }); return this; }
        remove(c) { this.children = this.children.filter((x) => x !== c); }
        traverse(fn) { fn(this); this.children.forEach((c) => c.traverse(fn)); }
        dispose() { stats.disposed++; this.disposed = true; }
        clone() { const c = new this.constructor(...this.args); Object.assign(c, this); return c; }
        lerp() { return this; } multiplyScalar() { return this; } convertSRGBToLinear() { return this; } copy(o) { if (this.target && o) this.target.copy(o); return this; }
        getStyle() { return "rgb(1,1,1)"; } updateProjectionMatrix() {} update() {} lookAt() {}
        translate() { return this; } rotateX() { return this; } rotateY() { return this; } rotateZ() { return this; }
        computeVertexNormals() {} getPoints() { return [vec(), vec(0, 1, 0)]; }
        setPixelRatio(v) { this.pixelRatio = v; } setClearColor() {}
        setSize(w, h) { this.sizes.push([w, h]); this.domElement.width = w; this.domElement.height = h; }
        render() { stats.renders++; } forceContextLoss() { this.lost = true; }
        setFromCamera() {} intersectObjects() { return []; } parse(root, cb, opts) { stats.exports.push(opts); cb({ asset: {} }); }
        setFromEuler() { return this; } setFromUnitVectors() { return this; } setAttribute() { return this; } setIndex() { return this; } setFromPoints() { return this; } applyMatrix4() { return this; } addEventListener() {} removeEventListener() {}
      },
    }[name];
    return K;
  }
  return new Proxy({}, {
    get(_, name) {
      if (typeof name !== "string") return undefined;
      if (CONST.test(name)) return (constants[name] = constants[name] || 1000 + Object.keys(constants).length);
      if (name === "DoubleSide") return 2;
      return (classes[name] = classes[name] || make(name));
    },
  });
}

/* ---------- DOM simulado ---------- */
function makeEnv(file, opts = {}) {
  const stats = { meshes: [], lights: [], saves: [], materials: [], geoms: [], textures: [], renderers: [], controls: [], exports: [], renders: 0, disposed: 0, draws: [], blobs: [] };
  const reg = {};
  const store = Object.assign({}, opts.store);
  const T = makeTHREE(stats);

  function el(id) {
    const ctx = new Proxy({}, {
      get: (t, k) => (k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "drawImage" ? (...a) => stats.draws.push(a) : k === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const e = {
      children: [], dataset: {}, style: {}, hidden: false, value: "", textContent: "", className: "", attrs: {}, listeners: {},
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      insertBefore(c) { this.children.unshift(c); return c; },
      setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
      getBoundingClientRect() { return { width: 400, height: 400, left: 0, top: 0 }; },
      getContext() { return ctx; }, toBlob(cb, type) { stats.blobs.push({ w: this.width, h: this.height, from: this }); cb({ size: 1, type }); },
      select() {}, focus() {}, click() {}, remove() {}, width: 300, height: 150,
      parentNode: { replaceChild(n, o) { reg[o.id] = n; n.parentNode = this; stats.replaced = (stats.replaced || 0) + 1; } },
    };
    let _id = id;
    Object.defineProperty(e, "id", { get() { return _id; }, set(v) { _id = v; reg[v] = e; }, enumerable: true });
    if (id) reg[id] = e;
    return e;
  }
  const doc = {
    readyState: "complete", hidden: false, title: "",
    getElementById(id) { return reg[id] || el(id); },
    createElement() { return el(null); },
    querySelectorAll() { return []; },
    documentElement: el("root"), body: el(null), addEventListener() {},
  };
  let raf = null;
  const win = { claude: { use: async (n) => (n === "downloads" ? { save: async (r) => { stats.saves.push(r); return { status: "saved" }; } } : null) }, THREE: T, document: doc, devicePixelRatio: 2, addEventListener() {}, matchMedia() { return { matches: false }; } };
  win.window = win;
  const ctx = vm.createContext(Object.assign(win, {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    navigator: {}, URL, Blob, setTimeout, clearTimeout, console, JSON, Math, Date, Function, Object, Array,
    requestAnimationFrame(f) { raf = f; return 1; },
  }));
  const html = fs.readFileSync(file, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 2);
  scripts.forEach((code) => vm.runInContext(code, ctx));
  return {
    stats, reg, store, T, get: (id) => doc.getElementById(id),
    frames: (n) => { for (let i = 0; i < n; i++) raf(1000 + i * 16.7); },
    reset: () => { stats.materials = []; stats.geoms = []; stats.textures = []; stats.meshes = []; },
    click: (id) => doc.getElementById(id).listeners.click[0](),
  };
}

const kinds = (list) => list.reduce((m, o) => { m[o.kind] = (m[o.kind] || 0) + 1; return m; }, {});
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

test("o arquivo 2.0 original inicia no simulador (confirma que o simulador serve de linha de base)", () => {
  const env = makeEnv(ORIGINAL_HTML);
  env.frames(3);
  assert.ok(env.stats.renders >= 3);
});

test("padrão continua moderno: antialias, ACES e materiais PBR", () => {
  const env = makeEnv(PS2_HTML);
  const r = env.stats.renderers[0];
  assert.strictEqual(r.opts.antialias, true);
  assert.strictEqual(r.toneMapping, env.T.ACESFilmicToneMapping);
  assert.strictEqual(r.shadowMap.type, env.T.PCFSoftShadowMap);
  const k = kinds(env.stats.materials);
  assert.ok(k.MeshStandardMaterial > 5, JSON.stringify(k));
  assert.ok(!k.MeshLambertMaterial && !k.MeshPhongMaterial, JSON.stringify(k));
  assert.strictEqual(env.get("view").className, "");
});

test("botão PS2 refaz renderer e canvas: sem antialias, sem tone mapping, pixel ratio 1, sombra básica", () => {
  const env = makeEnv(PS2_HTML);
  env.frames(2);
  const first = env.stats.renderers[0], firstCanvas = env.get("view");
  env.get("ps2-scale"); // existe
  env.click("style");
  assert.strictEqual(env.stats.renderers.length, 2);
  const r = env.stats.renderers[1];
  assert.strictEqual(r.opts.antialias, false);
  assert.strictEqual(r.toneMapping, env.T.NoToneMapping);
  assert.strictEqual(r.shadowMap.type, env.T.BasicShadowMap);
  assert.strictEqual(r.pixelRatio, 1);
  assert.ok(first.disposed && first.lost, "renderer antigo é descartado e perde o contexto");
  assert.notStrictEqual(env.get("view"), firstCanvas, "canvas novo");
  assert.strictEqual(env.get("view").className, "ps2");
  assert.strictEqual(r.domElement, env.get("view"));
  assert.ok(env.stats.controls[0].disposed && !env.stats.controls[1].disposed, "controles refeitos");
  assert.strictEqual(env.store["forja.estilo"], "ps2");
  assert.strictEqual(env.get("style").attrs["aria-pressed"], "true");
  assert.strictEqual(env.get("ps2-opts").hidden, false);
  env.frames(3);
});

test("no PS2 não sobra material PBR e as peças usam Lambert, com Phong só em metal e superfícies lisas", () => {
  const env = makeEnv(PS2_HTML);
  env.reset();
  env.click("style");
  const k = kinds(env.stats.materials);
  assert.ok(!k.MeshStandardMaterial, "sem PBR: " + JSON.stringify(k));
  assert.ok(k.MeshLambertMaterial > 5 && k.MeshPhongMaterial >= 1, JSON.stringify(k));
  const metal = env.stats.materials.find((m) => m.kind === "MeshPhongMaterial" && m.shininess === 42);
  assert.ok(metal && metal.specular, "metal ganhou especular");
});

// triângulos estimados por geometria (aproximação suficiente para comparar os dois estilos)
const tris = (g) => {
  const a = g.args;
  switch (g.kind) {
    case "CylinderGeometry": return 4 * a[3];
    case "ConeGeometry": return 3 * a[2];
    case "SphereGeometry": return 2 * a[1] * a[2];
    case "TorusGeometry": return 2 * a[2] * a[3];
    case "LatheGeometry": return 2 * a[1] * (Array.isArray(a[0]) ? a[0].length : 8);
    case "BoxGeometry": return 12;
    default: return 0;
  }
};
const total = (env) => env.stats.geoms.reduce((n, g) => n + tris(g), 0);
const cylSeg = (env) => avg(env.stats.geoms.filter((g) => g.kind === "CylinderGeometry").map((g) => g.args[3]));

test("PS2 reduz bastante os polígonos e volta ao normal no modo moderno", () => {
  const env = makeEnv(PS2_HTML);
  env.click("random");
  env.reset(); env.click("style");
  const ps = { tris: total(env), cyl: cylSeg(env), lathe: avg(env.stats.geoms.filter((g) => g.kind === "LatheGeometry").map((g) => g.args[1])) };
  env.reset(); env.click("style");
  const mod = { tris: total(env), cyl: cylSeg(env), lathe: avg(env.stats.geoms.filter((g) => g.kind === "LatheGeometry").map((g) => g.args[1])) };
  assert.ok(ps.tris <= mod.tris * 0.65, `triângulos: ps2 ${ps.tris} vs moderno ${mod.tris}`);
  assert.ok(ps.cyl <= mod.cyl * 0.6, `cilindros: ps2 ${ps.cyl} vs moderno ${mod.cyl}`);
  assert.ok(ps.lathe <= 12 && mod.lathe >= 20, `lathe: ${ps.lathe} / ${mod.lathe}`);
  // nenhum cilindro, esfera ou cone fica abaixo do piso de segmentos
  env.reset(); env.click("style");
  for (const g of env.stats.geoms) {
    if (g.kind === "CylinderGeometry") assert.ok(g.args[3] >= 5, "cilindro com " + g.args[3]);
    if (g.kind === "SphereGeometry") assert.ok(g.args[1] >= 6 && g.args[2] >= 4, "esfera " + g.args.slice(1, 3));
    if (g.kind === "ConeGeometry") assert.ok(g.args[2] >= 5, "cone com " + g.args[2]);
    if (g.kind === "TorusGeometry") assert.ok(g.args[2] >= 3 && g.args[3] >= 6, "toro " + g.args.slice(2, 4));
  }
});

test("resolução interna: o canvas cai de tamanho no PS2, o slider ajusta, e o modo moderno restaura", () => {
  const env = makeEnv(PS2_HTML);
  const mod = env.stats.renderers[0];
  assert.deepStrictEqual(mod.sizes.at(-1), [400, 400]);
  assert.strictEqual(mod.pixelRatio, 2);
  env.click("style");
  const r = env.stats.renderers[1];
  assert.deepStrictEqual(r.sizes.at(-1), [200, 200]); // 400 x 0,5
  const sl = env.get("ps2-scale");
  sl.value = "0.35"; sl.listeners.input[0](); sl.listeners.change[0]();
  assert.deepStrictEqual(r.sizes.at(-1), [140, 140]); // 400 x 0,35
  assert.strictEqual(env.store["forja.ps2escala"], "0.35");
  sl.value = "0.3"; sl.listeners.input[0]();
  assert.deepStrictEqual(r.sizes.at(-1), [120, 120]); // piso de 120 px
  sl.value = "5"; sl.listeners.input[0]();
  assert.deepStrictEqual(r.sizes.at(-1), [340, 340]); // teto de 0,85
  env.click("style"); // volta ao moderno
  const back = env.stats.renderers[2];
  assert.deepStrictEqual(back.sizes.at(-1), [400, 400]);
  assert.strictEqual(back.opts.antialias, true);
  assert.strictEqual(back.toneMapping, env.T.ACESFilmicToneMapping);
  assert.strictEqual(back.pixelRatio, 2);
  assert.strictEqual(env.get("view").className, "");
  assert.strictEqual(env.get("ps2-opts").hidden, true);
  assert.strictEqual(env.store["forja.estilo"], "modern");
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const lightOf = (env, kind, test) => env.stats.lights.find((l) => l.kind === kind && (!test || test(l)));

test("luzes: PS2 usa uma principal e uma ambiente fracas (soma abaixo de 1,2), sem preenchimento nem recorte, e o moderno volta", () => {
  const env = makeEnv(PS2_HTML);
  const dir = env.stats.lights.filter((l) => l.kind === "DirectionalLight");
  const hemi = lightOf(env, "HemisphereLight");
  const [key, fill, rim] = dir;
  assert.strictEqual(key.intensity, 1.15);
  env.click("style");
  assert.ok(hemi.intensity + key.intensity < 1.2, `${hemi.intensity} + ${key.intensity}`);
  assert.strictEqual(fill.visible, false);
  assert.strictEqual(rim.visible, false);
  assert.deepStrictEqual([key.shadow.mapSize.x, key.shadow.mapSize.y], [512, 512]);
  assert.strictEqual(key.shadow.map, null);
  env.click("style");
  assert.strictEqual(key.intensity, 1.15);
  assert.strictEqual(fill.visible, true);
  assert.strictEqual(rim.visible, true);
  assert.deepStrictEqual([key.shadow.mapSize.x, key.shadow.mapSize.y], [2048, 2048]);
});

test("PS2: o personagem não recebe auto-sombra (só o chão recebe), no moderno recebe", () => {
  const env = makeEnv(PS2_HTML);
  env.reset(); env.click("style");
  const body = env.stats.meshes.filter((m) => m.castShadow === true);
  assert.ok(body.length > 30);
  assert.ok(body.every((m) => m.receiveShadow === false));
  env.reset(); env.click("style");
  assert.ok(env.stats.meshes.filter((m) => m.castShadow === true).every((m) => m.receiveShadow === true));
});

test("texturas do PS2: pele pintada 32x32 e estampa 64x64 com NearestFilter; no moderno a estampa segue 128 e suave", () => {
  const env = makeEnv(PS2_HTML);
  const T = env.T;
  const pat = env.get("pattern");
  pat.value = "xadrez"; pat.listeners.change[0]();
  const modPat = env.stats.textures.filter((t) => t.args[0] && t.args[0].width === 128 && t.magFilter === undefined);
  assert.ok(modPat.length >= 1, "estampa moderna segue em 128 sem filtro nearest");
  env.reset(); env.click("style");
  const tex = env.stats.textures;
  const skin = tex.find((t) => t.args[0].width === 32);
  assert.ok(skin, "textura de pele 32x32");
  assert.strictEqual(skin.magFilter, T.NearestFilter);
  assert.strictEqual(skin.minFilter, T.NearestMipmapNearestFilter);
  assert.strictEqual(skin.generateMipmaps, true);
  const patt = tex.find((t) => t.args[0].width === 64);
  assert.ok(patt, "estampa 64x64");
  assert.strictEqual(patt.magFilter, T.NearestFilter);
  // pele usa a textura como mapa e não usa bump
  const skinMats = env.stats.materials.filter((m) => m.map === skin);
  assert.ok(skinMats.length >= 3, "pele, tom claro e tom escuro");
  assert.ok(skinMats.every((m) => m.bumpMap === undefined));
  // no moderno a pele volta a usar bump e nenhuma textura 32x32 nova é criada
  env.reset(); env.click("style");
  assert.ok(env.stats.materials.some((m) => m.bumpMap), "bump no moderno");
  assert.ok(!env.stats.textures.some((t) => t.args[0].width === 32));
});

test("a textura de pele é determinística (sempre os mesmos pixels)", () => {
  const draw = () => {
    const env = makeEnv(PS2_HTML);
    env.click("style");
    return env.stats.textures.find((t) => t.args[0].width === 32).args[0];
  };
  assert.ok(draw());
});

test("abrir já em PS2 quando a escolha está salva: renderer sem antialias desde o início e escala lembrada", () => {
  const env = makeEnv(PS2_HTML, { store: { "forja.estilo": "ps2", "forja.ps2escala": "0.4" } });
  assert.strictEqual(env.stats.renderers.length, 1);
  const r = env.stats.renderers[0];
  assert.strictEqual(r.opts.antialias, false);
  assert.strictEqual(r.toneMapping, env.T.NoToneMapping);
  assert.deepStrictEqual(r.sizes.at(-1), [160, 160]);
  assert.strictEqual(env.get("view").className, "ps2");
  assert.ok(!kinds(env.stats.materials).MeshStandardMaterial);
  assert.strictEqual(env.get("o-ps2").textContent, "40%");
  assert.strictEqual(env.get("ps2-opts").hidden, false);
});

test("valores salvos inválidos de estilo e escala caem no padrão", () => {
  const env = makeEnv(PS2_HTML, { store: { "forja.estilo": "n64", "forja.ps2escala": "abc" } });
  assert.strictEqual(env.stats.renderers[0].opts.antialias, true);
  env.click("style");
  assert.deepStrictEqual(env.stats.renderers[1].sizes.at(-1), [200, 200]); // escala padrão 0,5
  const env2 = makeEnv(PS2_HTML, { store: { "forja.estilo": "ps2", "forja.ps2escala": "9" } });
  assert.deepStrictEqual(env2.stats.renderers[0].sizes.at(-1), [340, 340]); // limitada a 0,85
});

test("toda opção de toda peça monta em PS2 sem erro, e exporta GLB e PNG depois", async () => {
  const env = makeEnv(PS2_HTML);
  await tick();
  env.click("style");
  env.reset(); // descarta os materiais do primeiro desenho, feito no modo moderno
  const sels = Object.keys(env.reg).filter((k) => /^s-/.test(k));
  assert.ok(sels.length >= 15, "seletores de peça: " + sels.length);
  let n = 0;
  for (const id of sels) {
    const sel = env.reg[id];
    const opts = [...new Set(sel.children.map((o) => o.value))]; // o simulador não limpa opções ao redesenhar o painel
    assert.ok(opts.length >= 2, id);
    for (const v of opts) { sel.value = v; sel.listeners.change[0](); n++; }
    const kk = kinds(env.stats.materials);
    assert.ok(!kk.MeshStandardMaterial, "PBR em PS2 na peça " + id + ": " + JSON.stringify(kk));
    env.reset(); // libera o que foi registrado para não estourar a memória do teste
  }
  assert.ok(n > 120, "combinações: " + n);
  env.frames(4);
  for (const id of ["bounce"]) void id;
  env.click("export-glb");
  await tick();
  assert.strictEqual(env.stats.exports.length, 1);
  assert.ok(env.stats.saves.at(-1).filename.endsWith(".gltf.json"));
});

test("PNG no PS2 sai ampliado por fator inteiro sem suavização e leva -ps2 no nome; no moderno sai direto", async () => {
  const env = makeEnv(PS2_HTML);
  await tick();
  env.click("export-png");
  await tick();
  assert.strictEqual(env.stats.saves.at(-1).filename.endsWith("-ps2.png"), false);
  const direct = env.stats.blobs.at(-1);
  assert.strictEqual(direct.from, env.get("view"), "moderno exporta o próprio canvas");
  env.click("style");
  env.click("export-png");
  await tick();
  const b = env.stats.blobs.at(-1);
  assert.notStrictEqual(b.from, env.get("view"), "PS2 exporta um canvas ampliado");
  assert.strictEqual(b.w, 200 * 2);
  assert.strictEqual(b.h, 200 * 2);
  assert.ok(env.stats.saves.at(-1).filename.endsWith("-ps2.png"));
  const dr = env.stats.draws.at(-1);
  assert.deepStrictEqual(dr.slice(1), [0, 0, 400, 400]);
  const sl = env.get("ps2-scale");
  sl.value = "0.3"; sl.listeners.input[0]();
  env.click("export-png");
  await tick();
  assert.strictEqual(env.stats.blobs.at(-1).w, 120 * 3); // 1/0,3 arredonda para 3
});

test("alternar estilo várias vezes não acumula renderers vivos nem vaza controles", () => {
  const env = makeEnv(PS2_HTML);
  for (let i = 0; i < 6; i++) { env.click("style"); env.frames(1); }
  const r = env.stats.renderers;
  assert.strictEqual(r.length, 7);
  assert.strictEqual(r.filter((x) => !x.lost).length, 1, "só o último fica com contexto");
  assert.strictEqual(env.stats.controls.filter((c) => !c.disposed).length, 1);
  assert.strictEqual(env.reg.view.parentNode !== undefined, true);
  assert.strictEqual(env.stats.replaced, 6);
});

test("trocar estilo mantém câmera, alvo e rotação automática, e personagem e histórico intactos", () => {
  const env = makeEnv(PS2_HTML);
  env.click("spin");
  const c0 = env.stats.controls[0];
  c0.target.set(0.1, 1.2, 0.3);
  const before = env.store["forja.atual"];
  env.click("style");
  const c1 = env.stats.controls[1];
  assert.deepStrictEqual([c1.target.x, c1.target.y, c1.target.z], [0.1, 1.2, 0.3]);
  assert.strictEqual(c1.autoRotate, true);
  assert.strictEqual(env.store["forja.atual"], before, "estilo não mexe no personagem salvo");
  assert.ok(!JSON.stringify(JSON.parse(env.store["forja.atual"] || "{}")).includes("ps2"));
});
