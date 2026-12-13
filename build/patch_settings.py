#!/usr/bin/env python3
# Configurações (rotação de tela, tamanho da fonte, modo de exportação) sobre o HTML final do Criador Livre.
F = "dist/Forja-de-Personagens-Criador-Livre.html"
s = open(F, encoding="utf-8").read()
cfg_js = open("src/settings.js", encoding="utf-8").read()
ui_js = open("src/settings-ui.js", encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (s.count(old), old[:90])
    s = s.replace(old, new)


# ---------- CSS: fonte escalável e texto que quebra em palavras inteiras ----------
rep("  background: var(--bg); color: var(--ink); font-family: var(--font-body); font-size: 15px; line-height: 1.45;",
    "  background: var(--bg); color: var(--ink); font-family: var(--font-body); font-size: 0.9375rem; line-height: 1.45;\n  overflow-wrap: break-word; word-break: normal; hyphens: manual;")
rep(".slot strong { overflow-wrap: anywhere; }", ".slot strong { overflow-wrap: break-word; min-width: 0; }")
rep("#f-assets li .btn { flex: 1; min-width: 0; text-align: left; overflow-wrap: anywhere; }", "#f-assets li .btn { flex: 1; min-width: 0; text-align: left; overflow-wrap: break-word; }")
rep("[role=tablist] { display: flex; overflow-x: auto; border-bottom: 1px solid var(--line); scrollbar-width: thin; }",
    "[role=tablist] { display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--line); }")
rep("  border-bottom: 3px solid transparent; font-weight: 500; white-space: nowrap;\n}",
    "  border-bottom: 3px solid transparent; font-weight: 500; white-space: normal; text-align: center; min-width: 0; overflow-wrap: break-word;\n}")
rep("@media (prefers-reduced-motion: no-preference) { .chip, .btn {", """:root { --fs: 1; }
html { font-size: calc(16px * var(--fs)); }
/* com fonte grande, botões e fichas crescem com o texto e quebram em palavras inteiras */
.btn, .chip, .icon-btn, .slot, label, output, .hint, .badge, .toast, select, option { overflow-wrap: break-word; min-width: 0; }
.btn, .chip, .icon-btn { height: auto; white-space: normal; text-align: center; line-height: 1.3; }
.bar { row-gap: 8px; }
.cfg { position: fixed; inset: 0; z-index: 40; background: color-mix(in srgb, var(--ink) 55%, transparent); display: grid; place-items: center;
  padding: max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px)); }
.cfg-card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; width: min(560px, 100%); max-height: 100%; overflow-y: auto; padding: 16px; display: grid; gap: 16px; min-width: 0; }
.cfg-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.cfg-head h2 { font-size: 1.15rem; }
#cfg-font-sample { border: 1px dashed var(--line); border-radius: 8px; padding: 8px 10px; }
@media (prefers-reduced-motion: no-preference) { .chip, .btn {""")

# ---------- HTML ----------
rep('      <button class="btn" id="theme" type="button">Tema</button>',
    '      <button class="btn" id="theme" type="button">Tema</button>\n      <button class="btn" id="cfg-open" type="button" aria-haspopup="dialog" title="Rotação da tela, tamanho da fonte e exportação">Configurações</button>')
rep('  <section class="stage-wrap" aria-label="Visualização 3D">', '''  <div id="cfg" class="cfg" role="dialog" aria-modal="true" aria-labelledby="cfg-title" hidden>
    <div class="cfg-card">
      <div class="cfg-head"><h2 id="cfg-title">Configurações</h2><button class="btn" id="cfg-close" type="button">Fechar</button></div>
      <div class="group" id="cfg-orient-box"><h2>Rotação da tela</h2>
        <div class="chips" id="cfg-orient" role="group" aria-label="Rotação da tela"></div>
        <p class="hint" id="cfg-orient-hint"></p></div>
      <div class="group"><h2>Tamanho da fonte</h2>
        <div class="row"><label for="cfg-font">Tamanho dos textos</label><output id="o-cfg-font"></output>
          <input type="range" id="cfg-font" min="0.8" max="1.8" step="0.1" value="1"></div>
        <div class="actions"><button class="btn" id="cfg-font-down" type="button" aria-label="Diminuir a fonte">A−</button>
          <button class="btn" id="cfg-font-up" type="button" aria-label="Aumentar a fonte">A+</button>
          <button class="btn" id="cfg-font-reset" type="button">Tamanho padrão</button></div>
        <p class="hint" id="cfg-font-sample">Texto de exemplo: o tamanho vale para todas as seções e os textos longos quebram em novas linhas, sem cortar palavras.</p></div>
      <div class="group"><h2>Ao exportar</h2>
        <div class="chips" id="cfg-export" role="group" aria-label="Modo de exportação"></div>
        <p class="hint">Compartilhar abre o envio do sistema (no Android, a folha de compartilhar). Baixar no dispositivo abre o seletor nativo para escolher a pasta e o nome. Vale para PNG, GLB, JSON e vídeo.</p></div>
    </div>
  </div>
  <div id="cfg-ask" class="cfg" role="dialog" aria-modal="true" aria-labelledby="cfg-ask-title" hidden>
    <div class="cfg-card">
      <h2 id="cfg-ask-title">Como exportar?</h2>
      <p class="hint" id="cfg-ask-name"></p>
      <div class="actions"><button class="btn primary" id="cfg-ask-share" type="button">Compartilhar</button>
        <button class="btn primary" id="cfg-ask-device" type="button">Baixar no dispositivo</button>
        <button class="btn" id="cfg-ask-cancel" type="button">Cancelar</button></div>
      <label><input type="checkbox" id="cfg-ask-remember"> Lembrar minha escolha (dá para mudar em Configurações)</label>
    </div>
  </div>

  <section class="stage-wrap" aria-label="Visualização 3D">''')

# ---------- scripts ----------
rep("<script>\n/* Interface e render 3D (v2, estilo Fuse).",
    "<script>\n" + cfg_js + "\n</script>\n<script>\n" + ui_js + "\n</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).")

# ---------- exportação: Compartilhar x Baixar no dispositivo ----------
rep("  function saveFile(filename, data, mime, note) {\n    if (downloads) {",
    '''  /* escolhe entre compartilhar (caminho original) e baixar no dispositivo (seletor nativo de pasta e nome) */
  function saveFile(filename, data, mime, note) {
    if (downloads || !window.ForjaSettings) return saveFileShare(filename, data, mime, note);
    return window.ForjaSettings.chooseExport(filename).then(function (choice) {
      if (!choice) return;
      if (choice !== "device") return saveFileShare(filename, data, mime, note);
      return window.ForjaSettings.saveToDevice(data, filename, mime).then(function (r) {
        if (r && r.canceled) { toast("Salvamento cancelado."); return; }
        toast("Salvo" + (r && r.where ? " em " + r.where : " no dispositivo") + ": " + filename + ".");
      }, function (e) {
        toast("Não consegui salvar " + filename + ": " + (e && e.message ? e.message : "erro desconhecido") + ".");
      });
    });
  }
  function saveFileShare(filename, data, mime, note) {
    if (downloads) {''')

open(F, "w", encoding="utf-8").write(s)
print("Configurações aplicadas")
