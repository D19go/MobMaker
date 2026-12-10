#!/usr/bin/env python3
# Importador de corpo GLB com esqueleto (aba "Corpo GLB") sobre a versão com editor de keyframes.
SRC = "dist/Forja-de-Personagens-PS2-Animacao.html"
OUT = "dist/Forja-de-Personagens-Completa.html"
s = open(SRC, encoding="utf-8").read()
rig_js = open("src/rig.js", encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (s.count(old), old[:90])
    s = s.replace(old, new)


# ---------- scripts ----------
rep('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/GLTFExporter.js"></script>',
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/GLTFExporter.js"></script>\n'
    '<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>')
rep("</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).",
    "</script>\n<script>\n" + rig_js + "\n</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).")

# ---------- HTML ----------
rep('''    <div role="tabpanel" id="tab-visual" aria-labelledby="t-visual" hidden>''',
    '''    <div role="tabpanel" id="tab-glb" aria-labelledby="t-glb" hidden>
      <div class="group" id="glb-box"><h2>Corpo com esqueleto (GLB)</h2>
        <p class="hint">Carregue um humanoide rigado em .glb (por exemplo o corpo base do CharacterCreator, um personagem Mixamo ou VRM). A Forja acha os ossos pelo nome e passa a mover esse corpo com as animações, as poses e o editor de keyframes. Roupas e peças da Forja não se aplicam a esse corpo.</p>
        <input type="file" id="glb-file" accept=".glb,model/gltf-binary" aria-label="Escolher arquivo GLB">
        <label><input type="checkbox" id="glb-norm" checked> Endireitar braços e pernas no repouso (recomendado para poses em T ou A)</label>
        <div class="actions"><button class="btn" id="glb-off" type="button">Voltar ao corpo da Forja</button></div>
        <p class="hint" id="glb-info">Nenhum GLB carregado.</p>
      </div>
      <div class="group"><h2>Clipes do arquivo</h2><div class="chips" id="glb-clips"></div>
        <div class="actions"><button class="btn" id="glb-stop" type="button">Parar clipe</button></div>
        <p class="hint">Enquanto um clipe do arquivo toca, as animações e os keyframes da Forja ficam em pausa. Ao parar, o corpo volta a obedecê-los.</p></div>
      <div class="group"><h2>Morph targets</h2>
        <div class="kf-grid"><label>Morph<select id="glb-morph"></select></label>
          <label>Intensidade <output id="o-glb-morph"></output><input type="range" id="glb-morph-val" min="0" max="1" step="0.01" value="0"></label></div>
        <div class="actions"><button class="btn" id="glb-morph-reset" type="button">Zerar todos</button></div>
        <p class="hint" id="glb-morph-info"></p></div>
    </div>

    <div role="tabpanel" id="tab-visual" aria-labelledby="t-visual" hidden>''')
rep('["animar", "Animar"], ["visual", "Visual"]', '["animar", "Animar"], ["glb", "Corpo GLB"], ["visual", "Visual"]')

# ---------- estado ----------
rep("kfMarker = null, kfRecState = null;", "kfMarker = null, kfRecState = null;\n  /* corpo GLB com esqueleto */\n  var RIG = window.ForjaRig, glb = null;")

# ---------- applyPose: alimenta os ossos do GLB com a mesma pose ----------
rep("    if (joints.hips) joints.hips.position.y = hipsBase + (kfOn ? kfHips : an ? an.hipsY : 0);\n  }",
    "    if (joints.hips) joints.hips.position.y = hipsBase + (kfOn ? kfHips : an ? an.hipsY : 0);\n"
    "    if (glb && glb.on && !glb.playing) glbDrive(kfOn ? kfWork : an ? an.joints : pose, kfOn ? kfHips : an ? an.hipsY : 0);\n  }")

# ---------- rebuild: o corpo da Forja fica escondido enquanto o GLB está em uso ----------
rep("    kfAttachMarker();\n    if (kfOn) applyPose();", "    kfAttachMarker();\n    if (glb && glb.on) charRoot.visible = false;\n    if (kfOn || (glb && glb.on)) applyPose();")

# ---------- laço: mixer dos clipes do arquivo ----------
rep("      if (kfOn) kfTick(dt);\n      else if (ch.anim !== \"nenhuma\" && playing) { animT += dt; applyPose(); }",
    "      if (glb && glb.on && glb.playing && glb.mixer) glb.mixer.update(dt);\n"
    "      if (kfOn) kfTick(dt);\n      else if (ch.anim !== \"nenhuma\" && playing) { animT += dt; applyPose(); }")

# ---------- estilo gráfico ----------
rep("    syncStyleUI();\n    toast(next === \"ps2\"", "    glbStyle();\n    syncStyleUI();\n    toast(next === \"ps2\"")

# ---------- seleção por clique só no corpo da Forja ----------
rep("if (!built || $(\"tab-animar\").hidden || !charRoot || !T.Raycaster) return;",
    "if (!built || $(\"tab-animar\").hidden || !charRoot || !T.Raycaster || (glb && glb.on)) return;")

# ---------- exportação ----------
rep("    var clip = useKf ? makeKfClip() : makeClip();", "    var clip = useKf ? makeKfClip() : makeClip();\n    var target = glb && glb.on ? glb.root : charRoot;")
rep("    exporter.parse(charRoot, function (result) {", "    exporter.parse(target, function (result) {")
rep("""  function makeClip() {
    if (ch.anim === "nenhuma" || !T.AnimationClip) return null;
    var def = C.ANIMS[ch.anim], dur = def.period / ch.animSpeed;""", """  function makeClip() {
    if (ch.anim === "nenhuma" || !T.AnimationClip) return null;
    var def = C.ANIMS[ch.anim], dur = def.period / ch.animSpeed;
    if (glb && glb.on) {
      var gn = Math.max(2, Math.round(dur * 30)), gt = [], gf = [], gi;
      for (gi = 0; gi <= gn; gi++) { var tt = (gi / gn) * dur; gt.push(tt); gf.push(C.animate(ch.anim, tt, ch.animSpeed)); }
      return glbClip(ch.anim, dur, gt, gf);
    }""")
rep("""  function makeKfClip() {
    var b = KF.bake(kf), tracks = [], q = new T.Quaternion();""", """  function makeKfClip() {
    var b = KF.bake(kf), tracks = [], q = new T.Quaternion();
    if (glb && glb.on) return glbClip(kf.nome || "Animação", kf.duracao, b.times, b.frames);""")

# ---------- funções do corpo GLB ----------
rep("  /* ---------- início ---------- */", r'''  /* ---------- corpo GLB ---------- */
  function glbRead(buf, fileName) {
    if (!T.GLTFLoader) { toast("O leitor de GLB não carregou. Verifique a conexão e recarregue."); return; }
    var head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (head.length < 4 || String.fromCharCode(head[0], head[1], head[2], head[3]) !== "glTF") { toast("Esse arquivo não é um .glb binário."); return; }
    try {
      new T.GLTFLoader().parse(buf, "", function (g) {
        try { glbSetup(g, fileName); } catch (e) { toast("O GLB abriu, mas não consegui preparar o esqueleto: " + (e && e.message ? e.message : "erro")); }
      }, function (e) { toast("Não consegui ler esse GLB" + (e && e.message ? ": " + e.message : ".")); });
    } catch (e) { toast("Não consegui ler esse GLB."); }
  }
  function glbDispose() {
    if (!glb) return;
    if (glb.mixer) { try { glb.mixer.stopAllAction(); } catch (e) { /* já parado */ } }
    scene.remove(glb.root);
    disposeTree(glb.root);
    glb = null;
  }
  function glbSetup(g, fileName) {
    var root = g.scene || (g.scenes && g.scenes[0]);
    if (!root) throw new Error("arquivo sem cena");
    glbDispose();
    var q = new T.Quaternion(), v = new T.Vector3(), objs = [], i;
    // altura do corpo = altura do personagem da Forja, e pés no chão
    root.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(root), size = box.getSize ? box.getSize(new T.Vector3()) : { y: 0 };
    var scale = size.y > 1e-6 ? 1.78 / size.y : 1;
    root.scale.multiplyScalar(scale);
    root.updateMatrixWorld(true);
    box = new T.Box3().setFromObject(root);
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
    root.traverse(function (o) { objs.push(o); });
    var names = [], byName = {};
    objs.forEach(function (o) { if (o.isBone) { names.push(o.name); if (!byName[o.name]) byName[o.name] = o; } });
    var mapped = RIG.mapBones(names), map = {}, obj = {};
    Object.keys(mapped.map).forEach(function (j) { map[j] = byName[mapped.map[j]].uuid; });
    objs.forEach(function (o) { obj[o.uuid] = o; });
    var desc = objs.map(function (o) {
      o.getWorldQuaternion(q); o.getWorldPosition(v);
      return { name: o.uuid, parent: o.parent && obj[o.parent.uuid] ? o.parent.uuid : null,
        worldQ: [q.x, q.y, q.z, q.w], worldPos: [v.x, v.y, v.z], localQ: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w] };
    });
    var morphs = {}, tris = 0, nMesh = 0;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      nMesh++;
      var gm = o.geometry;
      if (gm) tris += Math.round((gm.index ? gm.index.count : gm.attributes && gm.attributes.position ? gm.attributes.position.count : 0) / 3);
      if (o.morphTargetDictionary) Object.keys(o.morphTargetDictionary).forEach(function (k) { (morphs[k] = morphs[k] || []).push({ mesh: o, idx: o.morphTargetDictionary[k] }); });
      o.castShadow = true; o.receiveShadow = !ps2();
      o.frustumCulled = false;
    });
    var restAll = [];
    objs.forEach(function (o) { if (o.isBone) restAll.push({ o: o, px: o.position.x, py: o.position.y, pz: o.position.z, q: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w] }); });
    var restPos = {};
    Object.keys(map).forEach(function (j) { var b = obj[map[j]]; restPos[j] = { x: b.position.x, y: b.position.y, z: b.position.z }; });
    glb = { root: root, on: true, playing: false, scale: scale, desc: desc, map: map, obj: obj, missing: mapped.missing, nameMap: mapped.map,
      prep: null, restPos: restPos, restAll: restAll, clips: g.animations || [], mixer: null, morphs: morphs, tris: tris, meshes: nMesh, file: fileName || "corpo.glb", origMats: [] };
    glb.prep = RIG.prepare(desc, map, $("glb-norm").checked);
    if (T.AnimationMixer && glb.clips.length) glb.mixer = new T.AnimationMixer(root);
    scene.add(root);
    if (charRoot) charRoot.visible = false;
    glbStyle();
    glbRefresh();
    applyPose();
    toast("Corpo carregado: " + (17 - mapped.missing.length) + " de 17 juntas reconhecidas.");
  }
  function glbDrive(offsets, hipsY) {
    var res = RIG.pose(glb.prep, offsets), j;
    Object.keys(res).forEach(function (bone) {
      var o = glb.obj[bone], r = res[bone];
      o.quaternion.set(r[0], r[1], r[2], r[3]);
    });
    if (glb.map.hips && glb.restPos.hips) {
      var hb = glb.obj[glb.map.hips];
      hb.position.y = glb.restPos.hips.y + (hipsY || 0) / glb.scale;
    }
  }
  function glbClip(name, dur, times, frames) {
    var tracks = [], keys = {}, hipsNeeded = false;
    frames.forEach(function (f) { Object.keys(f.joints).forEach(function (j) { if (glb.prep[j]) keys[j] = true; }); if (f.hipsY) hipsNeeded = true; });
    var per = frames.map(function (f) { return RIG.pose(glb.prep, f.joints); });
    Object.keys(keys).forEach(function (j) {
      var bone = glb.prep[j].bone, vals = [];
      per.forEach(function (r) { var qq = r[bone]; vals.push(qq[0], qq[1], qq[2], qq[3]); });
      tracks.push(new T.QuaternionKeyframeTrack(glb.obj[bone].name + ".quaternion", times, vals));
    });
    if (hipsNeeded && glb.map.hips && glb.restPos.hips) {
      var hp = [], rp = glb.restPos.hips;
      frames.forEach(function (f) { hp.push(rp.x, rp.y + (f.hipsY || 0) / glb.scale, rp.z); });
      tracks.push(new T.VectorKeyframeTrack(glb.obj[glb.map.hips].name + ".position", times, hp));
    }
    return new T.AnimationClip(name, dur, tracks);
  }
  /* PS2: materiais simples e texturas sem suavização também no corpo importado */
  function glbStyle() {
    if (!glb) return;
    glb.root.traverse(function (o) {
      if (!o.isMesh) return;
      o.receiveShadow = !ps2();
      var list = Array.isArray(o.material) ? o.material : [o.material], out = [];
      list.forEach(function (m) {
        if (!m) { out.push(m); return; }
        var orig = m.userData && m.userData.forjaOrig ? m.userData.forjaOrig : m;
        var next = orig;
        if (ps2()) {
          next = new T.MeshLambertMaterial({ color: orig.color || 0xffffff, map: orig.map || null, transparent: !!orig.transparent, opacity: orig.opacity == null ? 1 : orig.opacity, side: orig.side, alphaTest: orig.alphaTest || 0 });
          next.skinning = orig.skinning; next.morphTargets = orig.morphTargets; next.morphNormals = orig.morphNormals;
          next.userData = { forjaOrig: orig };
          if (orig.map) { orig.map.magFilter = T.NearestFilter; orig.map.minFilter = T.NearestMipmapNearestFilter; orig.map.needsUpdate = true; }
        } else if (orig.map) { orig.map.magFilter = T.LinearFilter; orig.map.minFilter = T.LinearMipmapLinearFilter; orig.map.needsUpdate = true; }
        out.push(next);
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    });
  }
  function glbSetMorph(name, v) {
    if (!glb || !glb.morphs[name]) return;
    glb.morphs[name].forEach(function (m) { if (m.mesh.morphTargetInfluences) m.mesh.morphTargetInfluences[m.idx] = v; });
  }
  function glbMorphValue(name) {
    var arr = glb && glb.morphs[name];
    return arr && arr[0].mesh.morphTargetInfluences ? arr[0].mesh.morphTargetInfluences[arr[0].idx] || 0 : 0;
  }
  function glbStopClip() {
    if (!glb) return;
    if (glb.mixer) glb.mixer.stopAllAction();
    glb.playing = false;
    glb.restAll.forEach(function (r) { r.o.position.set(r.px, r.py, r.pz); r.o.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]); });
    Object.keys(refs.glbClips || {}).forEach(function (k) { refs.glbClips[k].setAttribute("aria-pressed", "false"); });
    applyPose();
  }
  function glbRefresh() {
    if (!built) return;
    var info = $("glb-info"), cl = $("glb-clips"), sel = $("glb-morph");
    cl.textContent = ""; sel.textContent = "";
    refs.glbClips = {};
    if (!glb) {
      info.textContent = "Nenhum GLB carregado.";
      $("glb-morph-info").textContent = "";
      $("o-glb-morph").textContent = "";
      return;
    }
    info.textContent = glb.file + " · " + glb.meshes + " malha(s), " + glb.tris.toLocaleString("pt-BR") + " triângulos · juntas reconhecidas: " + (17 - glb.missing.length) + "/17" +
      (glb.missing.length ? " · faltam: " + glb.missing.join(", ") : "") + (glb.tris > 60000 ? " · malha pesada para o estilo PS2" : "");
    glb.clips.forEach(function (clip, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = clip.name || "Clipe " + (i + 1);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        if (!glb.mixer) return;
        kfPlay = false;
        glb.mixer.stopAllAction();
        var a = glb.mixer.clipAction(clip);
        a.reset(); a.play();
        glb.playing = true;
        Object.keys(refs.glbClips).forEach(function (k) { refs.glbClips[k].setAttribute("aria-pressed", String(k === String(i))); });
      });
      cl.appendChild(b);
      refs.glbClips[i] = b;
    });
    if (!glb.clips.length) { var p = document.createElement("span"); p.className = "hint"; p.textContent = "Este arquivo não traz clipes."; cl.appendChild(p); }
    var names = Object.keys(glb.morphs).sort();
    names.forEach(function (n) { var o = document.createElement("option"); o.value = n; o.textContent = n; sel.appendChild(o); });
    $("glb-morph-info").textContent = names.length ? names.length + " morph targets. Escolha um e ajuste a intensidade." : "Este arquivo não traz morph targets.";
    glbSyncMorph();
  }
  function glbSyncMorph() {
    var sel = $("glb-morph");
    var v = sel.value ? glbMorphValue(sel.value) : 0;
    $("glb-morph-val").value = v;
    $("o-glb-morph").textContent = Math.round(v * 100) + "%";
  }
  function glbBind() {
    $("glb-file").addEventListener("change", function () {
      var f = $("glb-file").files && $("glb-file").files[0];
      if (!f) return;
      if (f.size > 60 * 1024 * 1024) { toast("Arquivo muito grande (limite de 60 MB)."); return; }
      var done = function (buf) { glbRead(buf, f.name); };
      if (f.arrayBuffer) f.arrayBuffer().then(done, function () { toast("Não consegui ler o arquivo."); });
      else { var fr = new FileReader(); fr.onload = function () { done(fr.result); }; fr.onerror = function () { toast("Não consegui ler o arquivo."); }; fr.readAsArrayBuffer(f); }
    });
    $("glb-norm").addEventListener("change", function () {
      store("forja.glbnorm", $("glb-norm").checked ? "1" : "0");
      if (!glb) return;
      glb.prep = RIG.prepare(glb.desc, glb.map, $("glb-norm").checked);
      if (!glb.playing) applyPose();
    });
    $("glb-off").addEventListener("click", function () {
      if (!glb) { toast("Nenhum GLB em uso."); return; }
      glbDispose();
      if (charRoot) charRoot.visible = true;
      glbRefresh();
      applyPose();
      toast("De volta ao corpo da Forja.");
    });
    $("glb-stop").addEventListener("click", glbStopClip);
    $("glb-morph").addEventListener("change", glbSyncMorph);
    $("glb-morph-val").addEventListener("input", function () {
      var n = $("glb-morph").value;
      if (!n) return;
      var v = parseFloat($("glb-morph-val").value) || 0;
      glbSetMorph(n, v);
      $("o-glb-morph").textContent = Math.round(v * 100) + "%";
    });
    $("glb-morph-reset").addEventListener("click", function () {
      if (!glb) return;
      Object.keys(glb.morphs).forEach(function (n) { glbSetMorph(n, 0); });
      glbSyncMorph();
    });
    if (store("forja.glbnorm") === "0") $("glb-norm").checked = false;
  }

  /* ---------- início ---------- */''')
rep("    kfBind();\n    var saved = store(\"forja.atual\");", "    kfBind();\n    glbBind();\n    var saved = store(\"forja.atual\");")

open(OUT, "w", encoding="utf-8").write(s)
print("ok", len(s))
