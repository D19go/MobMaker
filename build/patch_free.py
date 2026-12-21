#!/usr/bin/env python3
# Criador Livre: segundo editor (criaturas livres) sobre a versão Completa. O modo Personagem não é alterado.
SRC = "dist/Forja-de-Personagens-Completa.html"
OUT = "dist/Forja-de-Personagens-Criador-Livre.html"
s = open(SRC, encoding="utf-8").read()
free_js = open("src/free.js", encoding="utf-8").read()
ui_js = open("src/free-ui.js", encoding="utf-8").read() + open("src/free-extra-ui.js", encoding="utf-8").read()
sculpt_js = open("src/sculpt.js", encoding="utf-8").read()
fbx_js = open("src/fbx.js", encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (s.count(old), old[:90])
    s = s.replace(old, new)


# ---------- descrição da página ----------
rep("Parecido com Adobe Fuse e Hero Forge.", "Também tem o Criador Livre: monte monstros com quantas peças quiser (cabeças, braços, tentáculos, asas, olhos), mova, gire, escale, duplique e exporte, sem regras de anatomia. Parecido com Adobe Fuse e Hero Forge.")

# ---------- scripts ----------
rep('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>',
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>\n'
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/TransformControls.js"></script>')
rep("</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).",
    "</script>\n<script>\n" + sculpt_js + "\n</script>\n<script>\n" + fbx_js + "\n</script>\n<script>\n" + free_js + "\n</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).")

# ---------- CSS ----------
rep("@media (prefers-reduced-motion: no-preference) { .chip, .btn {", """.ftools { display: flex; gap: 6px; flex-wrap: wrap; }
.fcat-h { font-family: var(--font-display); font-size: 0.95rem; margin: 14px 0 6px; color: var(--muted); }
#f-blob-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
#f-sculpt-edit label { display: grid; gap: 2px; font-size: 0.85rem; }
#f-sculpt-edit input[type=number], #f-sculpt-edit select { width: 100%; min-width: 0; min-height: 38px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); padding: 6px 8px; }
#f-sculpt-edit input[type=checkbox] { width: auto; min-height: 0; }
.ftools .btn { padding: 6px 10px; min-height: 36px; }
#modes { gap: 4px; }
#f-tree, #f-projects, #f-assets { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
#f-tree li, #f-projects li, #f-assets li { display: flex; gap: 6px; align-items: stretch; }
#f-assets li .btn { flex: 1; min-width: 0; text-align: left; overflow-wrap: anywhere; }
.slot[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.fnum { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.fnum label { display: grid; gap: 2px; font-size: 0.85rem; }
#free-panel input[type=number], #free-panel input[type=search], #free-panel input[type=text] {
  width: 100%; min-width: 0; min-height: 38px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); padding: 6px 8px;
}
#free-panel input[type=color] { padding: 2px; height: 38px; cursor: pointer; width: 100%; }
@media (prefers-reduced-motion: no-preference) { .chip, .btn {""")

# ---------- HTML ----------
rep('''    <div class="tools">
      <button class="btn" id="undo" type="button" disabled>Desfazer</button>''',
    '''    <div class="chips" id="modes" role="group" aria-label="Modo do editor">
      <button class="chip" id="mode-char" type="button" aria-pressed="true">Personagem</button>
      <button class="chip" id="mode-free" type="button" aria-pressed="false" title="Monte criaturas com quantas peças quiser, sem regras de anatomia">Criador Livre</button>
    </div>
    <div class="tools">
      <button class="btn" id="undo" type="button" disabled>Desfazer</button>
      <button class="btn" id="redo" type="button" disabled hidden>Refazer</button>''')
rep('<div class="badge">Arraste para girar · pinça para zoom</div>', '<div class="badge" id="badge">Arraste para girar · pinça para zoom</div>')
rep('''  </section>

  <section class="panel" aria-label="Ferramentas">''', '''    <div class="ftools" id="free-tools" role="toolbar" aria-label="Ferramentas de transformação" hidden>
      <button class="btn" id="ftool-select" type="button" aria-pressed="false" title="Só selecionar (Q)">Selecionar</button>
      <button class="btn" id="ftool-translate" type="button" aria-pressed="true" title="Mover (W)">Mover</button>
      <button class="btn" id="ftool-rotate" type="button" aria-pressed="false" title="Girar (E)">Girar</button>
      <button class="btn" id="ftool-scale" type="button" aria-pressed="false" title="Escalar (R)">Escalar</button>
      <button class="btn" id="ftool-space" type="button" title="Alterna entre eixos do mundo e eixos da peça">Eixos: globais</button>
      <button class="btn" id="ftool-snap" type="button" aria-pressed="false" title="Mover de 5 em 5 cm, girar de 15 em 15 graus">Passo fixo</button>
      <button class="btn" id="ftool-grid" type="button" aria-pressed="true">Grade</button>
      <button class="btn" id="ftool-frame" type="button" title="Enquadrar a peça ou a criatura (F)">Enquadrar</button>
    </div>
  </section>

  <section class="panel" id="char-panel" aria-label="Ferramentas">''')
rep('''  </section>
</div>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>''', '''  </section>

  <section class="panel" id="free-panel" aria-label="Ferramentas do Criador Livre" hidden>
    <div role="tablist" id="free-tablist" aria-label="Seções do Criador Livre"></div>

    <div role="tabpanel" id="ftab-pecas" aria-labelledby="ft-pecas">
      <div class="group"><h2>Peças prontas</h2>
        <div class="row field"><label for="f-search">Buscar</label><input type="search" id="f-search" autocomplete="off" placeholder="olho, cauda, chifre…"></div>
        <div class="row field"><label for="f-filter">Categoria</label><select id="f-filter"></select></div>
        <div class="chips" id="f-presets"></div>
        <p class="hint" id="f-presets-empty" hidden>Nenhuma peça com esse filtro.</p>
        <label class="check"><input type="checkbox" id="f-auto-sculpt-p"> Adicionar já como malha editável</label>
        <p class="hint">Cada toque cria uma peça nova e independente, em qualquer quantidade. A categoria só organiza a lista: não limita nem prende nada ao corpo. Com a opção acima, a peça entra convertida na escultura (aba Escultura) e pode ser deformada, somada e subtraída. O item original da lista não muda.</p></div>
      <div class="group"><h2>Formas básicas</h2><div class="chips" id="f-prims"></div>
        <p class="hint">Caixa, esfera, cilindro, cone, prisma, anel, plano e tentáculo/chifre/cauda com curvatura. Os números da forma ficam editáveis em Propriedades.</p></div>
      <div class="group"><h2>Minhas peças (GLB)</h2>
        <input type="file" id="f-glb-file" accept=".glb,model/gltf-binary" multiple aria-label="Escolher arquivos GLB">
        <ul id="f-assets"></ul>
        <p class="hint" id="f-assets-empty">Nenhum arquivo ainda. Cada .glb entra com o maior lado ajustado para 0,8 m e pode ser adicionado quantas vezes quiser; o projeto guarda só a referência ao arquivo, não o arquivo.</p></div>
    </div>

    <div role="tabpanel" id="ftab-catalogo" aria-labelledby="ft-catalogo" hidden>
      <div class="group"><h2>Corpos completos</h2>
        <div class="chips" id="f-bases"></div>
        <p class="hint">Cria todas as peças da base (cabeça, tronco, braços, pernas, mãos, pés, cabelo, roupas…) como peças soltas dentro de um grupo. Depois você troca, apaga, move e multiplica cada uma.</p></div>
      <div class="group"><h2>Todas as opções do criador de personagem</h2>
        <div class="row field"><label for="f-cat-base">Proporções e cores</label><select id="f-cat-base"></select></div>
        <div class="row field"><label for="f-cat-slot">Parte</label><select id="f-cat-slot"></select></div>
        <div class="row field"><label for="f-cat-search">Buscar</label><input type="search" id="f-cat-search" autocomplete="off" placeholder="asa, lobo, armadura…"></div>
        <p class="hint" id="f-catalog-count"></p>
        <div id="f-catalog"></div>
        <p class="hint" id="f-catalog-empty" hidden>Nenhuma opção com esse filtro.</p>
        <label class="check"><input type="checkbox" id="f-auto-sculpt-c"> Adicionar já como malha editável</label>
        <p class="hint">Cada toque cria a peça no lugar que ela ocupa no corpo. Pares (braços, pernas, mãos…) saem como duas peças separadas dentro de um grupo. Sem limite de repetição: use a mesma opção quantas vezes quiser.</p></div>
    </div>

    <div role="tabpanel" id="ftab-escultura" aria-labelledby="ft-escultura" hidden>
      <div class="group"><h2>Escultura orgânica</h2>
        <p class="hint">Modele uma forma contínua somando e subtraindo volumes (esferas, cápsulas, caixas arredondadas). Cada volume continua editável: mova, gire e escale pelas alças no palco, ou digite os números.</p>
        <div class="chips" id="f-sculpt-templates"></div></div>
      <div id="f-sculpt-convert" class="stack" hidden></div>
      <p class="hint" id="f-sculpt-none">Selecione uma escultura no palco ou crie uma acima. Qualquer peça pronta (formas básicas, catálogo, arquivos GLB) pode ser convertida em malha editável: selecione-a no palco.</p>
      <div id="f-sculpt-edit" class="stack" hidden></div>
    </div>

    <div role="tabpanel" id="ftab-hier" aria-labelledby="ft-hier" hidden>
      <div class="group"><h2>Peças da criatura</h2>
        <ul id="f-tree"></ul>
        <p class="hint" id="f-tree-empty">A criatura está vazia. Adicione peças na aba Peças.</p>
        <div class="actions"><button class="btn" id="f-new-group" type="button">Novo grupo vazio</button></div>
        <p class="hint">◉ mostra ou oculta, ▣ bloqueia (peça bloqueada não é selecionada no palco). A hierarquia é opcional: filho acompanha o pai ao mover.</p></div>
    </div>

    <div role="tabpanel" id="ftab-props" aria-labelledby="ft-props" hidden>
      <p class="hint" id="f-noselect">Nenhuma peça selecionada. Toque numa peça no palco ou escolha uma na aba Hierarquia.</p>
      <div id="f-props" class="stack" hidden>
        <div class="row field"><label for="f-name">Nome</label><input type="text" id="f-name" maxlength="60" autocomplete="off"></div>
        <div class="row field"><label for="f-cat-sel">Categoria</label><select id="f-cat-sel"></select></div>
        <div class="row field"><label for="f-parent">Dentro de</label><select id="f-parent"></select></div>
        <div class="row field"><label for="f-joint">Prender à junta do personagem</label><select id="f-joint"></select></div>
        <p class="hint">Peça presa acompanha a junta nas poses e animações; a posição passa a ser relativa a ela. O personagem aparece no Criador Livre enquanto houver peça presa.</p>
        <p class="hint" id="f-origin"></p>
        <div class="group"><h2>Posição (m)</h2><div class="fnum" id="f-pos"></div></div>
        <div class="group"><h2>Rotação (graus)</h2><div class="fnum" id="f-rot"></div></div>
        <div class="group"><h2>Escala</h2><div class="fnum" id="f-scl"></div>
          <div class="row field"><label for="f-su">Escala uniforme</label><input type="number" id="f-su" step="0.05" min="0.001"></div></div>
        <div class="row field"><label for="f-color">Cor</label><input type="color" id="f-color"></div>
        <div class="actions"><button class="btn" id="f-color-clear" type="button">Cor padrão da peça</button>
          <label><input type="checkbox" id="f-double"> Dois lados (membranas, folhas)</label></div>
        <div class="group" id="f-params-box"><h2>Forma</h2><div id="f-params" class="stack"></div></div>
        <div class="actions">
          <button class="btn" id="f-edit-mesh" type="button">Editar malha</button>
          <button class="btn" id="f-dup" type="button">Duplicar</button>
          <button class="btn" id="f-mirror" type="button" title="Cópia refletida no plano X=0 do pai">Espelhar em X</button>
          <button class="btn" id="f-group" type="button">Agrupar</button>
          <button class="btn" id="f-hide" type="button">Ocultar</button>
          <button class="btn" id="f-lock" type="button">Bloquear</button>
          <button class="btn" id="f-frame" type="button">Enquadrar</button>
          <button class="btn" id="f-del" type="button">Excluir</button>
        </div>
      </div>
    </div>

    <div role="tabpanel" id="ftab-visual" aria-labelledby="ft-visual" hidden>
      <div class="group"><h2>Estilo gráfico</h2><div class="chips" id="f-styles"></div>
        <p class="hint">Vale para todas as peças da criatura, inclusive as de arquivo GLB e as esculpidas. Moderno: iluminação realista e materiais com brilho. PS2: resolução interna baixa ampliada sem suavização, materiais simples, menos polígonos e sombras definidas. Só a aparência muda: a forma das peças continua a mesma no projeto.</p></div>
      <div class="group" id="f-ps2-opts"><h2>Ajustes do PS2</h2>
        <div class="row"><label for="f-ps2-scale">Resolução interna</label><output id="o-f-ps2"></output>
          <input type="range" id="f-ps2-scale" min="0.3" max="0.85" step="0.05" value="0.5"></div>
        <p class="hint">Quanto menor, mais pixelado. Vale só para a tela do editor: o PNG sai ampliado sem suavização, e o GLB leva a geometria reduzida e os materiais simples, mas não a resolução. O ajuste é o mesmo do modo Personagem.</p></div>
    </div>

    <div role="tabpanel" id="ftab-proj" aria-labelledby="ft-proj" hidden>
      <div class="group"><h2>Criatura</h2>
        <div class="row field"><label for="f-proj-name">Nome</label><input type="text" id="f-proj-name" maxlength="60" autocomplete="off"></div>
        <p class="hint" id="f-stats"></p>
        <div class="actions"><button class="btn primary" id="f-save" type="button">Salvar neste navegador</button><button class="btn" id="f-new" type="button">Nova criatura</button></div>
        <ul id="f-projects"></ul>
        <p class="hint" id="f-projects-empty">Nenhuma criatura salva ainda. A criatura atual é guardada sozinha a cada alteração.</p></div>
      <div class="group"><h2>Exportar</h2>
        <div class="actions">
          <button class="btn" id="f-png" type="button">Imagem PNG</button>
          <button class="btn" id="f-glb" type="button">Modelo 3D (GLB)</button>
          <button class="btn" id="f-fbx" type="button">Modelo 3D (FBX)</button>
          <button class="btn" id="f-json" type="button">Arquivo JSON</button>
        </div>
        <p class="hint">O GLB leva todas as peças visíveis como objetos independentes e com nome, sem esqueleto nem animação. O JSON é o formato editável do projeto.</p></div>
      <div class="group"><h2>Compartilhar como texto</h2>
        <textarea class="text" id="f-json-box" spellcheck="false" aria-label="JSON da criatura" placeholder="Cole aqui o JSON de uma criatura para carregar."></textarea>
        <div class="actions"><button class="btn" id="f-copy" type="button">Copiar JSON</button><button class="btn" id="f-load" type="button">Carregar do texto</button></div>
        <label class="hint" for="f-json-file">Ou abrir um arquivo .json</label>
        <input type="file" id="f-json-file" accept=".json,application/json"></div>
    </div>
  </section>
</div>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>''')

# ---------- JS: integração mínima com o código do modo Personagem ----------
rep("    controls.autoRotate = auto;\n    controls.update();\n    bindCanvas(canvas);\n  }",
    "    controls.autoRotate = auto;\n    freeApplyControls();\n    controls.update();\n    bindCanvas(canvas);\n    freeOnRenderer(canvas);\n  }")
rep("if (!showSockets || !downXY ||", "if (freeOn || !showSockets || !downXY ||")
rep("if (!built || $(\"tab-animar\").hidden ||", "if (!built || freeOn || $(\"tab-animar\").hidden ||")
rep("    if (glb && glb.on) charRoot.visible = false;\n    if (kfOn || (glb && glb.on)) applyPose();",
    "    if ((glb && glb.on) || freeOn) freeSyncCharVisible();\n    if (kfOn || (glb && glb.on)) applyPose();")
rep("      if (kfOn) kfTick(dt);\n      else if (ch.anim !== \"nenhuma\" && playing) { animT += dt; applyPose(); }",
    "      if (freeOn) freeTick();\n      else if (kfOn) kfTick(dt);\n      else if (ch.anim !== \"nenhuma\" && playing) { animT += dt; applyPose(); }")
rep("    scene.add(shadow);", "    scene.add(shadow);\n    lights.blob = shadow;")
rep("    scene.add(ring);", "    scene.add(ring);\n    lights.ring = ring;")
rep("    glbStyle();\n    syncStyleUI();", "    glbStyle();\n    freeRestyle();\n    syncStyleUI();")
rep('    $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";\n  }\n  var styleRefs = {};',
    '    $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";\n    if (typeof freeSyncStyle === "function") freeSyncStyle();\n  }\n  var styleRefs = {};')
rep('      $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";\n      resize();\n    });',
    '      $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";\n      resize();\n      if (typeof freeSyncStyle === "function") freeSyncStyle();\n    });')
rep("    $(\"reset-cam\").addEventListener(\"click\", function () {\n      camera.position.set(0.6, 1.25, 4.4);",
    "    $(\"reset-cam\").addEventListener(\"click\", function () {\n      if (freeOn) { freeFrame(); return; }\n      camera.position.set(0.6, 1.25, 4.4);")
rep("  function fileBase() {\n", "  function fileBase() {\n    if (freeOn) return freeFileBase();\n")
rep("    if (kfMarker) kfMarker.visible = false;\n    renderer.render(scene, camera);\n    kfRefreshMarker();\n    var src = $(\"view\")",
    "    if (kfMarker) kfMarker.visible = false;\n    var freeRestore = freeOn ? freeHideHelpers() : null;\n    renderer.render(scene, camera);\n    if (freeRestore) freeRestore();\n    kfRefreshMarker();\n    var src = $(\"view\")")
rep("    $(\"undo\").addEventListener(\"click\", undo);", "    $(\"undo\").addEventListener(\"click\", function () { if (freeOn) freeStep(\"undo\"); else undo(); });")
rep("\n  /* ---------- início ---------- */", "\n" + ui_js + "\n  /* ---------- início ---------- */")
rep("    glbBind();\n    var saved = store(\"forja.atual\");", "    glbBind();\n    freeBind();\n    var saved = store(\"forja.atual\");")
rep("    $(\"undo\").disabled = true;\n    if (window.claude && window.claude.use) {",
    "    $(\"undo\").disabled = true;\n    if (store(\"forja.modo\") === \"free\") freeSetMode(true);\n    if (window.claude && window.claude.use) {")

# ---------- modo catálogo: extrai peças do criador de personagem sem alterar o comportamento normal ----------
rep("  var curSlot = null, slotGroups = {};", "  var curSlot = null, slotGroups = {}, extractSlot = null;\n  function xsl(n) { curSlot = extractSlot ? n : null; }")
rep("    curSlot = null;\n    applySlotScales(c, D);\n    buildSockets(D, hg);", "    curSlot = null;\n    if (extractSlot) return root;\n    applySlotScales(c, D);\n    buildSockets(D, hg);")

open(OUT, "w", encoding="utf-8").write(s)
print("ok", len(s))
