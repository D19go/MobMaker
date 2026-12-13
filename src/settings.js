/* Configurações do app (lógica pura, sem DOM). Valem para o APK e para o .exe.
   Guardadas em um único registro: { fontScale, orientation, exportMode }. */
(function (root) {
  "use strict";

  var KEY = "forja.config";
  var FONT = { min: 0.8, max: 1.8, step: 0.1, def: 1 };
  var ORIENTATIONS = { auto: "Automática (acompanha o aparelho)", portrait: "Retrato (travada, gira entre os dois lados)", landscape: "Paisagem (travada, gira entre os dois lados)" };
  var EXPORT_MODES = { ask: "Perguntar a cada exportação", share: "Compartilhar", device: "Baixar no dispositivo" };

  function defaults() { return { fontScale: FONT.def, orientation: "auto", exportMode: "ask" }; }
  function clampFont(v) {
    v = parseFloat(v);
    if (!isFinite(v)) return FONT.def;
    return Math.round(Math.min(FONT.max, Math.max(FONT.min, v)) * 100) / 100;
  }
  function clean(o) {
    var d = defaults();
    o = o && typeof o === "object" ? o : {};
    return {
      fontScale: o.fontScale === undefined ? d.fontScale : clampFont(o.fontScale),
      orientation: ORIENTATIONS[o.orientation] ? o.orientation : d.orientation,
      exportMode: EXPORT_MODES[o.exportMode] ? o.exportMode : d.exportMode
    };
  }
  function load(storage) {
    try { return clean(JSON.parse(storage.getItem(KEY))); } catch (e) { return defaults(); }
  }
  function save(storage, cfg) {
    try { storage.setItem(KEY, JSON.stringify(clean(cfg))); return true; } catch (e) { return false; }
  }
  /* passo do botão A−/A+ (0.1), sempre dentro dos limites */
  function stepFont(cur, dir) { return clampFont(Math.round((clampFont(cur) + dir * FONT.step) * 100) / 100); }

  var api = { KEY: KEY, FONT: FONT, ORIENTATIONS: ORIENTATIONS, EXPORT_MODES: EXPORT_MODES, defaults: defaults, clean: clean, load: load, save: save, clampFont: clampFont, stepFont: stepFont };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaConfig = api;
})(typeof window !== "undefined" ? window : this);
