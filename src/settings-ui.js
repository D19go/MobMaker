/* Interface das Configurações: janela com rotação da tela (APK), tamanho da fonte (APK e .exe) e modo de exportação,
   além do diálogo "Compartilhar ou Baixar no dispositivo" e do salvamento nativo de cada plataforma. */
(function (win) {
  "use strict";
  var CFG = win.ForjaConfig, doc = win.document;
  if (!CFG || !doc) return;
  var $ = function (id) { return doc.getElementById(id); };
  var cfg = CFG.load(win.localStorage || { getItem: function () { return null; } });

  function persist() { try { CFG.save(win.localStorage, cfg); } catch (e) { /* sem armazenamento: vale só nesta sessão */ } }
  function say(msg) {
    var t = $("toast");
    if (t) { t.textContent = msg; t.hidden = false; }
  }
  function native() { return win.__forjaNative || null; }
  function isAndroid() { var N = native(); return !!(N && N.setOrientation); }

  /* ---------- fonte ---------- */
  function applyFont() {
    var r = doc.documentElement;
    if (r && r.style && r.style.setProperty) r.style.setProperty("--fs", String(cfg.fontScale));
    var out = $("o-cfg-font"), inp = $("cfg-font");
    if (out) out.textContent = Math.round(cfg.fontScale * 100) + "%";
    if (inp) inp.value = String(cfg.fontScale);
    var dn = $("cfg-font-down"), up = $("cfg-font-up");
    if (dn) dn.disabled = cfg.fontScale <= CFG.FONT.min + 1e-9;
    if (up) up.disabled = cfg.fontScale >= CFG.FONT.max - 1e-9;
    if (win.dispatchEvent && typeof win.Event === "function") { try { win.dispatchEvent(new win.Event("resize")); } catch (e) { /* ok */ } }
  }
  function setFont(v) { cfg.fontScale = CFG.clampFont(v); persist(); applyFont(); }

  /* ---------- orientação (só no APK) ---------- */
  function applyOrientation(notify) {
    var N = native();
    if (!N || !N.setOrientation) return Promise.resolve(false);
    return N.setOrientation(cfg.orientation).then(function () { return true; }, function (e) {
      if (notify) say("Não consegui mudar a orientação: " + (e && e.message ? e.message : "erro") + ".");
      return false;
    });
  }
  function setOrientation(mode) {
    if (!CFG.ORIENTATIONS[mode]) return;
    cfg.orientation = mode; persist(); syncOrient();
    applyOrientation(true);
  }
  function syncOrient() {
    var box = $("cfg-orient");
    if (!box) return;
    Array.prototype.forEach.call(box.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === cfg.orientation)); });
  }

  /* ---------- exportação ---------- */
  function syncExport() {
    var box = $("cfg-export");
    if (!box) return;
    Array.prototype.forEach.call(box.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === cfg.exportMode)); });
  }
  function setExportMode(m) { if (!CFG.EXPORT_MODES[m]) return; cfg.exportMode = m; persist(); syncExport(); }

  var pendingAsk = null;
  function chooseExport(filename) {
    if (cfg.exportMode === "share" || cfg.exportMode === "device") return Promise.resolve(cfg.exportMode);
    var box = $("cfg-ask");
    if (!box) return Promise.resolve("share");
    if (pendingAsk) pendingAsk(null);
    $("cfg-ask-name").textContent = filename || "arquivo";
    $("cfg-ask-remember").checked = false;
    box.hidden = false;
    return new Promise(function (resolve) {
      pendingAsk = function (choice) {
        pendingAsk = null; box.hidden = true;
        if (choice && $("cfg-ask-remember").checked) setExportMode(choice);
        resolve(choice);
      };
      var first = $("cfg-ask-share");
      if (first && first.focus) first.focus();
    });
  }

  /* ---------- salvar no dispositivo, com o seletor nativo de cada plataforma ---------- */
  function toBlob(data, mime) { return data instanceof win.Blob ? data : new win.Blob([data], { type: mime || "application/octet-stream" }); }
  function isCancel(e) { return /cancel|abort|AbortError/i.test(String(e && (e.name || e.message || e))); }
  function saveToDevice(data, filename, mime) {
    var blob = toBlob(data, mime), D = win.forjaDesktop, N = native();
    if (D && D.saveFile) {
      return blob.arrayBuffer().then(function (buf) { return D.saveFile({ name: filename, data: new Uint8Array(buf) }); }).then(function (r) {
        if (r && r.canceled) return { canceled: true };
        if (r && r.error) throw new Error(r.error);
        return { ok: true, where: r && r.path ? r.path : "" };
      });
    }
    if (N && N.saveAs) {
      return N.saveAs(blob, filename, mime || blob.type).then(function (r) { return { ok: true, where: r && r.uri ? "o local escolhido" : "" }; }, function (e) {
        if (isCancel(e)) return { canceled: true };
        throw e;
      });
    }
    if (typeof win.showSaveFilePicker === "function") {
      var ext = (/\.[A-Za-z0-9]+$/.exec(filename) || [""])[0], types = ext ? [{ description: ext.slice(1).toUpperCase(), accept: (function () { var a = {}; a[blob.type || "application/octet-stream"] = [ext]; return a; })() }] : undefined;
      return win.showSaveFilePicker({ suggestedName: filename, types: types }).then(function (h) {
        return h.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }); }).then(function () { return { ok: true, where: h.name || "" }; });
      }, function (e) { if (isCancel(e)) return { canceled: true }; throw e; });
    }
    // navegador sem seletor: o download normal já grava no aparelho (pasta Downloads)
    return new Promise(function (resolve, reject) {
      try {
        var url = win.URL.createObjectURL(blob), a = doc.createElement("a");
        a.href = url; a.download = filename;
        doc.body.appendChild(a); a.__forjaDirect = true; a.click(); a.remove();
        setTimeout(function () { win.URL.revokeObjectURL(url); }, 4000);
        resolve({ ok: true, where: "a pasta de downloads" });
      } catch (e) { reject(e); }
    });
  }

  /* ---------- janela ---------- */
  function open() {
    var box = $("cfg");
    if (!box) return;
    box.hidden = false;
    var c = $("cfg-close");
    if (c && c.focus) c.focus();
  }
  function close() { var box = $("cfg"); if (box) box.hidden = true; }

  function bind() {
    var ob = $("cfg-orient");
    if (ob) Object.keys(CFG.ORIENTATIONS).forEach(function (m) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = CFG.ORIENTATIONS[m]; b.setAttribute("data-mode", m);
      b.addEventListener("click", function () { setOrientation(m); });
      ob.appendChild(b);
    });
    var android = isAndroid();
    if ($("cfg-orient-box")) $("cfg-orient-box").hidden = false;
    if ($("cfg-orient-hint")) $("cfg-orient-hint").textContent = android
      ? "Retrato e Paisagem aceitam os dois lados (de cabeça para baixo também). Automática respeita o bloqueio de rotação do Android. A escolha fica salva."
      : "Disponível só no app Android (APK). No Windows a janela se ajusta ao tamanho que você der a ela.";
    if (ob) Array.prototype.forEach.call(ob.children, function (b) { b.disabled = !android; });
    var eb = $("cfg-export");
    if (eb) Object.keys(CFG.EXPORT_MODES).forEach(function (m) {
      var b = doc.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = CFG.EXPORT_MODES[m]; b.setAttribute("data-mode", m);
      b.addEventListener("click", function () { setExportMode(m); });
      eb.appendChild(b);
    });
    if ($("cfg-font")) {
      $("cfg-font").min = String(CFG.FONT.min); $("cfg-font").max = String(CFG.FONT.max); $("cfg-font").step = String(CFG.FONT.step);
      $("cfg-font").addEventListener("input", function () { setFont($("cfg-font").value); });
    }
    if ($("cfg-font-down")) $("cfg-font-down").addEventListener("click", function () { setFont(CFG.stepFont(cfg.fontScale, -1)); });
    if ($("cfg-font-up")) $("cfg-font-up").addEventListener("click", function () { setFont(CFG.stepFont(cfg.fontScale, 1)); });
    if ($("cfg-font-reset")) $("cfg-font-reset").addEventListener("click", function () { setFont(CFG.FONT.def); });
    if ($("cfg-open")) $("cfg-open").addEventListener("click", open);
    if ($("cfg-close")) $("cfg-close").addEventListener("click", close);
    if ($("cfg")) $("cfg").addEventListener("click", function (e) { if (e && e.target === $("cfg")) close(); });
    if ($("cfg-ask-share")) $("cfg-ask-share").addEventListener("click", function () { if (pendingAsk) pendingAsk("share"); });
    if ($("cfg-ask-device")) $("cfg-ask-device").addEventListener("click", function () { if (pendingAsk) pendingAsk("device"); });
    if ($("cfg-ask-cancel")) $("cfg-ask-cancel").addEventListener("click", function () { if (pendingAsk) pendingAsk(null); });
    doc.addEventListener("keydown", function (e) {
      if (e && e.key === "Escape") { if (pendingAsk) pendingAsk(null); else if ($("cfg") && !$("cfg").hidden) close(); }
    });
    syncOrient(); syncExport(); applyFont();
    // o plugin nativo pode chegar depois do carregamento da página: tenta de novo
    var tries = 0;
    (function again() {
      if (applyOrientationOnce()) return;
      if (++tries < 20) setTimeout(again, 250);
    })();
  }
  var orientDone = false;
  function applyOrientationOnce() {
    if (orientDone) return true;
    if (!isAndroid()) return !win.Capacitor;   // fora do Capacitor não há o que esperar
    orientDone = true;
    var a = $("cfg-orient"); if (a) Array.prototype.forEach.call(a.children, function (b) { b.disabled = false; });
    if ($("cfg-orient-hint")) $("cfg-orient-hint").textContent = "Retrato e Paisagem aceitam os dois lados (de cabeça para baixo também). Automática respeita o bloqueio de rotação do Android. A escolha fica salva.";
    applyOrientation(false);
    return true;
  }

  win.ForjaSettings = {
    get: function () { return Object.assign({}, cfg); },
    set: function (patch) { cfg = CFG.clean(Object.assign({}, cfg, patch)); persist(); applyFont(); syncOrient(); syncExport(); if (patch && patch.orientation) applyOrientation(true); },
    exportMode: function () { return cfg.exportMode; },
    chooseExport: chooseExport, saveToDevice: saveToDevice,
    open: open, close: close, applyFont: applyFont, applyOrientation: applyOrientation
  };
  bind();
})(typeof window !== "undefined" ? window : globalThis);
