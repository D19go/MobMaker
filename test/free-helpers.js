// Criador Livre ligado à interface: roda os scripts do HTML com THREE e DOM simulados (sem WebGL).
const path = require("path");
const { makeEnv } = require("./harness");

const FILE = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-Criador-Livre.html");

const extra = (stats) => ({
  TransformControls: class {
    constructor(cam, dom) {
      this.kind = "TransformControls"; this.cam = cam; this.dom = dom; this.listeners = {}; this.visible = false; this.enabled = true;
      this.object = undefined; this.mode = "translate"; this.space = "world"; this.snaps = {}; this.children = []; this.userData = {};
      (stats.tcs = stats.tcs || []).push(this);
    }
    attach(o) { this.object = o; this.visible = true; }
    detach() { this.object = undefined; this.visible = false; }
    setMode(m) { this.mode = m; } setSpace(s) { this.space = s; } setSize() {}
    setTranslationSnap(v) { this.snaps.t = v; } setRotationSnap(v) { this.snaps.r = v; } setScaleSnap(v) { this.snaps.s = v; }
    dispose() { this.disposed = true; }
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
    fire(t, ev) { (this.listeners[t] || []).forEach((f) => f(ev)); }
  },
  Matrix4: class { makeTranslation() { return this; } multiplyMatrices() { return this; } determinant() { return 1; } },
  Box3: class { union() { return this; } setFromObject(o) { this.o = o; return this; } isEmpty() { return false; } getCenter(v) { return v.set(0, 1, 0); } getSize(v) { return v.set(1, 1, 1); } },
  BoxHelper: class { constructor(o) { this.kind = "BoxHelper"; this.object = o; this.visible = true; this.updates = 0; this.children = []; this.userData = {}; } setFromObject(o) { this.object = o; return this; } update() { this.updates++; } },
  GLTFLoader: class { parse(buf, p, ok, err) { stats.loaded = (stats.loaded || 0) + 1; try { ok({ scene: stats.fakeScene() }); } catch (e) { err(e); } } },
});

const HEAD = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0]).buffer; // "glTF"
const tick = () => new Promise((r) => setTimeout(r, 5));

function boot(store, opts) {
  const env = makeEnv(FILE, Object.assign({ extra, store }, opts));
  env.frames(2);
  const scene = () => env.stats.lastScene;
  const api = {
    env, scene,
    click: (id) => env.get(id).listeners.click[0](),
    fire: (id, type, ev) => env.get(id).listeners[type].forEach((f) => f(ev || {})),
    chip: (box, text) => env.get(box).children.find((c) => c.textContent === text),
    doc: () => JSON.parse(env.store["forja.free.current"]),
    tc: () => env.stats.tcs[env.stats.tcs.length - 1],
    canvas: () => env.get("view"),
    pointer(x, y) {
      const c = api.canvas();
      (c.listeners.pointerdown || []).forEach((f) => f({ clientX: x, clientY: y, button: 0 }));
      (c.listeners.pointerup || []).forEach((f) => f({ clientX: x, clientY: y, button: 0 }));
    },
    groups() { return api.freeRoot().children; },
    freeRoot: () => scene().children.find((c) => c.userData && c.userData.freeRoot),
    charRoot: () => scene().children.find((c) => c.kind === "Group" && !(c.userData && c.userData.freeRoot)),
    add(label, n = 1) { for (let i = 0; i < n; i++) api.chip("f-presets", label).listeners.click[0](); },
    key(k, extra2 = {}) { (env.docListeners.keydown || []).forEach((f) => f(Object.assign({ key: k, target: { tagName: "BODY" }, preventDefault() {} }, extra2))); },
    setField(id, v) { env.get(id).value = String(v); env.get(id).listeners.change.forEach((f) => f()); },
  };
  return api;
}
function enterFree(a) { a.click("mode-free"); a.env.frames(1); return a; }
const ids = (a) => a.doc().instances.map((i) => i.id);


module.exports = { FILE, extra, HEAD, tick, boot, enterFree, ids };
