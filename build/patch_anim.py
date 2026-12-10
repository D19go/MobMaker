#!/usr/bin/env python3
# Camada de animação (editor de keyframes) sobre a versão PS2 do 2.0.
import io, re

SRC = "dist/Forja-de-Personagens-PS2.html"
OUT = "dist/Forja-de-Personagens-PS2-Animacao.html"
s = open(SRC, encoding="utf-8").read()
keys_js = open("src/keys.js", encoding="utf-8").read()


def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (s.count(old), old[:80])
    s = s.replace(old, new)


# ---------- CSS ----------
rep(".hint { color: var(--muted); font-size: 0.85rem; margin: 0; }",
    """.hint { color: var(--muted); font-size: 0.85rem; margin: 0; }
.kf-track { position: relative; height: 30px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel, transparent); overflow: hidden; }
.kf-track .head { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--accent); pointer-events: none; }
.kf-track button.kf { position: absolute; top: 6px; width: 14px; height: 18px; margin-left: -7px; padding: 0; border: 1px solid var(--accent); background: var(--bg); transform: rotate(0deg); border-radius: 3px; cursor: pointer; }
.kf-track button.kf[aria-pressed="true"] { background: var(--accent); }
.kf-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
.kf-grid label { display: grid; gap: 2px; font-size: 0.85rem; }
#kf-box input[type=number], #kf-box input[type=text], #kf-box select, #kf-box textarea { width: 100%; min-width: 0; box-sizing: border-box; }
#kf-box textarea { min-height: 70px; font-family: ui-monospace, monospace; font-size: 0.8rem; }
#kf-lib { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
#kf-lib li { display: flex; gap: 6px; align-items: center; }
#kf-lib li .btn:first-child { flex: 1; text-align: left; }""")

# ---------- HTML ----------
rep("""    <div role="tabpanel" id="tab-animar" aria-labelledby="t-animar" hidden>
""", """    <div role="tabpanel" id="tab-animar" aria-labelledby="t-animar" hidden>
      <div class="group" id="kf-box"><h2>Editor de keyframes</h2>
        <p class="hint">Clique numa parte do personagem (ou escolha a junta abaixo), gire com os controles e grave um keyframe no instante desejado. O app interpola o resto.</p>
        <div class="kf-grid">
          <label>Junta<select id="kf-joint"></select></label>
          <label>Pose de partida<select id="kf-pose"></select></label>
        </div>
        <div class="row"><label for="kf-x">Frente / trás (X)</label><output id="o-kf-x"></output><input type="range" id="kf-x" min="-180" max="180" step="1" value="0"></div>
        <div class="row"><label for="kf-y">Giro (Y)</label><output id="o-kf-y"></output><input type="range" id="kf-y" min="-180" max="180" step="1" value="0"></div>
        <div class="row"><label for="kf-z">Abrir / inclinar (Z)</label><output id="o-kf-z"></output><input type="range" id="kf-z" min="-180" max="180" step="1" value="0"></div>
        <div class="row"><label for="kf-hip">Altura do quadril</label><output id="o-kf-hip"></output><input type="range" id="kf-hip" min="-0.3" max="0.3" step="0.005" value="0"></div>
        <div class="actions"><button class="btn" id="kf-mirror" type="button">Copiar para o lado oposto</button><button class="btn" id="kf-zero" type="button">Zerar junta</button></div>
        <div class="row"><label for="kf-time">Tempo</label><output id="o-kf-time"></output><input type="range" id="kf-time" min="0" max="3" step="0.0333" value="0"></div>
        <div class="kf-track" id="kf-track" aria-label="Linha do tempo"><div class="head" id="kf-head"></div></div>
        <div class="actions">
          <button class="btn" id="kf-play" type="button">Tocar</button>
          <button class="btn primary" id="kf-rec" type="button">Gravar keyframe</button>
          <button class="btn" id="kf-prev" type="button" aria-label="Keyframe anterior">◀</button>
          <button class="btn" id="kf-next" type="button" aria-label="Próximo keyframe">▶</button>
          <button class="btn" id="kf-del" type="button">Excluir</button>
        </div>
        <div class="kf-grid">
          <label>Nome<input type="text" id="kf-name" maxlength="40"></label>
          <label>Duração (s)<input type="number" id="kf-dur" min="0.5" max="60" step="0.5"></label>
          <label>Quadros por segundo<input type="number" id="kf-fps" min="12" max="60" step="1"></label>
          <label>Transição<select id="kf-ease"></select></label>
          <label>Mover keyframe para (s)<input type="number" id="kf-keytime" min="0" step="0.05"></label>
        </div>
        <div class="actions">
          <label><input type="checkbox" id="kf-loop"> Repetir em ciclo</label>
          <button class="btn" id="kf-move" type="button">Mover</button>
          <button class="btn" id="kf-close" type="button">Fechar ciclo</button>
        </div>
        <div class="actions">
          <button class="btn" id="kf-conv" type="button">Usar a animação atual como base</button>
          <button class="btn" id="kf-clear" type="button">Limpar clipe</button>
          <button class="btn" id="kf-off" type="button">Voltar à pose do personagem</button>
        </div>
        <p class="hint" id="kf-info"></p>
      </div>
      <div class="group"><h2>Salvar e exportar o clipe</h2>
        <div class="actions">
          <button class="btn" id="kf-save-json" type="button">Salvar JSON</button>
          <button class="btn" id="kf-glb" type="button">Exportar GLB do clipe</button>
          <button class="btn" id="kf-video" type="button">Gravar vídeo</button>
        </div>
        <label for="kf-json-box" class="hint">Colar um clipe em JSON</label>
        <textarea id="kf-json-box" spellcheck="false" placeholder='{"versao":1,"keyframes":[...]}'></textarea>
        <div class="actions"><button class="btn" id="kf-json-load" type="button">Carregar JSON colado</button><button class="btn" id="kf-lib-save" type="button">Guardar na biblioteca</button></div>
        <ul id="kf-lib"></ul>
        <p class="hint">JSON guarda o clipe editável. O GLB leva as trilhas de rotação para Blender e outros programas. O vídeo é só imagem: não guarda esqueleto nem permite editar.</p>
      </div>
""")

# ---------- script do módulo puro, antes do script do app ----------
rep("</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).",
    "</script>\n<script>\n" + keys_js + "\n</script>\n<script>\n/* Interface e render 3D (v2, estilo Fuse).")

# ---------- estado ----------
rep("var animT = 0, playing = true;",
    """var animT = 0, playing = true;
  /* editor de keyframes */
  var KF = window.ForjaKeys, kf = null, kfOn = false, kfPlay = false, kfT = 0, kfSel = "armR", kfWork = {}, kfHips = 0, kfEdited = {},
    kfMarker = null, kfRecState = null;""")

# ---------- applyPose ----------
rep("""    var pose = (C.POSES[ch.pose] || C.POSES.neutra).joints;
    var an = currentAnim();
    Object.keys(joints).forEach(function (name) {
      if (name.indexOf("tail") === 0) return;
      var r = rest[name] || [0, 0, 0];
      var p = an ? [0, 0, 0] : pose[name] || [0, 0, 0];
      var a = (an && an.joints[name]) || [0, 0, 0];
      joints[name].rotation.set((r[0] + p[0] + a[0]) * DEG, (r[1] + p[1] + a[1]) * DEG, (r[2] + p[2] + a[2]) * DEG);
    });
    if (joints.hips) joints.hips.position.y = hipsBase + (an ? an.hipsY : 0);""",
    """    var pose = (C.POSES[ch.pose] || C.POSES.neutra).joints;
    var an = kfOn ? null : currentAnim();
    Object.keys(joints).forEach(function (name) {
      if (name.indexOf("tail") === 0) return;
      var r = rest[name] || [0, 0, 0];
      var p = an || kfOn ? [0, 0, 0] : pose[name] || [0, 0, 0];
      var a = kfOn ? kfWork[name] || [0, 0, 0] : (an && an.joints[name]) || [0, 0, 0];
      joints[name].rotation.set((r[0] + p[0] + a[0]) * DEG, (r[1] + p[1] + a[1]) * DEG, (r[2] + p[2] + a[2]) * DEG);
    });
    if (joints.hips) joints.hips.position.y = hipsBase + (kfOn ? kfHips : an ? an.hipsY : 0);""")

# ---------- rebuild: marcador de junta ----------
rep("""    scene.add(charRoot);
    if (controls) controls.target.y = 0.5 + 0.42 * C.effective(ch).height;""",
    """    scene.add(charRoot);
    if (controls) controls.target.y = 0.5 + 0.42 * C.effective(ch).height;
    kfAttachMarker();
    if (kfOn) applyPose();""")

# ---------- laço de render ----------
rep("""      if (ch.anim !== "nenhuma" && playing) { animT += dt; applyPose(); }
      controls.update();
      renderer.render(scene, camera);""",
    """      if (kfOn) kfTick(dt);
      else if (ch.anim !== "nenhuma" && playing) { animT += dt; applyPose(); }
      controls.update();
      renderer.render(scene, camera);
      kfCaptureFrame();""")

# ---------- seleção de junta clicando no personagem ----------
rep("""    canvas.addEventListener("pointerdown", function (e) { downXY = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", function (e) {""",
    """    canvas.addEventListener("pointerdown", function (e) { downXY = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", function (e) {
      if (downXY && Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) <= 5) kfPick(canvas, e);
    });
    canvas.addEventListener("pointerup", function (e) {""")

# ---------- seleção de aba e chips ----------
rep("""    store("forja.aba", id);
  }""", """    store("forja.aba", id);
    kfRefreshMarker();
  }""")
rep("""        var next = C.setPose(ch, id);
        if (next.anim !== "nenhuma") next = C.setAnim(next, "nenhuma");
        commit(next, []);""", """        kfStop();
        var next = C.setPose(ch, id);
        if (next.anim !== "nenhuma") next = C.setAnim(next, "nenhuma");
        commit(next, []);""")
rep("""function () { animT = 0; commit(C.setAnim(ch, id), []); });""",
    """function () { kfStop(); animT = 0; commit(C.setAnim(ch, id), []); });""")
rep("""Object.keys(refs.pose).forEach(function (id) { refs.pose[id].setAttribute("aria-pressed", String(ch.anim === "nenhuma" && ch.pose === id)); });
    Object.keys(refs.anim).forEach(function (id) { refs.anim[id].setAttribute("aria-pressed", String(ch.anim === id)); });""",
    """Object.keys(refs.pose).forEach(function (id) { refs.pose[id].setAttribute("aria-pressed", String(!kfOn && ch.anim === "nenhuma" && ch.pose === id)); });
    Object.keys(refs.anim).forEach(function (id) { refs.anim[id].setAttribute("aria-pressed", String(!kfOn && ch.anim === id)); });""")

# ---------- exportação: clipe do editor e marcador oculto ----------
rep("""  function exportPNG() {
    renderer.render(scene, camera);""", """  function exportPNG() {
    if (kfMarker) kfMarker.visible = false;
    renderer.render(scene, camera);
    kfRefreshMarker();""")
rep("""  function exportGLB() {
    if (!T.GLTFExporter) { toast("Exportador 3D não carregou."); return; }
    var exporter = new T.GLTFExporter();
    var viaCap = !!downloads;
    var clip = makeClip();
    var opts = { binary: !viaCap };
    if (clip) opts.animations = [clip];
    exporter.parse(charRoot, function (result) {""", """  function exportGLB(forceKf) {
    if (!T.GLTFExporter) { toast("Exportador 3D não carregou."); return; }
    if (forceKf === true && !(kf && kf.keyframes.length >= 2)) { toast("Grave pelo menos dois keyframes para exportar o clipe."); return; }
    var exporter = new T.GLTFExporter();
    var viaCap = !!downloads;
    var useKf = (forceKf === true || kfOn) && kf && kf.keyframes.length >= 2;
    var clip = useKf ? makeKfClip() : makeClip();
    var opts = { binary: !viaCap };
    if (clip) opts.animations = [clip];
    if (kfMarker) kfMarker.visible = false;
    exporter.parse(charRoot, function (result) {""")
rep("""    }, opts);
  }

  /* ---------- início ---------- */""", """    }, opts);
    kfRefreshMarker();
  }

  /* ---------- editor de keyframes ---------- */
  function kfOrNew() { if (!kf) kf = KF.newClip(ch.name); return kf; }
  function kfAvailable() { return KF.JOINTS.filter(function (j) { return !!joints[j]; }); }
  function kfPersist() { try { store("forja.kf", JSON.stringify(kf)); } catch (e) { /* sem armazenamento */ } }
  function kfEnter() {
    if (kfOn) return;
    kfOn = true;
    kfOrNew();
    kfLoadPose();
    syncUI();
  }
  function kfStop() {
    if (!kfOn && !kfPlay) return;
    kfOn = false; kfPlay = false;
    kfWork = {}; kfEdited = {}; kfHips = 0;
    if (built) { syncUI(); kfRefresh(); }
    if (joints.hips) applyPose();
  }
  function kfLoadPose() {
    var smp = kf && kf.keyframes.length ? KF.sample(kf, kfT) : { joints: {}, hipsY: 0 };
    kfWork = {};
    Object.keys(smp.joints).forEach(function (j) { kfWork[j] = smp.joints[j]; });
    Object.keys(kfEdited).forEach(function (j) { if (j !== "_quadril") kfWork[j] = kfWork[j] || [0, 0, 0]; });
    kfHips = smp.hipsY || 0;
    applyPose();
  }
  function kfTick(dt) {
    if (!kfPlay || !kf) return;
    kfT += dt;
    if (kfT >= kf.duracao) {
      if (kf.loop) kfT = kfT % kf.duracao; else { kfT = kf.duracao; kfPlay = false; $("kf-play").textContent = "Tocar"; }
    }
    kfEdited = {};
    kfLoadPose();
    kfRefreshTime();
  }
  function kfCurrent() { return kfWork[kfSel] || [0, 0, 0]; }
  function kfSetRot(axis, v) {
    kfEnter();
    kfPlay = false; $("kf-play").textContent = "Tocar";
    var r = kfCurrent().slice();
    r[axis] = KF.cleanRot([v, v, v])[0];
    kfWork[kfSel] = r;
    kfEdited[kfSel] = true;
    applyPose();
    kfRefreshSliders();
  }
  function kfRefreshSliders() {
    var r = kfCurrent(), ax = ["x", "y", "z"];
    ax.forEach(function (a, i) { $("kf-" + a).value = r[i]; $("o-kf-" + a).textContent = Math.round(r[i]) + "°"; });
    $("kf-hip").value = kfHips;
    $("o-kf-hip").textContent = Math.round(kfHips * 1000) / 10 + " cm";
  }
  function kfRefreshTime() {
    if (!kf) return;
    $("kf-time").value = kfT;
    $("o-kf-time").textContent = kfT.toFixed(2) + " s / " + kf.duracao.toFixed(1) + " s";
    $("kf-head").style.left = (kf.duracao ? (kfT / kf.duracao) * 100 : 0) + "%";
  }
  function kfRefreshTrack() {
    var tr = $("kf-track");
    Array.prototype.slice.call(tr.children).forEach(function (c) { if (c.id !== "kf-head") tr.removeChild(c); });
    if (!kf) return;
    var at = KF.findKey(kf, kfT);
    kf.keyframes.forEach(function (k, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "kf";
      b.style.left = (kf.duracao ? (k.tempo / kf.duracao) * 100 : 0) + "%";
      b.setAttribute("aria-label", "Keyframe em " + k.tempo.toFixed(2) + " s");
      b.setAttribute("aria-pressed", String(i === at));
      b.addEventListener("click", function () { kfGo(k.tempo); });
      tr.appendChild(b);
    });
  }
  function kfRefreshInfo() {
    if (!kf) { $("kf-info").textContent = "Nenhum clipe ainda. Grave um keyframe ou converta a animação atual."; return; }
    var at = KF.findKey(kf, kfT), n = kf.keyframes.length;
    $("kf-info").textContent = n + " keyframe" + (n === 1 ? "" : "s") + " · " + KF.keyedJoints(kf).length + " juntas animadas" +
      (at >= 0 ? " · você está sobre o keyframe " + (at + 1) : "") + (Object.keys(kfEdited).length ? " · alterações ainda não gravadas" : "");
  }
  function kfRefreshMarker() {
    if (!kfMarker) return;
    var tabOpen = built && !$("tab-animar").hidden;
    kfMarker.visible = !!(tabOpen && kfMarker.parent);
  }
  function kfAttachMarker() {
    kfMarker = null;
    if (!joints[kfSel]) { var f = kfAvailable(); if (f.length) kfSel = f[0]; else return; }
    kfMarker = new T.Mesh(new T.SphereGeometry(0.035, 10, 8), new T.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.9, depthTest: false }));
    kfMarker.renderOrder = 999;
    kfMarker.castShadow = false;
    joints[kfSel].add(kfMarker);
    kfRefreshMarker();
  }
  function kfSelect(j) {
    if (!joints[j]) return;
    if (kfMarker && kfMarker.parent) kfMarker.parent.remove(kfMarker);
    kfSel = j;
    kfAttachMarker();
    if (built) { $("kf-joint").value = j; kfRefreshSliders(); }
  }
  function kfPick(canvas, e) {
    if (!built || $("tab-animar").hidden || !charRoot || !T.Raycaster) return;
    var r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    var hits = ray.intersectObject(charRoot, true), i, o;
    for (i = 0; i < hits.length; i++) {
      if (hits[i].object === kfMarker) continue;
      for (o = hits[i].object; o; o = o.parent) {
        if (o.name && KF.JOINTS.indexOf(o.name) !== -1 && joints[o.name] === o) { kfSelect(o.name); return; }
      }
    }
  }
  function kfGo(t) {
    kfEnter();
    kfPlay = false; $("kf-play").textContent = "Tocar";
    kfT = KF.snapTime(kf, t);
    kfEdited = {};
    kfLoadPose();
    kfRefresh();
  }
  function kfRefresh() {
    if (!built) return;
    var c = kf || KF.newClip(ch.name);
    $("kf-name").value = c.nome;
    $("kf-dur").value = c.duracao;
    $("kf-fps").value = c.fps;
    $("kf-loop").checked = !!c.loop;
    $("kf-ease").value = c.ease;
    $("kf-time").max = c.duracao;
    $("kf-time").step = 1 / c.fps;
    $("kf-play").textContent = kfPlay ? "Pausar" : "Tocar";
    var at = kf ? KF.findKey(kf, kfT) : -1;
    $("kf-keytime").value = at >= 0 ? kf.keyframes[at].tempo : "";
    kfRefreshSliders(); kfRefreshTime(); kfRefreshTrack(); kfRefreshInfo(); kfRefreshLib();
  }
  function kfApply(next, msg) {
    kf = next;
    kfPersist();
    if (kfOn) kfLoadPose();
    kfRefresh();
    if (msg) toast(msg);
  }
  function kfLib() {
    try { var v = JSON.parse(store("forja.clips") || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function kfRefreshLib() {
    var box = $("kf-lib");
    box.textContent = "";
    kfLib().forEach(function (item, i) {
      var li = document.createElement("li"), b = document.createElement("button"), d = document.createElement("button");
      b.type = "button"; b.className = "btn"; b.textContent = item.nome + " · " + item.keyframes.length + " kf";
      d.type = "button"; d.className = "btn"; d.textContent = "Excluir"; d.setAttribute("aria-label", "Excluir " + item.nome);
      b.addEventListener("click", function () {
        var r = KF.sanitize(item);
        if (!r.ok) { toast(r.error); return; }
        kfEnter(); kfT = 0; kfEdited = {}; kfApply(r.clip, "Clipe carregado.");
      });
      d.addEventListener("click", function () { var l = kfLib(); l.splice(i, 1); store("forja.clips", JSON.stringify(l)); kfRefreshLib(); });
      li.appendChild(b); li.appendChild(d); box.appendChild(li);
    });
  }
  function makeKfClip() {
    var b = KF.bake(kf), tracks = [], q = new T.Quaternion();
    KF.keyedJoints(kf).forEach(function (name) {
      if (!joints[name]) return;
      var r = rest[name] || [0, 0, 0], vals = [];
      b.frames.forEach(function (f) {
        var a = f.joints[name] || [0, 0, 0];
        q.setFromEuler(new T.Euler((r[0] + a[0]) * DEG, (r[1] + a[1]) * DEG, (r[2] + a[2]) * DEG, "XYZ"));
        vals.push(q.x, q.y, q.z, q.w);
      });
      tracks.push(new T.QuaternionKeyframeTrack(name + ".quaternion", b.times, vals));
    });
    if (KF.hasHips(kf)) {
      var pos = [];
      b.frames.forEach(function (f) { pos.push(0, hipsBase + f.hipsY, 0); });
      tracks.push(new T.VectorKeyframeTrack("hips.position", b.times, pos));
    }
    return new T.AnimationClip(kf.nome || "Animação", kf.duracao, tracks);
  }
  /* gravação de vídeo: copia cada quadro para um canvas ampliado e grava esse canvas */
  function kfCaptureFrame() {
    if (!kfRecState || !kfRecState.canvas) return;
    var src = $("view"), c = kfRecState.canvas, g = c.getContext("2d");
    g.imageSmoothingEnabled = !ps2();
    g.drawImage(src, 0, 0, c.width, c.height);
  }
  function kfRecordVideo() {
    if (kfRecState) { kfRecState.stop(); return; }
    var view = $("view");
    if (!window.MediaRecorder || !document.createElement("canvas").captureStream) { toast("Este navegador não grava vídeo da tela."); return; }
    var dur = 0;
    if (kfOn && kf && kf.keyframes.length >= 2) dur = kf.duracao;
    else if (!kfOn && ch.anim !== "nenhuma") dur = C.ANIMS[ch.anim].period / ch.animSpeed;
    if (!dur) { toast("Grave keyframes ou escolha uma animação antes de gravar o vídeo."); return; }
    var k = ps2() ? Math.max(2, Math.round(1 / ps2Scale)) : 1;
    k = Math.max(1, Math.min(k, Math.floor(1920 / Math.max(1, view.width))));
    var cv = document.createElement("canvas");
    cv.width = view.width * k; cv.height = view.height * k;
    var stream = cv.captureStream(30), mime = "";
    ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].some(function (m) {
      if (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(m)) { mime = m; return true; }
      return false;
    });
    var rec, chunks = [], timer;
    try { rec = new window.MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { toast("Não consegui iniciar a gravação."); return; }
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = function () {
      clearTimeout(timer);
      kfRecState = null;
      $("kf-video").textContent = "Gravar vídeo";
      if (!chunks.length) { toast("A gravação saiu vazia."); return; }
      saveFile(fileBase() + ".webm", new Blob(chunks, { type: "video/webm" }), "video/webm", "Vídeo gerado.");
    };
    kfRecState = { canvas: cv, stop: function () { if (rec.state !== "inactive") rec.stop(); } };
    if (kfOn) { kfT = 0; kfPlay = true; kfRefresh(); } else { animT = 0; playing = true; }
    rec.start();
    $("kf-video").textContent = "Parar gravação";
    timer = setTimeout(kfRecState.stop, dur * 1000 + 150);
  }
  function kfBind() {
    var js = $("kf-joint"), ps = $("kf-pose"), es = $("kf-ease");
    KF.JOINTS.forEach(function (j) { var o = document.createElement("option"); o.value = j; o.textContent = KF.LABELS[j]; js.appendChild(o); });
    var po = document.createElement("option"); po.value = ""; po.textContent = "Escolher…"; ps.appendChild(po);
    Object.keys(C.POSES).forEach(function (id) { var o = document.createElement("option"); o.value = id; o.textContent = C.POSES[id].label; ps.appendChild(o); });
    Object.keys(KF.EASES).forEach(function (id) { var o = document.createElement("option"); o.value = id; o.textContent = KF.EASES[id]; es.appendChild(o); });
    js.value = kfSel;
    js.addEventListener("change", function () { kfSelect(js.value); });
    ["x", "y", "z"].forEach(function (a, i) { $("kf-" + a).addEventListener("input", function () { kfSetRot(i, parseFloat($("kf-" + a).value)); kfRefreshInfo(); }); });
    $("kf-hip").addEventListener("input", function () {
      kfEnter(); kfPlay = false;
      kfHips = parseFloat($("kf-hip").value) || 0; kfEdited._quadril = true;
      applyPose(); kfRefreshSliders(); kfRefreshInfo();
    });
    $("kf-zero").addEventListener("click", function () { kfEnter(); kfWork[kfSel] = [0, 0, 0]; kfEdited[kfSel] = true; applyPose(); kfRefreshSliders(); kfRefreshInfo(); });
    $("kf-mirror").addEventListener("click", function () {
      kfEnter();
      var o = KF.mirrorName(kfSel);
      if (o === kfSel || !joints[o]) { toast("Essa junta não tem lado oposto."); return; }
      kfWork[o] = KF.mirrorRot(kfCurrent()); kfEdited[o] = true; applyPose(); kfRefreshInfo();
      toast("Copiado para " + KF.LABELS[o] + ".");
    });
    ps.addEventListener("change", function () {
      if (!ps.value) return;
      kfEnter(); kfPlay = false;
      var pj = C.POSES[ps.value].joints;
      KF.JOINTS.forEach(function (j) { if (pj[j]) { kfWork[j] = KF.cleanRot(pj[j]); kfEdited[j] = true; } });
      applyPose(); kfRefreshSliders(); kfRefreshInfo();
      ps.value = "";
    });
    $("kf-time").addEventListener("input", function () { kfGo(parseFloat($("kf-time").value) || 0); });
    $("kf-play").addEventListener("click", function () {
      kfEnter();
      if (kf.keyframes.length < 2) { toast("Grave pelo menos dois keyframes para tocar."); return; }
      kfPlay = !kfPlay;
      if (kfPlay && kfT >= kf.duracao) kfT = 0;
      kfEdited = {};
      kfRefresh();
    });
    $("kf-rec").addEventListener("click", function () {
      kfEnter();
      kfEdited[kfSel] = true;
      var r = KF.record(kf, kfT, kfWork, kfHips, kfEdited);
      if (r.error) { toast(r.error); return; }
      kfEdited = {};
      kfApply(r.clip, "Keyframe gravado em " + kfT.toFixed(2) + " s.");
    });
    $("kf-del").addEventListener("click", function () {
      if (!kf) return;
      var at = KF.findKey(kf, kfT);
      if (at < 0) { toast("Não há keyframe neste instante."); return; }
      kfApply(KF.removeKey(kf, at), "Keyframe excluído.");
    });
    function step(dir) {
      if (!kf || !kf.keyframes.length) return;
      var ts = kf.keyframes.map(function (k) { return k.tempo; }), cur = kfT, pick = null, i;
      if (dir > 0) { for (i = 0; i < ts.length; i++) if (ts[i] > cur + 1e-6) { pick = ts[i]; break; } if (pick === null) pick = ts[0]; }
      else { for (i = ts.length - 1; i >= 0; i--) if (ts[i] < cur - 1e-6) { pick = ts[i]; break; } if (pick === null) pick = ts[ts.length - 1]; }
      kfGo(pick);
    }
    $("kf-prev").addEventListener("click", function () { step(-1); });
    $("kf-next").addEventListener("click", function () { step(1); });
    $("kf-name").addEventListener("change", function () { kfOrNew(); var n = KF.newClip(); n = JSON.parse(JSON.stringify(kf)); n.nome = $("kf-name").value.trim().slice(0, 40) || "Animação"; kfApply(n); });
    $("kf-dur").addEventListener("change", function () { kfOrNew(); if (kfT > kf.duracao) kfT = 0; var n = KF.setDuration(kf, $("kf-dur").value); if (kfT > n.duracao) kfT = n.duracao; kfApply(n); });
    $("kf-fps").addEventListener("change", function () { kfOrNew(); var n = JSON.parse(JSON.stringify(kf)); n.fps = Math.round(Math.min(KF.LIMITS.maxFps, Math.max(KF.LIMITS.minFps, parseFloat($("kf-fps").value) || 30))); kfApply(n); });
    $("kf-loop").addEventListener("change", function () { kfOrNew(); var n = JSON.parse(JSON.stringify(kf)); n.loop = $("kf-loop").checked; kfApply(n); });
    es.addEventListener("change", function () { kfOrNew(); var n = JSON.parse(JSON.stringify(kf)); n.ease = es.value; kfApply(n); });
    $("kf-move").addEventListener("click", function () {
      if (!kf) return;
      var at = KF.findKey(kf, kfT);
      if (at < 0) { toast("Vá até um keyframe para movê-lo."); return; }
      var r = KF.moveKey(kf, at, parseFloat($("kf-keytime").value));
      if (r.error) { toast(r.error); return; }
      kfT = KF.snapTime(r.clip, parseFloat($("kf-keytime").value));
      kfApply(r.clip, "Keyframe movido.");
    });
    $("kf-close").addEventListener("click", function () {
      if (!kf) { toast("Grave pelo menos dois keyframes."); return; }
      var r = KF.closeLoop(kf);
      if (r.error) { toast(r.error); return; }
      kfApply(r.clip, "Ciclo fechado: o fim repete o começo.");
    });
    $("kf-conv").addEventListener("click", function () {
      if (ch.anim === "nenhuma") { toast("Escolha uma animação (Andar, Correr…) para converter em keyframes."); return; }
      var c = KF.fromProcedural(C.animate, ch.anim, C.ANIMS[ch.anim].period, ch.animSpeed, 12, C.ANIMS[ch.anim].label);
      if (!c) { toast("Não consegui converter essa animação."); return; }
      kfEnter(); kfT = 0; kfEdited = {}; kfApply(c, "Convertido em " + c.keyframes.length + " keyframes editáveis.");
    });
    $("kf-clear").addEventListener("click", function () { kfPlay = false; kfT = 0; kfEdited = {}; kfApply(KF.newClip(ch.name), "Clipe limpo."); });
    $("kf-off").addEventListener("click", function () { kfStop(); toast("De volta à pose do personagem."); });
    $("kf-save-json").addEventListener("click", function () {
      if (!kf || !kf.keyframes.length) { toast("Não há keyframes para salvar."); return; }
      saveFile(fileBase() + "-animacao.json", JSON.stringify(kf, null, 2), "application/json", "Clipe salvo em JSON.");
    });
    $("kf-json-load").addEventListener("click", function () {
      var r = KF.sanitize($("kf-json-box").value);
      if (!r.ok) { toast(r.error); return; }
      kfEnter(); kfT = 0; kfEdited = {};
      kfApply(r.clip, r.notices.length ? r.notices.join(" ") : "Clipe carregado.");
    });
    $("kf-lib-save").addEventListener("click", function () {
      if (!kf || !kf.keyframes.length) { toast("Grave algum keyframe antes."); return; }
      var l = kfLib();
      l = l.filter(function (x) { return x.nome !== kf.nome; });
      l.unshift(JSON.parse(JSON.stringify(kf)));
      store("forja.clips", JSON.stringify(l.slice(0, 12)));
      kfRefreshLib(); toast("Guardado na biblioteca.");
    });
    $("kf-glb").addEventListener("click", function () { exportGLB(true); });
    $("kf-video").addEventListener("click", kfRecordVideo);
    var saved = store("forja.kf");
    if (saved) { var r = KF.sanitize(saved); if (r.ok) kf = r.clip; }
  }

  /* ---------- início ---------- */""")

rep("""    buildUI();
    var saved = store("forja.atual");""", """    buildUI();
    kfBind();
    var saved = store("forja.atual");""")
rep("""    syncStyleUI();
    renderSlots();
    var tab = store("forja.aba");""", """    syncStyleUI();
    renderSlots();
    kfRefresh();
    var tab = store("forja.aba");""")

open(OUT, "w", encoding="utf-8").write(s)
print("ok", len(s))
