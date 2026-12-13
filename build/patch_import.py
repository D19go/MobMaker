#!/usr/bin/env python3
# Importação unificada: todo seletor de arquivo e caixa de texto passa pelo mesmo reconhecimento de conteúdo.
F = "dist/Forja-de-Personagens-Criador-Livre.html"
s = open(F, encoding="utf-8").read()
imp_js = open("src/import-ui.js", encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (s.count(old), old[:90])
    s = s.replace(old, new)


ACCEPT = ".glb,.json,model/gltf-binary,application/json"

# código antes de freeBind (as funções são declarações, valem em todo o escopo)
rep("  function freeBind() {", imp_js + "\n  function freeBind() {")

# seletores existentes
rep('<input type="file" id="glb-file" accept=".glb,model/gltf-binary" aria-label="Escolher arquivo GLB">',
    '<input type="file" id="glb-file" accept="%s" aria-label="Escolher arquivo GLB ou JSON">' % ACCEPT)
rep('<input type="file" id="f-glb-file" accept=".glb,model/gltf-binary" multiple aria-label="Escolher arquivos GLB">',
    '<input type="file" id="f-glb-file" accept="%s" multiple aria-label="Escolher arquivos GLB ou JSON">' % ACCEPT)
rep('<label class="hint" for="f-json-file">Ou abrir um arquivo .json</label>\n        <input type="file" id="f-json-file" accept=".json,application/json">',
    '<label class="hint" for="f-json-file">Ou abrir um arquivo (.json de criatura, personagem ou clipe; .glb vira peça)</label>\n        <input type="file" id="f-json-file" accept="%s">' % ACCEPT)

# novos seletores: personagem (JSON) e clipes
rep('''          <button class="btn" id="import-json" type="button">Carregar do texto</button>
        </div></div>''',
    '''          <button class="btn" id="import-json" type="button">Carregar do texto</button>
        </div>
        <label class="hint" for="imp-file">Ou abrir um arquivo: .json (personagem, criatura ou clipe) ou .glb. A Forja reconhece o tipo pelo conteúdo.</label>
        <input type="file" id="imp-file" accept="%s" multiple aria-label="Abrir arquivo da Forja"></div>''' % ACCEPT)
rep('<div class="actions"><button class="btn" id="kf-json-load" type="button">Carregar JSON colado</button>',
    '<label class="hint" for="imp-file-kf">Ou abrir um arquivo de clipe (.json)</label><input type="file" id="imp-file-kf" accept="%s" aria-label="Abrir clipe de animação">\n        <div class="actions"><button class="btn" id="kf-json-load" type="button">Carregar JSON colado</button>' % ACCEPT)

# handlers dos seletores
rep('''    $("glb-file").addEventListener("change", function () {
      var f = $("glb-file").files && $("glb-file").files[0];
      if (!f) return;
      if (f.size > 60 * 1024 * 1024) { toast("Arquivo muito grande (limite de 60 MB)."); return; }
      var done = function (buf) { glbRead(buf, f.name); };
      if (f.arrayBuffer) f.arrayBuffer().then(done, function () { toast("Não consegui ler o arquivo."); });
      else { var fr = new FileReader(); fr.onload = function () { done(fr.result); }; fr.onerror = function () { toast("Não consegui ler o arquivo."); }; fr.readAsArrayBuffer(f); }
    });''',
    '''    ["glb-file", "imp-file", "imp-file-kf"].forEach(function (id) {
      $(id).addEventListener("change", function () { impFiles($(id).files); $(id).value = ""; });
    });''')
rep('''    $("f-glb-file").addEventListener("change", function () {
      var files = $("f-glb-file").files ? Array.prototype.slice.call($("f-glb-file").files) : [];
      files.forEach(function (f) {
        if (f.size > 40 * 1024 * 1024) { toast(f.name + ": arquivo muito grande (limite de 40 MB)."); return; }
        var done = function (buf) { freeReadGLB(buf, f.name); };
        if (f.arrayBuffer) f.arrayBuffer().then(done, function () { toast("Não consegui ler " + f.name + "."); });
        else { var fr = new FileReader(); fr.onload = function () { done(fr.result); }; fr.onerror = function () { toast("Não consegui ler " + f.name + "."); }; fr.readAsArrayBuffer(f); }
      });
      $("f-glb-file").value = "";
    });''',
    '''    $("f-glb-file").addEventListener("change", function () { impFiles($("f-glb-file").files); $("f-glb-file").value = ""; });''')
rep('''    $("f-json-file").addEventListener("change", function () {
      var f = $("f-json-file").files && $("f-json-file").files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast("Arquivo grande demais para um projeto."); return; }
      var fr = new FileReader();
      fr.onload = function () { freeLoadText(String(fr.result)); };
      fr.onerror = function () { toast("Não consegui ler o arquivo."); };
      fr.readAsText(f);
      $("f-json-file").value = "";
    });''',
    '''    $("f-json-file").addEventListener("change", function () { impFiles($("f-json-file").files); $("f-json-file").value = ""; });''')

# caixas de texto
rep('''      var r = C.sanitize($("json-box").value);
      if (!r.ok) { toast(r.error); return; }
      commit(r.character, r.notices.length ? r.notices : ["Personagem carregado."]);''',
    '''      impText($("json-box").value, "personagem");''')
rep('$("f-load").addEventListener("click", function () { freeLoadText($("f-json-box").value); });',
    '$("f-load").addEventListener("click", function () { impText($("f-json-box").value, "criatura"); });')
rep('''      var r = KF.sanitize($("kf-json-box").value);
      if (!r.ok) { toast(r.error); return; }
      kfEnter(); kfT = 0; kfEdited = {};
      kfApply(r.clip, r.notices.length ? r.notices.join(" ") : "Clipe carregado.");''',
    '''      impText($("kf-json-box").value, "clipe");''')

open(F, "w", encoding="utf-8").write(s)
print("import ok")
