// Ponte Android (native-shim.js) e preparo da pasta www (prepare-web.js), sem Android nem rede.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { prepare } = require("../scripts/prepare-web");

const SHIM = fs.readFileSync(path.join(__dirname, "..", "scripts", "native-shim.js"), "utf8");

function makeWin(native, plugins) {
  const calls = { write: [], share: [], orig: 0, fetched: [] };
  class A { click() { calls.orig++; } }
  const toast = { textContent: "", hidden: true };
  const win = {
    HTMLAnchorElement: A,
    document: { getElementById: (id) => (id === "toast" ? toast : null) },
    FileReader: class { readAsDataURL(b) { setTimeout(() => { this.result = "data:application/octet-stream;base64," + Buffer.from(b.bytes).toString("base64"); this.onload(); }, 0); } },
    fetch: async (u) => { calls.fetched.push(u); return { blob: async () => ({ bytes: [1, 2, 3, 250] }) }; },
  };
  if (native !== null) {
    win.Capacitor = {
      isNativePlatform: () => native,
      Plugins: plugins === undefined ? {
        Filesystem: { writeFile: async (o) => { calls.write.push(o); return { uri: "file:///cache/" + o.path }; } },
        Share: { share: async (o) => { calls.share.push(o); } },
      } : plugins,
    };
  }
  vm.createContext(win);
  vm.runInContext(SHIM, win);
  return { win, calls, toast, A };
}
const link = (A, href, download) => { const a = new A(); a.href = href; a.download = download; return a; };
const tick = () => new Promise((r) => setTimeout(r, 15));

test("fora do APK a ponte não mexe em nada", () => {
  const orig = null;
  const a = makeWin(false);
  const b = makeWin(null);
  [a, b].forEach((m) => { m.win.HTMLAnchorElement.prototype.click.call(link(m.A, "blob:x", "a.png")); assert.strictEqual(m.calls.orig, 1); assert.strictEqual(m.win.__forjaNative, undefined); });
});

test("no APK, download de blob vai para o cache e abre a folha de compartilhar", async () => {
  const m = makeWin(true);
  m.A.prototype.click.call(link(m.A, "blob:https://localhost/abc", "Monstro & Cia #1.glb"));
  await tick();
  assert.strictEqual(m.calls.orig, 0, "não tenta o download do WebView");
  assert.deepStrictEqual(m.calls.fetched, ["blob:https://localhost/abc"]);
  assert.strictEqual(m.calls.write.length, 1);
  assert.strictEqual(m.calls.write[0].path, "Monstro-Cia-1.glb", "nome seguro");
  assert.strictEqual(m.calls.write[0].directory, "CACHE");
  assert.strictEqual(m.calls.write[0].data, Buffer.from([1, 2, 3, 250]).toString("base64"), "conteúdo binário íntegro em base64");
  assert.ok(!("encoding" in m.calls.write[0]), "sem encoding: grava binário");
  assert.strictEqual(m.calls.share.length, 1);
  assert.strictEqual(m.calls.share[0].url, "file:///cache/Monstro-Cia-1.glb");
  assert.ok(/Pronto/.test(m.toast.textContent));
});

test("links comuns e blobs sem nome seguem o caminho original", () => {
  const m = makeWin(true);
  m.A.prototype.click.call(link(m.A, "https://exemplo.com/x", "x.txt"));
  m.A.prototype.click.call(link(m.A, "blob:abc", ""));
  assert.strictEqual(m.calls.orig, 2);
  assert.strictEqual(m.calls.write.length, 0);
});

test("sem os plugins nativos cai no comportamento original; cancelar não gera erro; falha vira aviso", async () => {
  const none = makeWin(true, {});
  none.A.prototype.click.call(link(none.A, "blob:abc", "a.png"));
  assert.strictEqual(none.calls.orig, 1);
  const cancel = makeWin(true, { Filesystem: { writeFile: async () => ({ uri: "u" }) }, Share: { share: async () => { throw new Error("Share canceled"); } } });
  cancel.A.prototype.click.call(link(cancel.A, "blob:abc", "a.png"));
  await tick();
  assert.strictEqual(cancel.toast.textContent, "", "cancelar não mostra erro");
  const bad = makeWin(true, { Filesystem: { writeFile: async () => { throw new Error("sem espaço"); } }, Share: { share: async () => {} } });
  bad.A.prototype.click.call(link(bad.A, "blob:abc", "a.png"));
  await tick();
  assert.ok(/Não consegui salvar.*sem espaço/.test(bad.toast.textContent));
});

test("prepare-web: troca o CDN do Three.js por cópias locais e injeta a ponte antes dos outros scripts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-"));
  const html = '<!doctype html><html><head></head><body><title>x</title>' +
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>' +
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>' +
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script><script>var a=1;</script></body></html>';
  fs.mkdirSync(path.join(dir, "dist"));
  fs.writeFileSync(path.join(dir, "dist", "a.html"), html);
  const nm = path.join(dir, "node_modules", "three");
  fs.mkdirSync(path.join(nm, "build"), { recursive: true });
  fs.mkdirSync(path.join(nm, "examples", "js", "controls"), { recursive: true });
  fs.writeFileSync(path.join(nm, "build", "three.min.js"), "//three");
  fs.writeFileSync(path.join(nm, "examples", "js", "controls", "OrbitControls.js"), "//orbit");
  const r = prepare({ root: dir, src: "dist/a.html" });
  assert.deepStrictEqual(r.vendored.sort(), ["build/three.min.js", "examples/js/controls/OrbitControls.js"]);
  const out = fs.readFileSync(path.join(dir, "www", "index.html"), "utf8");
  assert.ok(!/cdn\.jsdelivr/.test(out));
  assert.ok(out.indexOf("native-shim.js") < out.indexOf("vendor/three/build/three.min.js"));
  assert.strictEqual(fs.readFileSync(path.join(dir, "www", "vendor", "three", "build", "three.min.js"), "utf8"), "//three");
  assert.ok(fs.existsSync(path.join(dir, "www", "native-shim.js")));
  // pacote incompleto: erro claro, nada de APK quebrado
  fs.rmSync(path.join(nm, "examples"), { recursive: true });
  assert.throws(() => prepare({ root: dir, src: "dist/a.html" }), /ausente no pacote three/);
  assert.throws(() => prepare({ root: dir, src: "dist/nao.html" }), /HTML não encontrado/);
});

test("o HTML final usa só scripts do Three.js r128 que existem no pacote npm (sem CDN fora da lista)", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "dist", "Forja-de-Personagens-Criador-Livre.html"), "utf8");
  const srcs = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 5);
  srcs.forEach((s) => assert.ok(/^https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/(build|examples\/js)\//.test(s), s));
  assert.ok(srcs.some((s) => /TransformControls\.js$/.test(s)));
});
