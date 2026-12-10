import re, sys
SRC = "src/Forja-2.0-original.html"
OUT = "dist/Forja-de-Personagens-PS2.html"
s = open(SRC, encoding="utf-8").read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, "esperava %d ocorrência(s), achei %d: %r" % (count, n, old[:90])
    s = s.replace(old, new)

# ---------- CSS ----------
rep(".stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }",
    ".stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }\n"
    ".stage canvas.ps2 { image-rendering: -moz-crisp-edges; image-rendering: crisp-edges; image-rendering: pixelated; }")

# ---------- HTML ----------
rep('      <button class="btn" id="theme" type="button">Tema</button>\n',
    '      <button class="btn" id="style" type="button" aria-pressed="false" title="Alterna entre o visual moderno e o estilo PlayStation 2">PS2</button>\n'
    '      <button class="btn" id="theme" type="button">Tema</button>\n')

rep('    <div role="tabpanel" id="tab-salvar" aria-labelledby="t-salvar" hidden>',
'''    <div role="tabpanel" id="tab-visual" aria-labelledby="t-visual" hidden>
      <div class="group"><h2>Estilo gráfico</h2><div class="chips" id="styles"></div>
        <p class="hint">Moderno: iluminação realista, bordas suaves e materiais com brilho. PS2: resolução interna baixa ampliada sem suavização, sem tone mapping, materiais simples, menos polígonos nas peças, texturas pequenas pixeladas e sombras definidas.</p></div>
      <div class="group" id="ps2-opts"><h2>Ajustes do PS2</h2>
        <div class="row"><label for="ps2-scale">Resolução interna</label><output id="o-ps2"></output>
          <input type="range" id="ps2-scale" min="0.3" max="0.85" step="0.05" value="0.5"></div>
        <p class="hint">Quanto menor, mais pixelado. Isso vale só para a tela do editor: o PNG sai ampliado sem suavização, e o GLB leva a geometria reduzida e os materiais simples, mas não a resolução.</p></div>
    </div>

    <div role="tabpanel" id="tab-salvar" aria-labelledby="t-salvar" hidden>''')

# ---------- estado ----------
rep("  var refs = { base: {}, pose: {}, anim: {}, slots: {}, sliders: {}, colors: {}, tabs: {} };\n",
"""  var refs = { base: {}, pose: {}, anim: {}, slots: {}, sliders: {}, colors: {}, tabs: {} };
  /* estilo gráfico: "modern" (padrão) ou "ps2"; a escolha fica salva no navegador */
  var visualStyle = store("forja.estilo") === "ps2" ? "ps2" : "modern";
  var ps2Scale = (function () { var v = parseFloat(store("forja.ps2escala")); return isFinite(v) ? Math.min(0.85, Math.max(0.3, v)) : 0.5; })();
  function ps2() { return visualStyle === "ps2"; }
""")

# ---------- materiais ----------
rep("""  function std(color, rough, metal) {
    return new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear(), roughness: rough == null ? 0.75 : rough, metalness: metal || 0 });
  }""",
"""  function std(color, rough, metal) {
    var col = new T.Color(color).convertSRGBToLinear();
    if (ps2()) {
      /* PS2: sem PBR. Metal e superfícies lisas ganham um brilho especular simples (Phong); o resto é Lambert */
      if (metal && metal >= 0.3) return new T.MeshPhongMaterial({ color: col.clone().lerp(new T.Color(0xffffff), 0.1), specular: new T.Color(0x9a9a9a), shininess: 42 });
      if (rough != null && rough <= 0.3) return new T.MeshPhongMaterial({ color: col, specular: new T.Color(0x555555), shininess: 70 });
      return new T.MeshLambertMaterial({ color: col });
    }
    return new T.MeshStandardMaterial({ color: col, roughness: rough == null ? 0.75 : rough, metalness: metal || 0 });
  }""")

rep("    m.castShadow = true;\n    m.receiveShadow = true;\n    sg(parent).add(m);",
    "    m.castShadow = true;\n    m.receiveShadow = !ps2(); /* PS2: sem auto-sombra; o chão recebe a sombra projetada */\n    sg(parent).add(m);")

# ---------- polígonos: helpers e troca dos construtores diretos ----------
for a, b in [("TorusGeometry", "TG"), ("SphereGeometry", "SG"), ("CylinderGeometry", "CG"), ("ConeGeometry", "KG")]:
    s = s.replace("new T.%s(" % a, "%s(" % b)

rep("  function cyl(rt, rb, h, seg) {",
"""  /* PS2: orçamento poligonal menor. Reduz só os segmentos radiais; silhueta e proporções ficam as mesmas */
  function geo(Ctor, args, idx, mins) {
    args = Array.prototype.slice.call(args);
    if (ps2()) idx.forEach(function (i, n) { if (typeof args[i] === "number") args[i] = Math.max(mins[n], Math.round(args[i] * 0.5)); });
    return new (Function.prototype.bind.apply(Ctor, [null].concat(args)))();
  }
  function TG() { return geo(T.TorusGeometry, arguments, [2, 3], [3, 6]); }
  function SG() { return geo(T.SphereGeometry, arguments, [1, 2], [6, 4]); }
  function CG() { return geo(T.CylinderGeometry, arguments, [3], [5]); }
  function KG() { return geo(T.ConeGeometry, arguments, [2], [5]); }
  function cyl(rt, rb, h, seg) {""")

rep("var pts = [new T.Vector2(0.001, -h / 2)], N = 12, i, t;", "var pts = [new T.Vector2(0.001, -h / 2)], N = ps2() ? 6 : 12, i, t;")
rep("    return new T.LatheGeometry(pts, 20);", "    return new T.LatheGeometry(pts, ps2() ? 10 : 20);")
rep("return new T.LatheGeometry(new T.SplineCurve(pts).getPoints(36), 28);",
    "return new T.LatheGeometry(new T.SplineCurve(pts).getPoints(ps2() ? 14 : 36), ps2() ? 12 : 28);")

# ---------- texturas ----------
rep("  function patternTexture(kind, base, accent) {",
"""  function nearest(t) {
    t.magFilter = T.NearestFilter;
    t.minFilter = T.NearestMipmapNearestFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }
  /* textura de pele pintada à mão: 32x32, ruído de tom e algumas manchas, sempre igual (sem Math.random) */
  var skinPS2 = null;
  function getSkinPS2() {
    if (skinPS2) return skinPS2;
    var cv = document.createElement("canvas"), x, i, j, v, seed = 12345;
    cv.width = cv.height = 32;
    x = cv.getContext("2d");
    for (i = 0; i < 32; i++) for (j = 0; j < 32; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      v = 228 + ((seed >>> 24) % 28);
      if (((seed >>> 16) & 31) === 0) v -= 30;
      x.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      x.fillRect(i, j, 1, 1);
    }
    skinPS2 = new T.CanvasTexture(cv);
    skinPS2.wrapS = skinPS2.wrapT = T.RepeatWrapping;
    skinPS2.repeat.set(3, 3);
    skinPS2.encoding = T.sRGBEncoding;
    return nearest(skinPS2);
  }

  function patternTexture(kind, base, accent) {""")

rep('    cv.width = cv.height = 128;\n    var x = cv.getContext("2d");\n    x.fillStyle = base;',
    '    cv.width = cv.height = ps2() ? 64 : 128;\n    var x = cv.getContext("2d");\n    if (ps2()) x.scale(0.5, 0.5);\n    x.fillStyle = base;')
rep("    t.encoding = T.sRGBEncoding;\n    return t;\n  }",
    "    t.encoding = T.sRGBEncoding;\n    return ps2() ? nearest(t) : t;\n  }")

rep("    [M.skin, M.light, M.dark].forEach(function (m) { m.bumpMap = getSkinBump(); m.bumpScale = 0.6; });",
    "    [M.skin, M.light, M.dark].forEach(function (m) {\n"
    "      if (ps2()) m.map = getSkinPS2();\n"
    "      else { m.bumpMap = getSkinBump(); m.bumpScale = 0.6; }\n"
    "    });")
rep("    M.cornea = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false });",
    "    M.cornea = ps2()\n"
    "      ? new T.MeshPhongMaterial({ color: 0xffffff, specular: new T.Color(0xffffff), shininess: 90, transparent: true, opacity: 0.18, depthWrite: false })\n"
    "      : new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false });")

# ---------- renderer, luzes, resolução ----------
old_init_head = s[s.index("  function initScene() {"):s.index("    var downXY = null;")]
# remove o bloco antigo de ponteiro (agora em bindCanvas) enquanto ele ainda é a única ocorrência
_a = s.index('    var downXY = null;\n    canvas.addEventListener("pointerdown"')
_b = s.index("    scene.add(new T.HemisphereLight(")
assert s.count('var downXY = null;') == 1
s = s[:_a] + s[_b:]

new_init_head = """  var lights = {};

  function applyRendererStyle() {
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    if (ps2()) {
      renderer.toneMapping = T.NoToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.type = T.BasicShadowMap;
      renderer.setPixelRatio(1);
    } else {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    }
  }

  /* toque numa bolinha de encaixe (só com "Encaixes" ligado) */
  function bindCanvas(canvas) {
    var downXY = null;
    canvas.addEventListener("pointerdown", function (e) { downXY = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", function (e) {
      if (!showSockets || !downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5) return;
      var r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      var hit = ray.intersectObjects(socketMeshes, false)[0];
      if (!hit) return;
      var sk = hit.object.userData.socket;
      focusSlot(sk.slots[sk.i++ % sk.slots.length], sk.label);
    });
  }

  /* O antialias só se define na criação do renderer. Ao trocar de estilo o canvas e o renderer são refeitos
     (um canvas não muda de contexto), e a câmera e os controles continuam de onde estavam. */
  function makeRenderer(replace) {
    var canvas = $("view");
    if (replace && renderer) {
      var cv = document.createElement("canvas");
      cv.id = "view";
      cv.setAttribute("aria-label", canvas.getAttribute("aria-label") || "");
      canvas.parentNode.replaceChild(cv, canvas);
      try { renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss(); } catch (e) { /* já perdido */ }
      canvas = cv;
    }
    canvas.className = ps2() ? "ps2" : "";
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: !ps2(), alpha: true, preserveDrawingBuffer: true });
    applyRendererStyle();
    var prev = controls, target = prev ? prev.target.clone() : null, auto = prev ? prev.autoRotate : false;
    if (prev && prev.dispose) prev.dispose();
    controls = new T.OrbitControls(camera, canvas);
    if (target) controls.target.copy(target); else controls.target.set(0, 0.92, 0);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.6;
    controls.maxDistance = 7;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.autoRotateSpeed = 1.6;
    controls.autoRotate = auto;
    controls.update();
    bindCanvas(canvas);
  }

  /* PS2: uma luz principal e uma ambiente fraca, sombra com mapa pequeno. Soma abaixo de 1,2 para não estourar sem tone mapping. */
  function applyLights() {
    var L = lights;
    if (!L.key) return;
    if (ps2()) {
      L.hemi.intensity = 0.5; L.key.intensity = 0.65;
      L.fill.visible = false; L.rim.visible = false;
      L.key.shadow.mapSize.set(512, 512); L.key.shadow.normalBias = 0.03;
      L.floor.material.opacity = 0.5;
    } else {
      L.hemi.intensity = 0.55; L.key.intensity = 1.15;
      L.fill.visible = true; L.rim.visible = true;
      L.key.shadow.mapSize.set(2048, 2048); L.key.shadow.normalBias = 0.02;
      L.floor.material.opacity = 0.28;
    }
    if (L.key.shadow.map) { L.key.shadow.map.dispose(); L.key.shadow.map = null; }
  }

  /* No PS2 só a resolução interna cai: o canvas continua do tamanho da tela e é ampliado sem suavização */
  function resize() {
    var stage = $("stage");
    if (!renderer || !camera) return;
    var r = stage.getBoundingClientRect();
    var wpx = Math.max(200, Math.floor(r.width)), hpx = Math.max(200, Math.floor(r.height));
    if (ps2()) {
      renderer.setPixelRatio(1);
      renderer.setSize(Math.max(120, Math.floor(wpx * ps2Scale)), Math.max(120, Math.floor(hpx * ps2Scale)), false);
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(wpx, hpx, false);
    }
    camera.aspect = wpx / hpx;
    camera.updateProjectionMatrix();
  }

  function setStyle(next) {
    if ((next !== "ps2" && next !== "modern") || next === visualStyle) return;
    visualStyle = next;
    store("forja.estilo", next);
    if (scene) { makeRenderer(true); applyLights(); resize(); var keep = controls ? controls.target.clone() : null; rebuild(); if (keep) controls.target.copy(keep); }
    syncStyleUI();
    toast(next === "ps2" ? "Estilo PS2: resolução baixa, materiais simples e menos polígonos." : "Estilo moderno.");
  }

  function syncStyleUI() {
    if (!built) return;
    Object.keys(styleRefs).forEach(function (id) { styleRefs[id].setAttribute("aria-pressed", String(visualStyle === id)); });
    $("style").setAttribute("aria-pressed", String(ps2()));
    $("ps2-opts").hidden = !ps2();
    $("ps2-scale").value = ps2Scale;
    $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";
  }
  var styleRefs = {};

  function initScene() {
    var stage = $("stage");
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0.6, 1.25, 4.4);
    makeRenderer(false);

"""
s = s.replace(old_init_head, new_init_head)

rep("    scene.add(new T.HemisphereLight(0xffffff, 0x8a93a0, 0.55));\n    var key = new T.DirectionalLight(0xfff4e8, 1.15);",
    "    lights.hemi = new T.HemisphereLight(0xffffff, 0x8a93a0, 0.55);\n    scene.add(lights.hemi);\n    var key = lights.key = new T.DirectionalLight(0xfff4e8, 1.15);")
rep("    var fill = new T.DirectionalLight(0xdfe8ff, 0.3);", "    var fill = lights.fill = new T.DirectionalLight(0xdfe8ff, 0.3);")
rep("    var rim = new T.DirectionalLight(0xbcd4ff, 0.35);", "    var rim = lights.rim = new T.DirectionalLight(0xbcd4ff, 0.35);")
rep("    var floor = new T.Mesh(new T.PlaneGeometry(6, 6), new T.ShadowMaterial({ opacity: 0.28 }));",
    "    var floor = lights.floor = new T.Mesh(new T.PlaneGeometry(6, 6), new T.ShadowMaterial({ opacity: 0.28 }));")
rep("    scene.add(ring);\n\n    function resize() {", "    scene.add(ring);\n    applyLights();\n\n    function resize_unused() {")
# remove a função interna antiga (agora global): troca por stub que nunca é chamado
a = s.index("    function resize_unused() {")
b = s.index("    if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);")
s = s[:a] + s[b:]

# ---------- PNG ----------
old_png = s[s.index("  function exportPNG() {"):s.index("  // Um ciclo completo da animação escolhida")]
new_png = """  function exportPNG() {
    renderer.render(scene, camera);
    var src = $("view"), name = fileBase() + (ps2() ? "-ps2" : "") + ".png";
    var done = function (blob) {
      if (!blob) { toast("Não consegui gerar a imagem."); return; }
      saveFile(name, blob, "image/png");
    };
    if (ps2()) {
      /* amplia por um fator inteiro, sem suavizar, para os pixels saírem nítidos */
      var k = Math.max(2, Math.round(1 / ps2Scale)), out = document.createElement("canvas");
      out.width = src.width * k; out.height = src.height * k;
      var g = out.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.drawImage(src, 0, 0, out.width, out.height);
      out.toBlob(done, "image/png");
    } else src.toBlob(done, "image/png");
  }

"""
s = s.replace(old_png, new_png)

# ---------- UI ----------
rep('["cores", "Cores"], ["animar", "Animar"], ["salvar", "Salvar"]];', '["cores", "Cores"], ["animar", "Animar"], ["visual", "Visual"], ["salvar", "Salvar"]];')
rep('    $("save-slot").addEventListener("click", saveSlot);',
"""    [["modern", "Moderno"], ["ps2", "PS2"]].forEach(function (st) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = st[1];
      b.addEventListener("click", function () { setStyle(st[0]); });
      $("styles").appendChild(b);
      styleRefs[st[0]] = b;
    });
    $("style").addEventListener("click", function () { setStyle(ps2() ? "modern" : "ps2"); });
    $("ps2-scale").addEventListener("input", function () {
      var v = parseFloat($("ps2-scale").value);
      if (!isFinite(v)) return;
      ps2Scale = Math.min(0.85, Math.max(0.3, v));
      $("o-ps2").textContent = Math.round(ps2Scale * 100) + "%";
      resize();
    });
    $("ps2-scale").addEventListener("change", function () { store("forja.ps2escala", String(ps2Scale)); });
    $("save-slot").addEventListener("click", saveSlot);""")
rep("    initScene();\n    rebuild();\n    syncUI();\n    renderSlots();", "    initScene();\n    rebuild();\n    syncUI();\n    syncStyleUI();\n    renderSlots();")

# ---------- escrita: mantém o invólucro do arquivo original ----------
open(OUT, "w", encoding="utf-8").write(s)
print("ok", len(s))
