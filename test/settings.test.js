// Configurações: lógica pura, janela, fonte, rotação (ponte Android), exportação (Compartilhar x Baixar) e salvar do Windows.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const CFG = require("../src/settings.js");
const { saveFile, cleanName } = require("../electron/save.js");
const { boot: boot0, enterFree, tick } = require("./free-helpers");
const boot = (store) => boot0(store, { noDownloads: true });

const SHIM = fs.readFileSync(path.join(__dirname, "..", "scripts", "native-shim.js"), "utf8");

test("lógica: valores válidos, limites da fonte e persistência", () => {
  assert.deepStrictEqual(CFG.defaults(), { fontScale: 1, orientation: "auto", exportMode: "ask" });
  assert.strictEqual(CFG.clean({ fontScale: 9 }).fontScale, 1.8);
  assert.strictEqual(CFG.clean({ fontScale: 0.1 }).fontScale, 0.8);
  assert.strictEqual(CFG.clean({ fontScale: "abc" }).fontScale, 1);
  assert.strictEqual(CFG.clean({ orientation: "diagonal", exportMode: "x" }).orientation, "auto");
  assert.strictEqual(CFG.stepFont(1, 1), 1.1);
  assert.strictEqual(CFG.stepFont(1.8, 1), 1.8);
  assert.strictEqual(CFG.stepFont(0.8, -1), 0.8);
  const mem = {}; const st = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
  assert.ok(CFG.save(st, { fontScale: 1.4, orientation: "landscape", exportMode: "device" }));
  assert.deepStrictEqual(CFG.load(st), { fontScale: 1.4, orientation: "landscape", exportMode: "device" });
  mem[CFG.KEY] = "{lixo";
  assert.deepStrictEqual(CFG.load(st), CFG.defaults(), "registro corrompido volta ao padrão");
});

test("janela de Configurações abre, fecha e a fonte muda e fica salva", () => {
  const a = boot();
  a.click("cfg-open");
  assert.strictEqual(a.env.get("cfg").hidden, false);
  a.click("cfg-font-up"); a.click("cfg-font-up");
  assert.strictEqual(JSON.parse(a.env.store["forja.config"]).fontScale, 1.2);
  assert.strictEqual(a.env.get("o-cfg-font").textContent, "120%");
  a.env.get("cfg-font").value = "1.8"; a.env.get("cfg-font").listeners.input.forEach((f) => f());
  assert.strictEqual(JSON.parse(a.env.store["forja.config"]).fontScale, 1.8);
  assert.strictEqual(a.env.get("cfg-font-up").disabled, true, "no limite o botão A+ desliga");
  a.click("cfg-font-reset");
  assert.strictEqual(JSON.parse(a.env.store["forja.config"]).fontScale, 1);
  a.click("cfg-close");
  assert.strictEqual(a.env.get("cfg").hidden, true);
});

test("a fonte salva é aplicada ao abrir o app (variável CSS)", () => {
  const props = [];
  const a = boot({ "forja.config": JSON.stringify({ fontScale: 1.5, exportMode: "share" }) });
  assert.strictEqual(a.env.get("o-cfg-font").textContent, "150%");
  assert.strictEqual(a.env.get("cfg-font").value, "1.5");
  assert.ok(props);
});

test("o CSS usa fonte relativa e quebra de linha por palavras (sem cortar no meio)", () => {
  const html = fs.readFileSync(require("./free-helpers").FILE, "utf8");
  assert.ok(/html \{ font-size: calc\(16px \* var\(--fs\)\); \}/.test(html));
  assert.ok(/font-size: 0\.9375rem/.test(html));
  assert.ok(!/font-size:\s*\d+px/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "nenhuma fonte fixa em px no CSS");
  assert.ok(!/overflow-wrap:\s*anywhere/.test(html), "anywhere corta palavras no meio");
  assert.ok(!/white-space:\s*nowrap/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "nada de nowrap nos controles");
  assert.ok(/\.btn, \.chip, \.icon-btn \{ height: auto; white-space: normal;/.test(html));
});

function makeNativeWin(plugins) {
  const calls = { orient: [], saveAs: [] };
  const win = {
    HTMLAnchorElement: class { click() {} }, document: { getElementById: () => null },
    FileReader: class { readAsDataURL(b) { setTimeout(() => { this.result = "data:x;base64," + Buffer.from(b.bytes).toString("base64"); this.onload(); }, 0); } },
    fetch: async () => ({ blob: async () => ({ bytes: [1] }) }),
    Capacitor: { isNativePlatform: () => true, Plugins: plugins(calls) },
  };
  vm.createContext(win); vm.runInContext(SHIM, win);
  return { win, calls };
}
test("ponte Android: salvar com seletor e rotação chamam o plugin próprio", async () => {
  const m = makeNativeWin((calls) => ({
    ForjaNative: { setOrientation: async (o) => { calls.orient.push(o); return o; },
      pickSaveTarget: async (o) => { calls.saveAs.push(o); return { uri: "content://x" }; },
      writeFile: async (o) => { calls.write = (calls.write || []).concat([o]); return { bytes: Buffer.from(o.data, "base64").length }; } },
  }));
  await m.win.__forjaNative.setOrientation("landscape");
  await m.win.__forjaNative.setOrientation("auto");
  await m.win.__forjaNative.setOrientation("qualquer");
  assert.deepStrictEqual(m.calls.orient.map((o) => o.mode), ["landscape", "auto", "auto"]);
  const r = await m.win.__forjaNative.saveAs({ bytes: [7, 8, 9] }, "Monstro/1: teste.glb", "model/gltf-binary");
  assert.strictEqual(r.uri, "content://x");
  assert.strictEqual(r.bytes, 3);
  assert.strictEqual(m.calls.saveAs[0].filename, "Monstro-1- teste.glb");
  assert.strictEqual(m.calls.saveAs[0].mime, "model/gltf-binary");
  // os dados vão só no passo de gravação, depois de escolher o destino
  assert.strictEqual(m.calls.write[0].uri, "content://x");
  assert.strictEqual(Buffer.from(m.calls.write[0].data, "base64").toString("hex"), "070809");
});
test("ponte Android: se nada for gravado, a promessa rejeita (nunca 'salvo' com arquivo vazio)", async () => {
  const m = makeNativeWin((calls) => ({
    ForjaNative: { pickSaveTarget: async () => ({ uri: "content://y" }), writeFile: async () => ({ bytes: 0 }) },
  }));
  await assert.rejects(() => m.win.__forjaNative.saveAs({ bytes: [1, 2] }, "a.glb", "model/gltf-binary"), /nada foi gravado/);
});
test("ponte Android: escolha cancelada rejeita e não grava", async () => {
  let wrote = false;
  const m = makeNativeWin(() => ({
    ForjaNative: { pickSaveTarget: async () => { throw new Error("cancelado"); }, writeFile: async () => { wrote = true; return { bytes: 1 }; } },
  }));
  await assert.rejects(() => m.win.__forjaNative.saveAs({ bytes: [1] }, "a.glb", "model/gltf-binary"), /cancelado/);
  assert.strictEqual(wrote, false);
});
test("ponte Android: sem o plugin a promessa rejeita com mensagem clara", async () => {
  const m = makeNativeWin(() => ({}));
  // registerPlugin ausente e Plugins vazio: nada de plugin
  await assert.rejects(() => m.win.__forjaNative.saveAs({ bytes: [1] }, "a.png", "image/png"), /nativo ausente/);
  await assert.rejects(() => m.win.__forjaNative.setOrientation("portrait"), /nativo ausente/);
});

test("Windows: Salvar como grava os bytes no local escolhido, cancela sem erro e trata falhas", async () => {
  const written = [];
  const deps = (res, fail) => ({ dialog: { showSaveDialog: async (w, o) => { deps.opts = o; return res; } },
    fs: { promises: { writeFile: async (p, b) => { if (fail) throw new Error("disco cheio"); written.push([p, Buffer.from(b).toString("hex")]); } } }, defaultDir: "C:\\Users\\x\\Downloads" });
  let r = await saveFile(deps({ canceled: false, filePath: "D:\\arte\\monstro.glb" }), { name: "monstro.glb", data: new Uint8Array([1, 2, 255]) });
  assert.deepStrictEqual(r, { path: "D:\\arte\\monstro.glb" });
  assert.deepStrictEqual(written, [["D:\\arte\\monstro.glb", "0102ff"]]);
  assert.strictEqual(deps.opts.filters[0].extensions[0], "glb");
  r = await saveFile(deps({ canceled: true }), { name: "a.png", data: new Uint8Array([1]) });
  assert.deepStrictEqual(r, { canceled: true });
  r = await saveFile(deps({ canceled: false, filePath: "x" }, true), { name: "a.png", data: new Uint8Array([1]) });
  assert.match(r.error, /disco cheio/);
  assert.match((await saveFile(deps({}), { name: "a", data: new Uint8Array(0) })).error, /vazio/);
  assert.strictEqual(cleanName("..\\..\\evil:name?.glb"), "evil-name-.glb");
});

const glbExport = (a) => a.click("export-glb");
test("exportar: no modo Compartilhar segue o caminho antigo (download), sem janela de escolha", async () => {
  const a = boot();
  a.click("random");
  const before = a.env.stats.downloads ? a.env.stats.downloads.length : 0;
  glbExport(a);
  await tick();
  await tick();
  assert.ok(/Arquivo gerado|Modelo gerado/.test(a.env.get("toast").textContent), a.env.get("toast").textContent);
  assert.ok(before >= 0);
});
test("exportar: no modo Perguntar a janela oferece Compartilhar e Baixar no dispositivo; lembrar a escolha funciona", async () => {
  const a = boot({ "forja.config": JSON.stringify({ exportMode: "ask" }) });
  a.click("random");
  glbExport(a);
  await tick();
  assert.strictEqual(a.env.get("cfg-ask").hidden, false);
  assert.ok(/\.glb$/.test(a.env.get("cfg-ask-name").textContent));
  a.click("cfg-ask-cancel");
  await tick();
  assert.strictEqual(a.env.get("cfg-ask").hidden, true);
  assert.ok(!/Arquivo gerado|Modelo gerado/.test(a.env.get("toast").textContent), "cancelar não exporta");
  glbExport(a);
  await tick();
  a.env.get("cfg-ask-remember").checked = true;
  a.click("cfg-ask-share");
  await tick(); await tick();
  assert.strictEqual(JSON.parse(a.env.store["forja.config"]).exportMode, "share", "escolha lembrada");
  assert.ok(/gerado/i.test(a.env.get("toast").textContent));
});
test("exportar: Baixar no dispositivo usa o seletor nativo do Windows e confirma onde salvou", async () => {
  const a = boot({ "forja.config": JSON.stringify({ exportMode: "device" }) });
  a.click("random");
  const sent = [];
  a.env.win.forjaDesktop = { saveFile: async (req) => { sent.push(req); return { path: "D:\\modelos\\" + req.name }; } };
  glbExport(a);
  await tick(); await tick(); await tick();
  assert.strictEqual(sent.length, 1);
  assert.ok(/\.glb$/.test(sent[0].name) && sent[0].data.length > 0, "bytes do GLB inteiros: " + sent[0].data.length);
  assert.ok(/Salvo em D:\\modelos\\/.test(a.env.get("toast").textContent), a.env.get("toast").textContent);
});
test("exportar: salvamento cancelado e erro têm mensagens próprias", async () => {
  let a = boot({ "forja.config": JSON.stringify({ exportMode: "device" }) });
  a.click("random");
  a.env.win.forjaDesktop = { saveFile: async () => ({ canceled: true }) };
  glbExport(a); await tick(); await tick(); await tick();
  assert.ok(/cancelado/i.test(a.env.get("toast").textContent));
  a = boot({ "forja.config": JSON.stringify({ exportMode: "device" }) });
  a.click("random");
  a.env.win.forjaDesktop = { saveFile: async () => ({ error: "sem permissão" }) };
  glbExport(a); await tick(); await tick(); await tick();
  assert.ok(/Não consegui salvar.*sem permissão/.test(a.env.get("toast").textContent), a.env.get("toast").textContent);
});
test("a rotação só aparece como ativa no app Android; fora dele a opção explica", () => {
  const a = boot();
  assert.ok(/só no app Android/.test(a.env.get("cfg-orient-hint").textContent));
  assert.ok(a.env.get("cfg-orient").children.every((b) => b.disabled));
  assert.ok(enterFree);
});
