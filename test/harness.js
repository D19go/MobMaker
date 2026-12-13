// Testa o estilo PS2 rodando os dois scripts do HTML com THREE e DOM simulados (o ambiente de teste não tem WebGL).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PS2_HTML = process.env.FORJA_FILE || path.join(__dirname, "..", "dist", "Forja-de-Personagens-PS2.html");
const ORIGINAL_HTML = path.join(__dirname, "..", "src", "Forja-2.0-original.html");

/* ---------- THREE simulado ---------- */
function makeTHREE(stats, extra) {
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
  const classes = Object.assign({}, extra);
  const constants = {};
  const CONST = /(Filter|Mapping|Encoding|ShadowMap|Wrapping|Side)$/;

  function make(name) {
    const K = {
      [name]: class {
        constructor(...args) {
          this.args = args; this.kind = name; this.children = []; this.parent = null; this.userData = {}; this.uuid = String(++uid);
          this.position = vec(); this.rotation = vec(); this.scale = vec(1, 1, 1); this.repeat = vec(); this.name = "";
          this.isMesh = name === "Mesh"; this.visible = true; this.matrixWorld = { determinant() { return 1; }, copy() { return this; } }; this.matrix = { copy() { return this; } };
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
        add(...o) { o.forEach((c) => { if (c.parent) c.parent.children = c.parent.children.filter((k) => k !== c); c.parent = this; this.children.push(c); }); return this; }
        attach(c) { stats.attached = (stats.attached || []).concat([[this, c]]); return this.add(c); } updateMatrixWorld() {}
        remove(c) { this.children = this.children.filter((x) => x !== c); }
        traverse(fn) { fn(this); this.children.forEach((c) => c.traverse(fn)); }
        dispose() { stats.disposed++; this.disposed = true; }
        clone() { const c = new this.constructor(...this.args); Object.assign(c, this); return c; }
        lerp() { return this; } multiplyScalar() { return this; } convertSRGBToLinear() { return this; } copy(o) { if (this.target && o) this.target.copy(o); return this; }
        getStyle() { return "rgb(1,1,1)"; } updateProjectionMatrix() {} update() {} lookAt() {}
        translate() { return this; } rotateX() { return this; } rotateY() { return this; } rotateZ() { return this; }
        computeVertexNormals() {} computeBoundingSphere() {} computeBoundingBox() {} getPoints() { return [vec(), vec(0, 1, 0)]; }
        setPixelRatio(v) { this.pixelRatio = v; } setClearColor() {}
        setSize(w, h) { this.sizes.push([w, h]); this.domElement.width = w; this.domElement.height = h; }
        render(sc) { stats.renders++; if (sc) stats.lastScene = sc; } forceContextLoss() { this.lost = true; }
        setFromCamera() {} intersectObjects(list) { stats.lastPickList = list; return stats.pickHits ? stats.pickHits(list) : []; } intersectObject() { return stats.rayHits || []; } parse(root, cb, opts) { (stats.exportRoots = stats.exportRoots || []).push(root); stats.exports.push(opts); cb({ asset: {} }); }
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
  const store = Object.assign({ "forja.config": JSON.stringify({ exportMode: "share" }) }, opts.store);
  const T = makeTHREE(stats, opts.extra && opts.extra(stats));

  function el(id) {
    const ctx = new Proxy({}, {
      get: (t, k) => (k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "drawImage" ? (...a) => stats.draws.push(a) : k === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const e = {
      children: [], dataset: {}, style: {}, hidden: false, value: "", className: "", attrs: {}, listeners: {},
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      insertBefore(c) { this.children.unshift(c); return c; }, removeChild(c) { this.children = this.children.filter((k) => k !== c); return c; },
      setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
      getBoundingClientRect() { return { width: 400, height: 400, left: 0, top: 0 }; },
      getContext() { return ctx; }, toBlob(cb, type) { stats.blobs.push({ w: this.width, h: this.height, from: this }); cb({ size: 1, type }); },
      select() {}, focus() {}, click() {}, remove() {}, width: 300, height: 150, captureStream() { return { fake: true }; },
      parentNode: { replaceChild(n, o) { reg[o.id] = n; n.parentNode = this; stats.replaced = (stats.replaced || 0) + 1; } },
    };
    let _text = "";
    Object.defineProperty(e, "textContent", { get() { return _text; }, set(v) { _text = v; if (v === "") e.children = []; }, enumerable: true });
    let _id = id;
    Object.defineProperty(e, "id", { get() { return _id; }, set(v) { _id = v; reg[v] = e; }, enumerable: true });
    if (id) reg[id] = e;
    return e;
  }
  const docListeners = {};
  const doc = {
    readyState: "complete", hidden: false, title: "",
    getElementById(id) { return reg[id] || el(id); },
    createElement() { return el(null); },
    querySelectorAll() { return []; },
    documentElement: el("root"), body: el(null), addEventListener(t, f) { (docListeners[t] = docListeners[t] || []).push(f); },
  };
  let raf = null;
  class MR { constructor(stream, o) { this.state = "inactive"; stats.recorders = (stats.recorders || []).concat(this); this.opts = o; }
    start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable({ data: { size: 5 } }); this.onstop(); } }
  MR.isTypeSupported = (m) => m === "video/webm;codecs=vp8";
  const win = { MediaRecorder: opts.noRecorder ? undefined : MR, claude: { use: async (n) => (n === "downloads" && !opts.noDownloads ? { save: async (r) => { stats.saves.push(r); return { status: "saved" }; } } : null) }, THREE: T, document: doc, devicePixelRatio: 2, addEventListener() {}, matchMedia() { return { matches: false }; } };
  win.window = win;
  const ctx = vm.createContext(Object.assign(win, {
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    navigator: {}, URL, Blob, setTimeout, clearTimeout, console, JSON, Math, Date, Function, Object, Array,
    requestAnimationFrame(f) { raf = f; return 1; },
    cancelAnimationFrame() { raf = function () {}; },
  }));
  const html = fs.readFileSync(file, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 2);
  scripts.forEach((code) => vm.runInContext(code, ctx));
  return {
    stats, reg, store, T, docListeners, win, get: (id) => doc.getElementById(id),
    frames: (n) => { for (let i = 0; i < n; i++) raf(1000 + i * 16.7); },
    reset: () => { stats.materials = []; stats.geoms = []; stats.textures = []; stats.meshes = []; },
    click: (id) => doc.getElementById(id).listeners.click[0](),
  };
}

const kinds = (list) => list.reduce((m, o) => { m[o.kind] = (m[o.kind] || 0) + 1; return m; }, {});
module.exports = { makeEnv, kinds, PS2_HTML, ORIGINAL_HTML };
