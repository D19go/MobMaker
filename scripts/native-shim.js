/* Ponte para o app Android (Capacitor). Só age dentro do APK; no navegador não faz nada.
   O WebView do Android não baixa arquivos de links blob:, então "Imagem PNG", "Modelo 3D (GLB)", JSON e vídeo
   são gravados no cache do app e entregues pela folha de compartilhar do sistema (Salvar em Arquivos, Drive, Bluetooth etc.). */
(function (win) {
  "use strict";
  var cap = win.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return;

  function plugin(name) {
    var p = cap.Plugins && cap.Plugins[name];
    if (!p && typeof cap.registerPlugin === "function") { try { p = cap.registerPlugin(name); } catch (e) { p = null; } }
    return p || null;
  }
  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new win.FileReader();
      fr.onload = function () { var s = String(fr.result); resolve(s.slice(s.indexOf(",") + 1)); };
      fr.onerror = function () { reject(fr.error || new Error("leitura falhou")); };
      fr.readAsDataURL(blob);
    });
  }
  function safeName(n) { return String(n || "arquivo").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "arquivo"; }
  function say(msg) {
    var t = win.document && win.document.getElementById && win.document.getElementById("toast");
    if (t) { t.textContent = msg; t.hidden = false; }
  }
  function saveBlob(blob, filename) {
    var FS = plugin("Filesystem"), SH = plugin("Share"), name = safeName(filename);
    if (!FS || !SH) return Promise.reject(new Error("plugins nativos ausentes"));
    return toBase64(blob)
      .then(function (b64) { return FS.writeFile({ path: name, data: b64, directory: "CACHE" }); })
      .then(function (r) { return SH.share({ title: name, url: r.uri, dialogTitle: "Salvar ou enviar " + name }); });
  }

  var proto = win.HTMLAnchorElement && win.HTMLAnchorElement.prototype, origClick = proto && proto.click;
  if (!origClick) return;
  proto.click = function () {
    var a = this;
    if (a.download && /^blob:/.test(a.href || "") && plugin("Filesystem") && plugin("Share")) {
      win.fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) { return saveBlob(b, a.download); }).then(function () {
        say("Pronto: escolha onde guardar " + safeName(a.download) + ".");
      }, function (e) {
        var m = String(e && e.message ? e.message : e);
        if (/cancel/i.test(m)) return;
        say("Não consegui salvar o arquivo: " + m);
      });
      return;
    }
    return origClick.apply(this, arguments);
  };
  /* Plugin próprio do app (ForjaNativePlugin.java, copiado para o projeto Android no CI):
     - saveAs: seletor de documentos do Android (Storage Access Framework), o usuário escolhe pasta e nome;
     - setOrientation: "auto" (4 lados, respeita o bloqueio do sistema), "portrait" e "landscape" (travados, aceitam os dois sentidos). */
  function nativePlugin() { return plugin("ForjaNative"); }
  function saveAs(blob, filename, mime) {
    var P = nativePlugin();
    if (!P) return Promise.reject(new Error("recurso nativo ausente"));
    var name = String(filename || "arquivo").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120) || "arquivo", type = mime || blob.type || "application/octet-stream";
    // passo 1: destino escolhido no seletor; passo 2: gravação com o app já de volta à tela
    return P.pickSaveTarget({ filename: name, mime: type }).then(function (pick) {
      if (!pick || !pick.uri) throw new Error("nenhum local escolhido");
      return toBase64(blob).then(function (b64) { return P.writeFile({ uri: pick.uri, data: b64 }); }).then(function (r) {
        if (!r || !(r.bytes > 0)) throw new Error("nada foi gravado no local escolhido");
        return { uri: pick.uri, bytes: r.bytes };
      });
    });
  }
  function setOrientation(mode) {
    var P = nativePlugin();
    if (!P) return Promise.reject(new Error("recurso nativo ausente"));
    return P.setOrientation({ mode: mode === "portrait" || mode === "landscape" ? mode : "auto" });
  }
  win.__forjaNative = { saveBlob: saveBlob, safeName: safeName, saveAs: saveAs, setOrientation: setOrientation };
})(typeof window !== "undefined" ? window : globalThis);
