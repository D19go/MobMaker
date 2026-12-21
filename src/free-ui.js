  /* ---------- Criador Livre: segundo editor, com documento, raiz 3D, seleção e histórico próprios ----------
     Não usa ch, joints, rebuild() nem as regras de encaixe do modo Personagem. Compartilha só cena, câmera, renderer, luzes e exportador. */
  var FR = window.ForjaFree;
  var FREE_KEY = "forja.free.current", FREE_PROJ = "forja.free.projects";
  var FREE_TABS = [["pecas", "Peças"], ["catalogo", "Catálogo"], ["escultura", "Escultura"], ["hier", "Hierarquia"], ["props", "Propriedades"], ["visual", "Visual"], ["proj", "Projeto"]];
  var freeOn = false, freeReady = false, freeDoc = null, freeHist = null, freeRoot = null, freeObjs = {}, freeSel = null,
    freeTC = null, freeBox = null, freeGrid = null, freeTool = "translate", freeSpace = "world", freeSnap = false, freeGridOn = true,
    freeGizmoBusy = false, freeAssets = {}, freeCamSaved = null, charCamSaved = null, freeTabId = "pecas", freeRefs = { tabs: {} };

  function freeSaveKey(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
  function freePersist() { if (!freeSaveKey(FREE_KEY, FR.serialize(freeDoc))) toast("Não consegui guardar neste navegador."); }
  function freeSetColor(mat, hex) {
    var c = new T.Color(hex).convertSRGBToLinear();
    if (mat.color && mat.color.copy) mat.color.copy(c); else mat.color = c;
  }
  function freeCatLabel(id) { var c = FR.CATEGORIES.filter(function (x) { return x[0] === id; })[0]; return c ? c[1] : id; }

  /* ----- geometria e materiais por instância ----- */
  function freePrimGeo(src) {
    var p = FR.cleanParams(src.prim, src.params);
    switch (src.prim) {
      case "caixa": return new T.BoxGeometry(p.w, p.h, p.d);
      case "esfera": return SG(p.r, p.seg, Math.max(4, Math.round(p.seg * 0.75)));
      case "cilindro": return CG(p.rt, p.rb, p.h, p.seg);
      case "cone": return CG(0, p.r, p.h, p.seg);
      case "prisma": return new T.CylinderGeometry(p.r, p.r, p.h, p.seg);
      case "toro": return TG(p.r, p.tube, 8, p.seg);
      case "plano": return new T.PlaneGeometry(p.w, p.h);
      default: {
        var d = FR.tentacle(p, ps2()), g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(d.positions, 3));
        g.setIndex(d.indices);
        g.computeVertexNormals();
        return g;
      }
    }
  }
  function freeClearVisual(obj) {
    obj.visual.forEach(function (v) { if (v.parent) v.parent.remove(v); });
    obj.owned.forEach(function (d) { try { d.dispose(); } catch (e) { /* já liberado */ } });
    obj.visual = []; obj.owned = []; obj.missing = false;
  }
  /* Recursos de assets da biblioteca são compartilhados e nunca liberados aqui; só o que a instância criou (obj.owned) é descartado. */
  function freeBuildVisual(inst, obj) {
    freeClearVisual(obj);
    var src = inst.source, g = obj.group, mesh;
    if (src.type === "primitive") {
      var geo = freePrimGeo(src), mat = std(inst.color || "#9aa4ae", 0.7, 0);
      if (inst.double) mat.side = T.DoubleSide;
      mesh = new T.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = !ps2(); mesh.name = inst.name + "_malha";
      g.add(mesh); obj.visual.push(mesh); obj.owned.push(geo, mat);
    } else if (src.type === "sculpt") {
      freeSculptBuildVisual(inst, obj);
    } else if (src.type === "catalog") {
      freeCatBuildVisual(inst, obj);
    } else if (src.type === "file") {
      var asset = freeAssets[src.assetId];
      if (asset) {
        var copy = asset.template.clone(true), own = !!inst.color || inst.double || ps2();
        copy.traverse(function (o) {
          if (!o.isMesh) return;
          o.castShadow = true; o.receiveShadow = !ps2();
          if (!own || !o.material) return;
          var fix = function (m) {
            var n = ps2() ? new T.MeshLambertMaterial({ color: m.color && m.color.clone ? m.color.clone() : new T.Color(0xffffff), map: m.map || null, side: m.side, transparent: m.transparent, opacity: m.opacity }) : m.clone();
            if (inst.color) freeSetColor(n, inst.color);
            if (inst.double) n.side = T.DoubleSide;
            obj.owned.push(n);
            return n;
          };
          o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
        });
        copy.name = inst.name + "_modelo";
        g.add(copy); obj.visual.push(copy);
      } else {
        var pg = new T.BoxGeometry(0.3, 0.3, 0.3), pm = new T.MeshBasicMaterial({ color: 0xff8a3d, wireframe: true });
        mesh = new T.Mesh(pg, pm);
        mesh.userData.placeholder = true; mesh.name = inst.name + "_faltando";
        g.add(mesh); obj.visual.push(mesh); obj.owned.push(pg, pm); obj.missing = true;
      }
    }
  }
  function freeApplyTransform(inst, g) {
    var t = inst.transform;
    g.position.set(t.position[0], t.position[1], t.position[2]);
    g.rotation.set(t.rotation[0] * DEG, t.rotation[1] * DEG, t.rotation[2] * DEG);
    g.scale.set(t.scale[0], t.scale[1], t.scale[2]);
  }
  function freeCreate(inst) {
    var g = new T.Group();
    g.name = inst.name;
    g.userData.instanceId = inst.id;
    var obj = { group: g, visual: [], owned: [], missing: false };
    freeObjs[inst.id] = obj;
    freeBuildVisual(inst, obj);
    freeApplyTransform(inst, g);
    g.visible = inst.visible;
  }
  function freeDestroy(id) {
    var obj = freeObjs[id];
    if (!obj) return;
    freeClearVisual(obj);
    if (obj.group.parent) obj.group.parent.remove(obj.group);
    delete freeObjs[id];
  }
  // junta do personagem à qual a peça está presa (null se solta ou se o personagem não está montado)
  function freeJointTarget(inst) {
    if (!inst || !inst.joint || !charRoot || !joints || !joints[inst.joint]) return null;
    return joints[inst.joint];
  }
  // o personagem aparece no Criador Livre enquanto houver peça presa a uma junta dele
  function freeSyncCharVisible() {
    if (!charRoot) return;
    var any = !!(freeDoc && freeDoc.instances.some(function (i) { return !!i.joint; }));
    charRoot.visible = (!freeOn || any) && !(glb && glb.on);
  }
  function freeLink(inst) {
    var obj = freeObjs[inst.id];
    if (!obj) return;
    var po = freeJointTarget(inst) || (inst.parentId && freeObjs[inst.parentId] ? freeObjs[inst.parentId].group : freeRoot);
    if (obj.group.parent !== po) po.add(obj.group);
    freeSyncCharVisible();
  }
  // Antes de reconstruir o personagem: tira as peças da árvore dele, senão a limpeza do personagem descarta a geometria delas.
  function freeJointsBefore() {
    if (!freeRoot || !charRoot) return;
    Object.keys(freeObjs).forEach(function (id) {
      var g = freeObjs[id].group;
      for (var p = g.parent; p; p = p.parent) if (p === charRoot) { freeRoot.add(g); return; }
    });
  }
  // Depois de reconstruir: prende de novo cada peça à junta nova (ou à peça-pai, como antes).
  function freeJointsAfter() {
    if (!freeDoc) return;
    freeDoc.instances.forEach(function (i) { if (freeObjs[i.id]) freeLink(i); });
    freeSyncCharVisible();
  }
  window.ForjaJointsBefore = freeJointsBefore;
  window.ForjaJointsAfter = freeJointsAfter;
  function freeUpdateObj(before, after) {
    var obj = freeObjs[after.id];
    if (!obj) return;
    if (before.name !== after.name) {
      obj.group.name = after.name;
      obj.visual.forEach(function (v) { v.name = after.name + (after.source.type === "primitive" ? "_malha" : obj.missing ? "_faltando" : "_modelo"); });
    }
    if (JSON.stringify(before.transform) !== JSON.stringify(after.transform)) freeApplyTransform(after, obj.group);
    if (before.visible !== after.visible) obj.group.visible = after.visible;
    if (before.color !== after.color || before.double !== after.double || JSON.stringify(before.source) !== JSON.stringify(after.source)) freeBuildVisual(after, obj);
  }
  /* Só as peças que mudaram são tocadas: criar, apagar, atualizar e religar na hierarquia. */
  function freeApply(changes) {
    changes.forEach(function (c) { if (c.after === null) freeDestroy(c.id); });
    changes.forEach(function (c) { if (c.before === null && c.after) freeCreate(c.after); });
    changes.forEach(function (c) { if (c.before && c.after) freeUpdateObj(c.before, c.after); });
    changes.forEach(function (c) { if (c.after) freeLink(c.after); });
  }
  function freeApplyAll() {
    Object.keys(freeObjs).forEach(function (id) { freeDestroy(id); });
    freeDoc.instances.forEach(freeCreate);
    freeDoc.instances.forEach(freeLink);
  }
  function freeRestyle() {
    if (!freeReady) return;
    var oldCat = freeCatCache;
    freeCatCache = {};
    freeDoc.instances.forEach(function (inst) { if (freeObjs[inst.id]) freeBuildVisual(inst, freeObjs[inst.id]); });
    freeCatDispose(oldCat);
    freeSculptSync();
    freeRefreshBox();
  }

  /* ----- seleção e gizmo ----- */
  function freeInstanceOf(o) {
    for (; o; o = o.parent) if (o.userData && o.userData.instanceId) return o.userData.instanceId;
    return null;
  }
  /* meshes que o clique pode atingir: ignora ocultos, bloqueados, grade, helpers e gizmo (nada disso está sob freeRoot) */
  function freePickables() {
    var out = [];
    (function walk(o, locked) {
      if (!o.visible) return;
      var id = o.userData && o.userData.instanceId;
      if (id) { var inst = FR.find(freeDoc, id); locked = !!(inst && inst.locked); }
      if (o.isMesh && !locked) out.push(o);
      o.children.forEach(function (c) { walk(c, locked); });
    })(freeRoot, false);
    return out;
  }
  function freePick(canvas, e) {
    var r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    var hh = freeSculptHandleMeshes().length ? ray.intersectObjects(freeSculptHandleMeshes(), false)[0] : null;
    if (hh && hh.object.userData.sculptHandle) { freeSculptSelect(hh.object.userData.sculptHandle); freeTab("escultura"); return; }
    var hit = ray.intersectObjects(freePickables(), false)[0];
    var picked = hit ? freeInstanceOf(hit.object) : null;
    if (picked !== freeSel) freeSculptSel = null;
    freeSelect(picked, true);
  }
  function freeBindCanvas(canvas) {
    var downXY = null;
    canvas.addEventListener("pointerdown", function (e) { downXY = [e.clientX, e.clientY]; });
    canvas.addEventListener("pointerup", function (e) {
      var moved = !downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 5;
      downXY = null;
      if (!freeOn || moved || freeGizmoBusy || (e.button !== undefined && e.button !== 0)) return;
      freePick(canvas, e);
    });
  }
  function freeSnapApply() {
    if (!freeTC) return;
    freeTC.setTranslationSnap(freeSnap ? 0.05 : null);
    freeTC.setRotationSnap(freeSnap ? 15 * DEG : null);
    freeTC.setScaleSnap(freeSnap ? 0.05 : null);
  }
  /* O canvas é refeito ao trocar de estilo, então o gizmo (preso ao canvas) também é refeito */
  function freeMakeTC() {
    if (!freeReady) return;
    if (freeTC) {
      try { freeTC.detach(); scene.remove(freeTC); if (freeTC.dispose) freeTC.dispose(); } catch (e) { /* já solto */ }
      freeTC = null;
    }
    if (!T.TransformControls || !renderer) return;
    freeTC = new T.TransformControls(camera, renderer.domElement);
    freeTC.setMode(freeTool === "select" ? "translate" : freeTool);
    freeTC.setSpace(freeSpace);
    freeTC.setSize(0.9);
    freeSnapApply();
    freeTC.addEventListener("dragging-changed", function (ev) {
      if (controls) controls.enabled = !ev.value;
      if (ev.value) { freeGizmoBusy = true; freeSculptDragBegin(); }
      else { freeDragEnd(); setTimeout(function () { freeGizmoBusy = false; }, 0); }
    });
    freeTC.addEventListener("objectChange", function () { if (freeSculptSel) freeSculptDragLive(); });
    scene.add(freeTC);
    freeAttach();
  }
  function freeOnRenderer(canvas) { freeBindCanvas(canvas); freeMakeTC(); }
  function freeAttach() {
    if (!freeTC) return;
    var obj = freeSel ? freeObjs[freeSel] : null, inst = freeSel ? FR.find(freeDoc, freeSel) : null;
    var hnd = freeSculptSel && inst && inst.source.type === "sculpt" ? freeSculptHandleOf(freeSculptSel) : null;
    if (freeOn && obj && inst && !inst.locked && inst.visible && freeTool !== "select") { freeTC.attach(hnd || obj.group); freeTC.enabled = true; }
    else { freeTC.detach(); freeTC.enabled = false; }
  }
  function freeRefreshBox() {
    var obj = freeSel ? freeObjs[freeSel] : null, inst = freeSel ? FR.find(freeDoc, freeSel) : null;
    if (freeBox) {
      if (freeOn && obj && inst && inst.visible) { freeBox.setFromObject(obj.group); freeBox.visible = true; } else freeBox.visible = false;
    }
  }
  function freeSelect(id, fromView) {
    if (id && (!freeDoc || !FR.find(freeDoc, id))) id = null;
    if (id !== freeSel) freeSculptSel = null;
    freeSel = id;
    freeSculptSync();
    freeAttach();
    freeRefresh();
    if (fromView && id) freeTab(freeSculptInst() ? "escultura" : "props");
  }
  /* um comando por arrasto: a prévia roda em tempo real e o histórico recebe uma única entrada ao soltar */
  function freeDragEnd() {
    var obj = freeSel ? freeObjs[freeSel] : null;
    if (!obj) return;
    var sInst = freeSculptInst(), sHandle = sInst && freeSculptSel ? freeSculptHandleOf(freeSculptSel) : null;
    if (freeSculptDrag) { freeSculptDragEnd(); return; }
    if (sHandle && freeTC && freeTC.object === sHandle && !freeIsChainSel(freeSculptSel)) { freeSculptCommit(sInst, freeSculptFromHandle(sInst, sHandle)); return; }
    if (sHandle && freeTC && freeTC.object === sHandle) return;
    var g = obj.group;
    freeCommit(FR.update(freeDoc, freeSel, { transform: {
      position: [g.position.x, g.position.y, g.position.z],
      rotation: [g.rotation.x / DEG, g.rotation.y / DEG, g.rotation.z / DEG],
      scale: [g.scale.x, g.scale.y, g.scale.z] } }));
  }

  /* ----- comandos sobre o documento ----- */
  function freeCommit(r, selectId) {
    if (!r || r.error) { toast(r && r.error ? r.error : "Não foi possível."); freeRenderProps(); return false; }
    if (!r.changes.length) { freeRenderProps(); return false; }
    if (freeSel && r.changes.some(function (c) { return c.id === freeSel && c.after === null; })) { freeSel = null; freeAttach(); }
    freeDoc = r.doc;
    FR.record(freeHist, r.changes);
    freeApply(r.changes);
    if (selectId) { freeSel = selectId; freeAttach(); }
    freeRefresh();
    freePersist();
    return true;
  }
  function freeStep(dir) {
    var r = dir === "undo" ? FR.undo(freeHist, freeDoc) : FR.redo(freeHist, freeDoc);
    if (!r) return;
    if (freeSel && r.changes.some(function (c) { return c.id === freeSel && c.after === null; })) { freeSel = null; freeAttach(); }
    freeDoc = r.doc;
    freeApply(r.changes);
    if (freeSel && !freeObjs[freeSel]) freeSel = null;
    freeAttach();
    freeRefresh();
    freePersist();
  }
  function freeSpawn() {
    var t = controls ? controls.target : { x: 0, y: 0.9, z: 0 }, n = freeDoc.counter % 5, q = function (v) { return Math.round(v * 100) / 100; };
    return [q(t.x + (n - 2) * 0.15), Math.max(0.3, q(t.y)), q(t.z)];
  }
  function freeAddPreset(id) { var r = FR.addPreset(freeDoc, id, freeSpawn()); if (freeCommit(r, r.id)) freeAutoSculpt([r.id]); }
  function freeAddPrim(p) { var r = FR.addPrimitive(freeDoc, p, freeSpawn()); if (freeCommit(r, r.id)) freeAutoSculpt([r.id]); }
  function freeAddFile(assetId) {
    var a = freeAssets[assetId];
    if (!a) return;
    var r = FR.add(freeDoc, { name: a.name, category: a.category, source: { type: "file", assetId: assetId }, transform: { position: freeSpawn() } });
    if (freeCommit(r, r.id)) freeAutoSculpt([r.id]);
  }
  function freeDuplicate() { if (freeSel) { var r = FR.duplicate(freeDoc, freeSel); freeCommit(r, r.id); } }
  function freeMirror() { if (freeSel) { var r = FR.mirror(freeDoc, freeSel); freeCommit(r, r.id); } }
  function freeGroup() { if (freeSel) { var r = FR.groupSelected(freeDoc, freeSel); freeCommit(r, r.id); } }
  function freeNewGroup() { var r = FR.addGroup(freeDoc, freeSpawn()); freeCommit(r, r.id); }
  function freeDelete() {
    if (!freeSel) return;
    if (freeCommit(FR.remove(freeDoc, freeSel))) toast("Peça excluída. Desfazer traz de volta.");
  }
  function freeToggle(id, key) {
    var inst = FR.find(freeDoc, id), p = {};
    if (!inst) return;
    p[key] = !inst[key];
    freeCommit(FR.update(freeDoc, id, p));
  }
  /* trocar de pai mantém a pose no mundo: a matriz de mundo é preservada por Object3D.attach e depois gravada como transform local */
  function freeReparent(id, parentId) {
    var obj = freeObjs[id];
    var r = FR.reparent(freeDoc, id, parentId || null);
    if (r.error) { toast(r.error); freeRenderProps(); return; }
    if (!r.changes.length || !obj) { freeRenderProps(); return; }
    var np = parentId && freeObjs[parentId] ? freeObjs[parentId].group : freeRoot, g = obj.group;
    freeRoot.updateMatrixWorld(true);
    np.attach(g);
    var u = FR.update(r.doc, id, { transform: {
      position: [g.position.x, g.position.y, g.position.z],
      rotation: [g.rotation.x / DEG, g.rotation.y / DEG, g.rotation.z / DEG],
      scale: [g.scale.x, g.scale.y, g.scale.z] } });
    freeCommit(FR.combine([r, u]));
  }
  function freeFrame() {
    if (!freeRoot || !controls) return;
    var target = freeSel && freeObjs[freeSel] ? freeObjs[freeSel].group : freeRoot;
    freeRoot.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(target);
    if (box.isEmpty && box.isEmpty()) { toast("Nada para enquadrar."); return; }
    var c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3());
    var d = Math.max(s.x, s.y, s.z, 0.2) * 2.4 + 0.8;
    var dx = camera.position.x - controls.target.x, dy = camera.position.y - controls.target.y, dz = camera.position.z - controls.target.z;
    var len = Math.hypot(dx, dy, dz) || 1;
    camera.position.set(c.x + dx / len * d, c.y + dy / len * d, c.z + dz / len * d);
    controls.target.set(c.x, c.y, c.z);
    controls.update();
  }

  /* ----- GLB próprio ("Minhas peças") ----- */
  function freeHash(buf) {
    var u = new Uint8Array(buf), h = 2166136261 >>> 0, i;
    for (i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619) >>> 0; }
    return "glb-" + h.toString(16) + "-" + u.length;
  }
  function freeReadGLB(buf, fileName) {
    if (!T.GLTFLoader) { toast("O leitor de GLB não carregou. Verifique a conexão e recarregue."); return; }
    var head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (head.length < 4 || String.fromCharCode(head[0], head[1], head[2], head[3]) !== "glTF") { toast(fileName + ": não é um .glb binário."); return; }
    var id = freeHash(buf);
    if (freeAssets[id]) { toast("Essa peça já está em Minhas peças."); return; }
    try {
      new T.GLTFLoader().parse(buf, "", function (g) {
        try { freeRegisterAsset(id, g, fileName); } catch (e) { toast("Não consegui preparar " + fileName + ": " + (e && e.message ? e.message : "erro")); }
      }, function (e) { toast("Não consegui ler " + fileName + (e && e.message ? ": " + e.message : ".")); });
    } catch (e) { toast("Não consegui ler " + fileName + "."); }
  }
  function freeRegisterAsset(id, g, fileName) {
    var scn = g.scene || (g.scenes && g.scenes[0]);
    if (!scn) throw new Error("arquivo sem cena");
    /* malha com esqueleto vira malha estática na pose de repouso: clonar SkinnedMesh deixaria a cópia presa aos ossos do original */
    var skinned = [];
    scn.traverse(function (o) { if (o.isSkinnedMesh) skinned.push(o); });
    skinned.forEach(function (o) {
      var m = new T.Mesh(o.geometry, o.material);
      m.name = o.name; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      if (o.parent) { o.parent.add(m); o.parent.remove(o); }
    });
    scn.updateMatrixWorld(true);
    var box = new T.Box3().setFromObject(scn);
    if (box.isEmpty && box.isEmpty()) throw new Error("arquivo sem geometria");
    var size = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3());
    var big = Math.max(size.x, size.y, size.z), k = big > 1e-6 && isFinite(big) ? 0.8 / big : 1;
    scn.scale.set(scn.scale.x * k, scn.scale.y * k, scn.scale.z * k);
    scn.position.set(scn.position.x * k - ctr.x * k, scn.position.y * k - ctr.y * k, scn.position.z * k - ctr.z * k);
    var tpl = new T.Group();
    tpl.add(scn);
    var name = String(fileName || "Peça").replace(/\.glb$/i, "").slice(0, 40) || "Peça";
    tpl.name = name;
    freeAssets[id] = { id: id, name: name, template: tpl, category: "generic" };
    if (freeReady) {
      freeDoc.instances.forEach(function (inst) {
        if (inst.source.type === "file" && inst.source.assetId === id && freeObjs[inst.id]) freeBuildVisual(inst, freeObjs[inst.id]);
      });
      freeRefreshBox();
    }
    freeRenderAssets();
    toast("“" + name + "” entrou em Minhas peças (maior lado ajustado para 0,8 m).");
  }

  /* ----- projetos salvos, exportação ----- */
  function freeProjects() {
    try { var v = JSON.parse(store(FREE_PROJ) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function freeSaveProject() {
    var list = freeProjects().filter(function (p) { return p && p.name !== freeDoc.name; });
    list.unshift({ at: Date.now(), name: freeDoc.name, doc: JSON.parse(FR.serialize(freeDoc)) });
    if (freeSaveKey(FREE_PROJ, JSON.stringify(list.slice(0, 12)))) { toast("Criatura salva neste navegador."); freeRenderProjects(); }
    else toast("O armazenamento do navegador está cheio ou bloqueado. Use “Arquivo JSON”.");
  }
  function freeLoadDoc(doc, msg) {
    freeSel = null; freeSculptSel = null; freeAttach();
    freeDoc = doc;
    freeHist = FR.newHistory();
    freeApplyAll();
    freeRefresh();
    freePersist();
    toast(msg);
  }
  function freeLoadText(text) {
    var r = FR.sanitize(text);
    if (!r.ok) { toast(r.error); return; }
    var missing = r.doc.instances.filter(function (i) { return i.source.type === "file" && !freeAssets[i.source.assetId]; }).length;
    freeLoadDoc(r.doc, r.notices.concat(missing ? [missing + " peça(s) de arquivo GLB aparecem como caixas laranja: envie o mesmo .glb em Minhas peças."] : ["Criatura carregada."]).join(" "));
  }
  function freeFileBase() {
    return (freeDoc.name || "criatura").replace(/[^A-Za-z0-9À-ÿ _-]/g, "").trim().replace(/\s+/g, "-") || "criatura";
  }
  function freeHideHelpers() {
    var s = { box: freeBox ? freeBox.visible : false, tc: freeTC ? freeTC.visible : false, grid: freeGrid ? freeGrid.visible : false, hnd: freeHandles ? freeHandles.visible : false };
    if (freeHandles) freeHandles.visible = false;
    if (freeBox) freeBox.visible = false;
    if (freeTC) freeTC.visible = false;
    if (freeGrid) freeGrid.visible = false;
    return function () { if (freeHandles) freeHandles.visible = s.hnd; if (freeBox) freeBox.visible = s.box; if (freeTC) freeTC.visible = s.tc; if (freeGrid) freeGrid.visible = s.grid; };
  }
  function exportFreeGLB() {
    if (!T.GLTFExporter) { toast("Exportador 3D não carregou."); return; }
    if (!freeDoc.instances.length) { toast("Adicione peças antes de exportar."); return; }
    var hidden = [];
    freeRoot.traverse(function (o) { if (o.userData && o.userData.placeholder && o.visible) { hidden.push(o); o.visible = false; } });
    var restore = function () { hidden.forEach(function (o) { o.visible = true; }); };
    var viaCap = !!downloads;
    freeRoot.name = freeDoc.name;
    try {
      new T.GLTFExporter().parse(freeRoot, function (result) {
        restore();
        if (viaCap) saveFile(freeFileBase() + ".gltf.json", JSON.stringify(result), "application/json", "Salvo. Renomeie para .gltf para abrir no Blender.");
        else saveFile(freeFileBase() + ".glb", result, "model/gltf-binary", "Modelo gerado.");
      }, { binary: !viaCap });
    } catch (e) { restore(); toast("Não consegui exportar o modelo."); }
  }

  // FBX: o writer é puro (src/fbx.js); aqui só se converte a cena do Criador Livre para nós simples.
  var D2R = 180 / Math.PI;
  function freeFbxNodes() {
    var nodes = [];
    function visit(o, parentIdx) {
      if (!o.visible || (o.userData && o.userData.placeholder)) return;
      var idx = nodes.length, n = {
        name: o.name || "No", parent: parentIdx,
        t: [o.position.x, o.position.y, o.position.z],
        r: [o.rotation.x * D2R, o.rotation.y * D2R, o.rotation.z * D2R],
        s: [o.scale.x, o.scale.y, o.scale.z], mesh: null, color: null
      };
      nodes.push(n);
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        var g = o.geometry, pos = g.attributes.position.array, ia = g.index ? g.index.array : null, tris = [], total = ia ? ia.length : pos.length / 3, k;
        for (k = 0; k < total; k++) tris.push(ia ? ia[k] : k);
        n.mesh = { v: Array.prototype.slice.call(pos), i: tris };
        var mat = Array.isArray(o.material) ? o.material[0] : o.material;
        if (mat && mat.color) n.color = [mat.color.r, mat.color.g, mat.color.b];
      }
      (o.children || []).forEach(function (c) { visit(c, idx); });
    }
    freeRoot.children.forEach(function (c) { visit(c, -1); });
    return nodes;
  }
  function exportFreeFBX() {
    if (!window.ForjaFbx) { toast("Exportador FBX não carregou."); return; }
    if (!freeDoc.instances.length) { toast("Adicione peças antes de exportar."); return; }
    var nodes = freeFbxNodes();
    if (!nodes.some(function (n) { return !!n.mesh; })) { toast("Nada para exportar: as peças não têm malha visível."); return; }
    try {
      saveFile(freeFileBase() + ".fbx", window.ForjaFbx.write(nodes, {}), "application/octet-stream", "Modelo FBX gerado.");
    } catch (e) { toast("Não consegui exportar o FBX."); }
  }

  /* ----- interface ----- */
  function freeStats() {
    var tris = 0, n = freeDoc.instances.length;
    Object.keys(freeObjs).forEach(function (id) {
      freeObjs[id].visual.forEach(function (v) {
        v.traverse(function (o) {
          var g = o.isMesh && !(o.userData && o.userData.placeholder) ? o.geometry : null;
          if (!g) return;
          tris += g.index ? g.index.count / 3 : g.attributes && g.attributes.position ? g.attributes.position.count / 3 : 0;
        });
      });
    });
    tris = Math.round(tris);
    var warn = n > 200 || tris > 150000 ? " Muitas peças ou triângulos: o editor pode ficar lento em celulares." : "";
    return { n: n, tris: tris, text: n + " peça(s) · cerca de " + tris + " triângulos." + warn };
  }
  function freeSummary() {
    if (!freeOn) return;
    $("summary").textContent = "Criador Livre · " + freeDoc.instances.length + " peça(s)";
  }
  function freeSyncButtons() {
    if (!freeOn) return;
    $("undo").disabled = freeHist.undo.length === 0;
    $("redo").disabled = freeHist.redo.length === 0;
  }
  function freeRefresh() {
    if (!freeReady) return;
    freeRoot.name = freeDoc.name;
    freeRefreshBox();
    freeSculptSync();
    freeAttach();
    freeRenderTree();
    freeRenderProps();
    freeRenderSculpt();
    freeSyncButtons();
    freeSummary();
    $("f-stats").textContent = freeStats().text;
    $("f-proj-name").value = freeDoc.name;
  }
  function freeTab(id) {
    freeTabId = id;
    FREE_TABS.forEach(function (t) {
      var on = t[0] === id;
      freeRefs.tabs[t[0]].setAttribute("aria-selected", String(on));
      freeRefs.tabs[t[0]].tabIndex = on ? 0 : -1;
      $("ftab-" + t[0]).hidden = !on;
    });
  }
  function freeEl(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function freeRenderTree() {
    var box = $("f-tree"), list = FR.tree(freeDoc);
    box.textContent = "";
    $("f-tree-empty").hidden = list.length > 0;
    list.forEach(function (n) {
      var inst = n.inst, li = document.createElement("li");
      var b = freeEl("button", "slot");
      b.type = "button";
      b.setAttribute("aria-pressed", String(inst.id === freeSel));
      b.style.marginLeft = n.depth * 14 + "px";
      b.appendChild(freeEl("strong", "", inst.name));
      b.appendChild(freeEl("span", "", freeCatLabel(inst.category) + (inst.source.type === "group" ? " · grupo" : inst.source.type === "file" ? " · GLB" : "") + (inst.visible ? "" : " · oculta") + (inst.locked ? " · bloqueada" : "")));
      b.addEventListener("click", function () { freeSelect(inst.id); });
      var eye = freeEl("button", "icon-btn", inst.visible ? "◉" : "○");
      eye.type = "button"; eye.setAttribute("aria-label", (inst.visible ? "Ocultar " : "Mostrar ") + inst.name);
      eye.addEventListener("click", function () { freeToggle(inst.id, "visible"); });
      var lk = freeEl("button", "icon-btn", inst.locked ? "▣" : "▢");
      lk.type = "button"; lk.setAttribute("aria-label", (inst.locked ? "Desbloquear " : "Bloquear ") + inst.name);
      lk.addEventListener("click", function () { freeToggle(inst.id, "locked"); });
      li.appendChild(b); li.appendChild(eye); li.appendChild(lk);
      box.appendChild(li);
    });
  }
  function freeNumRow(boxId, prefix, step) {
    var box = $(boxId);
    [["x", "X"], ["y", "Y"], ["z", "Z"]].forEach(function (a, i) {
      var lab = document.createElement("label"), inp = document.createElement("input");
      inp.type = "number"; inp.step = step; inp.id = "f-" + prefix + a[0];
      lab.textContent = a[1]; lab.appendChild(inp);
      inp.addEventListener("change", function () { freeSetField(prefix, i, inp.value); });
      box.appendChild(lab);
    });
  }
  function freeSetField(prefix, i, raw) {
    var inst = freeSel ? FR.find(freeDoc, freeSel) : null, v = parseFloat(raw);
    if (!inst || !isFinite(v)) { freeRenderProps(); return; }
    var t = JSON.parse(JSON.stringify(inst.transform)), key = prefix === "p" ? "position" : prefix === "r" ? "rotation" : "scale";
    t[key][i] = v;
    freeCommit(FR.update(freeDoc, freeSel, { transform: t }));
  }
  function freeParamRow(box, id, key, spec, val) {
    var row = freeEl("div", "row"), lab = freeEl("label", "", spec.label), out = freeEl("output", "", String(val)), inp = document.createElement("input");
    inp.type = "range"; inp.min = spec.min; inp.max = spec.max; inp.step = spec.step; inp.value = val; inp.id = "f-par-" + key;
    lab.htmlFor = inp.id;
    inp.addEventListener("input", function () { out.textContent = inp.value; });
    inp.addEventListener("change", function () { var p = {}; p[key] = inp.value; freeCommit(FR.update(freeDoc, id, { params: p })); });
    row.appendChild(lab); row.appendChild(out); row.appendChild(inp);
    box.appendChild(row);
  }
  function freeRenderProps() {
    if (!freeReady) return;
    var inst = freeSel ? FR.find(freeDoc, freeSel) : null;
    $("f-noselect").hidden = !!inst;
    $("f-props").hidden = !inst;
    if (!inst) return;
    var lock = inst.locked;
    $("f-name").value = inst.name;
    $("f-edit-mesh").hidden = inst.source.type === "group";
    $("f-edit-mesh").textContent = inst.source.type === "sculpt" ? "Editar malha (aba Escultura)" : "Converter em malha editável";
    $("f-cat-sel").value = inst.category;
    $("f-origin").textContent = inst.source.type === "primitive" ? "Forma: " + FR.PRIMS[inst.source.prim].label + " (editável)" :
      inst.source.type === "group" ? "Grupo vazio: serve para mover várias peças juntas." :
      inst.source.type === "sculpt" ? "Escultura orgânica: edite os volumes na aba Escultura." :
      inst.source.type === "catalog" ? "Peça do catálogo do criador de personagem (" + freeCatLabelOf(inst.source.slot, inst.source.id) + "). A cor, se definida, pinta a peça inteira." :
      freeAssets[inst.source.assetId] ? "Peça de arquivo GLB (referenciada, não embutida)." : "Falta o arquivo GLB desta peça: envie o mesmo arquivo em Minhas peças.";
    var pk = [["p", "position"], ["r", "rotation"], ["s", "scale"]];
    pk.forEach(function (k) {
      ["x", "y", "z"].forEach(function (a, i) { $("f-" + k[0] + a).value = String(inst.transform[k[1]][i]); $("f-" + k[0] + a).disabled = lock; });
    });
    $("f-su").value = String(Math.abs(inst.transform.scale[0]));
    $("f-su").disabled = lock;
    $("f-color").value = inst.color || (inst.source.type === "primitive" ? "#9aa4ae" : inst.source.type === "sculpt" ? "#7fa889" : "#ffffff");
    $("f-double").checked = !!inst.double;
    $("f-name").disabled = $("f-cat-sel").disabled = $("f-parent").disabled = $("f-color").disabled = $("f-double").disabled = lock;
    $("f-hide").textContent = inst.visible ? "Ocultar" : "Mostrar";
    $("f-lock").textContent = lock ? "Desbloquear" : "Bloquear";
    // pai: qualquer peça que não seja ela mesma nem descendente
    var ps = $("f-parent"), banned = {};
    banned[inst.id] = 1;
    FR.descendants(freeDoc, inst.id).forEach(function (d) { banned[d.id] = 1; });
    ps.textContent = "";
    var o0 = freeEl("option", "", "(nenhum, direto na criatura)"); o0.value = ""; ps.appendChild(o0);
    FR.tree(freeDoc).forEach(function (n) {
      if (banned[n.inst.id]) return;
      var o = freeEl("option", "", new Array(n.depth + 1).join("– ") + n.inst.name); o.value = n.inst.id; ps.appendChild(o);
    });
    ps.value = inst.parentId || "";
    ps.disabled = lock || !!inst.joint;
    // junta do personagem: peça presa não tem "Dentro de"
    var pj = $("f-joint"), KFJ = window.ForjaKeys;
    pj.textContent = "";
    var oj = freeEl("option", "", "(solta, sem junta)"); oj.value = ""; pj.appendChild(oj);
    if (KFJ) KFJ.JOINTS.forEach(function (j) { var o = freeEl("option", "", KFJ.LABELS[j] || j); o.value = j; pj.appendChild(o); });
    pj.value = inst.joint || "";
    pj.disabled = lock;
    // parâmetros da forma
    var pb = $("f-params");
    pb.textContent = "";
    $("f-params-box").hidden = inst.source.type !== "primitive";
    if (inst.source.type === "primitive") {
      var spec = FR.PRIMS[inst.source.prim].params;
      Object.keys(spec).forEach(function (k) { freeParamRow(pb, inst.id, k, spec[k], inst.source.params[k]); });
    }
  }
  function freeRenderAssets() {
    var box = $("f-assets"), ids = Object.keys(freeAssets);
    box.textContent = "";
    $("f-assets-empty").hidden = ids.length > 0;
    ids.forEach(function (id) {
      var a = freeAssets[id], li = document.createElement("li");
      var add = freeEl("button", "btn", "Adicionar: " + a.name);
      add.type = "button";
      add.addEventListener("click", function () { freeAddFile(id); });
      var del = freeEl("button", "icon-btn", "Tirar da lista");
      del.type = "button";
      del.addEventListener("click", function () {
        var inUse = freeDoc.instances.some(function (i) { return i.source.type === "file" && i.source.assetId === id; });
        if (inUse) { toast("Há peças da criatura usando este arquivo. Exclua-as antes."); return; }
        delete freeAssets[id]; freeRenderAssets();
      });
      li.appendChild(add); li.appendChild(del);
      box.appendChild(li);
    });
  }
  function freeRenderPresets() {
    var q = ($("f-search").value || "").trim().toLowerCase(), cat = $("f-filter").value, box = $("f-presets"), n = 0;
    box.textContent = "";
    FR.PRESETS.forEach(function (p) {
      if (cat && p.category !== cat) return;
      if (q && (p.label + " " + freeCatLabel(p.category)).toLowerCase().indexOf(q) === -1) return;
      n++;
      var b = freeEl("button", "chip", p.label);
      b.type = "button"; b.title = freeCatLabel(p.category);
      b.addEventListener("click", function () { freeAddPreset(p.id); });
      box.appendChild(b);
    });
    $("f-presets-empty").hidden = n > 0;
  }
  function freeRenderProjects() {
    var box = $("f-projects"), list = freeProjects();
    box.textContent = "";
    $("f-projects-empty").hidden = list.length > 0;
    list.forEach(function (p, i) {
      var li = document.createElement("li"), b = freeEl("button", "slot");
      b.type = "button";
      b.appendChild(freeEl("strong", "", p.name || "Criatura"));
      b.appendChild(freeEl("span", "", (p.doc && p.doc.instances ? p.doc.instances.length : 0) + " peça(s) · " + new Date(p.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })));
      b.addEventListener("click", function () { var r = FR.sanitize(p.doc); if (r.ok) freeLoadText(JSON.stringify(r.doc)); else toast(r.error); });
      var del = freeEl("button", "icon-btn", "Excluir");
      del.type = "button"; del.setAttribute("aria-label", "Excluir " + (p.name || "criatura"));
      del.addEventListener("click", function () { var l = freeProjects(); l.splice(i, 1); freeSaveKey(FREE_PROJ, JSON.stringify(l)); freeRenderProjects(); });
      li.appendChild(b); li.appendChild(del);
      box.appendChild(li);
    });
  }
  function freeSyncTools() {
    ["select", "translate", "rotate", "scale"].forEach(function (t) { $("ftool-" + t).setAttribute("aria-pressed", String(freeTool === t)); });
    $("ftool-space").textContent = freeSpace === "world" ? "Eixos: globais" : "Eixos: locais";
    $("ftool-snap").setAttribute("aria-pressed", String(freeSnap));
    $("ftool-grid").setAttribute("aria-pressed", String(freeGridOn));
  }
  function freeSetTool(t) {
    freeTool = t;
    if (freeTC && t !== "select") freeTC.setMode(t);
    freeAttach();
    freeSyncTools();
  }
  function freeKey(e) {
    if (!freeOn) return;
    var tg = e.target && e.target.tagName;
    if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
    var k = String(e.key || "").toLowerCase(), mod = e.ctrlKey || e.metaKey, stop = function () { if (e.preventDefault) e.preventDefault(); };
    if (mod) {
      if (k === "z") { stop(); freeStep(e.shiftKey ? "redo" : "undo"); }
      else if (k === "y") { stop(); freeStep("redo"); }
      else if (k === "d") { stop(); freeDuplicate(); }
      return;
    }
    if (k === "q") freeSetTool("select");
    else if (k === "w") freeSetTool("translate");
    else if (k === "e") freeSetTool("rotate");
    else if (k === "r") freeSetTool("scale");
    else if (k === "f") freeFrame();
    else if (k === "delete" || k === "backspace") {
      stop();
      var si = freeSculptInst();
      if (si && freeIsChainSel(freeSculptSel)) { var cs = freeSculptSel, ch = si.source.chains[cs.c]; freeSculptSel = null; freeSculptCommit(si, ch && ch.pts.length > 2 ? FR.sculpt.removeChainPoint(si.source, cs.c, cs.k) : FR.sculpt.removeChain(si.source, cs.c)); }
      else if (si && freeSculptSel && (si.source.blobs.length > 1 || si.source.chains.length)) { var nx = FR.sculpt.removeBlob(si.source, freeSculptSel.i); freeSculptSel = null; freeSculptCommit(si, nx); }
      else freeDelete();
    }
    else if (k === "l") { var sl = freeSculptInst(); if (sl && !sl.locked && freeIsChainSel(freeSculptSel)) { var pc = sl.source.chains[freeSculptSel.c]; freeSculptCommit(sl, FR.sculpt.setChainLock(sl.source, freeSculptSel.c, freeSculptSel.k, !(pc && pc.pts[freeSculptSel.k].lock))); } }
    else if (k === "escape") { if (freeSculptSel) freeSculptSelect(null); else freeSelect(null); }
  }

  /* ----- troca de modo ----- */
  function freeCamSnap() { return { p: [camera.position.x, camera.position.y, camera.position.z], t: [controls.target.x, controls.target.y, controls.target.z] }; }
  function freeCamRestore(s) { camera.position.set(s.p[0], s.p[1], s.p[2]); controls.target.set(s.t[0], s.t[1], s.t[2]); controls.update(); }
  function freeApplyControls() {
    if (!controls) return;
    if (freeOn) { controls.enablePan = true; controls.minDistance = 0.3; controls.maxDistance = 30; }
    else { controls.enablePan = false; controls.minDistance = 1.6; controls.maxDistance = 7; }
  }
  function freeApplyStage() {
    if (lights.ring) lights.ring.visible = !freeOn;
    if (lights.blob) lights.blob.visible = !freeOn;
    if (lights.floor) lights.floor.scale.set(freeOn ? 3 : 1, freeOn ? 3 : 1, 1);
    if (lights.key && lights.key.shadow && lights.key.shadow.camera) {
      var s = freeOn ? 4 : 2, c = lights.key.shadow.camera;
      c.left = c.bottom = -s; c.right = c.top = s;
      if (c.updateProjectionMatrix) c.updateProjectionMatrix();
    }
  }
  function freeSetMode(on) {
    on = !!on;
    if (on === freeOn || !scene) return;
    if (on) {
      try { freeInit(); } catch (e) { toast("Não consegui abrir o Criador Livre: " + (e && e.message ? e.message : "erro")); return; }
      charCamSaved = freeCamSnap();
    } else {
      freeCamSaved = freeCamSnap();
      freeSel = null; freeAttach();
    }
    freeOn = on;
    freeRefreshBox();
    store("forja.modo", on ? "free" : "char");
    freeRoot.visible = on;
    freeGrid.visible = on && freeGridOn;
    freeSyncCharVisible();
    if (glb && glb.root) glb.root.visible = !on;
    $("char-panel").hidden = on; $("free-panel").hidden = !on; $("free-tools").hidden = !on;
    $("sockets").hidden = on; $("random").hidden = on; $("redo").hidden = !on;
    $("mode-char").setAttribute("aria-pressed", String(!on)); $("mode-free").setAttribute("aria-pressed", String(on));
    $("badge").textContent = on ? "Arraste para girar · dois dedos ou botão direito para deslocar" : "Arraste para girar · pinça para zoom";
    freeApplyControls();
    freeApplyStage();
    if (on) {
      freeCamRestore(freeCamSaved || { p: [0, 1.6, 5.5], t: [0, 0.9, 0] });
      freeSyncTools();
      freeAttach();
      freeRefresh();
    } else {
      freeCamRestore(charCamSaved || { p: [0.6, 1.25, 4.4], t: [0, 0.92, 0] });
      $("undo").disabled = history.length === 0;
      updateSummary();
    }
  }
  function freeInit() {
    if (freeReady) return;
    freeRoot = new T.Group();
    freeRoot.name = "Criatura";
    freeRoot.userData.freeRoot = true;
    scene.add(freeRoot);
    freeGrid = new T.GridHelper(12, 24, 0x7c8794, 0x56606a);
    freeGrid.position.y = 0.003;
    if (freeGrid.material) { freeGrid.material.transparent = true; freeGrid.material.opacity = 0.5; }
    scene.add(freeGrid);
    freeBox = new T.BoxHelper(freeRoot, 0xffb020);
    freeBox.visible = false;
    scene.add(freeBox);
    freeHist = FR.newHistory();
    var saved = store(FREE_KEY), r = saved ? FR.sanitize(saved) : null;
    freeDoc = r && r.ok ? r.doc : FR.newDoc();
    freeReady = true;
    if (!T.TransformControls) toast("O gizmo de arrastar não carregou (conexão). Use os campos numéricos em Propriedades.");
    freeMakeTC();
    freeApplyAll();
    if (r && r.ok) toastAll(r.notices);
  }
  function freeTick() {
    if (freeBox && freeBox.visible) freeBox.update();
    if (freeHandles && freeHandles.visible) freeSculptSyncMatrix();
  }

  /* aba Visual: os mesmos controles de estilo gráfico do modo Personagem (estado único, sem sistema paralelo).
     Mudar o estilo só reconstrói a aparência (materiais, nível de detalhe, resolução): o documento da criatura não muda. */
  function freeBindVisual() {
    freeRefs.styleChips = {};
    [["modern", "Moderno"], ["ps2", "PS2"]].forEach(function (st) {
      var b = freeEl("button", "chip", st[1]);
      b.type = "button";
      b.addEventListener("click", function () { setStyle(st[0]); });
      $("f-styles").appendChild(b);
      freeRefs.styleChips[st[0]] = b;
    });
    $("f-ps2-scale").addEventListener("input", function () {
      var v = parseFloat($("f-ps2-scale").value);
      if (!isFinite(v)) return;
      ps2Scale = Math.min(0.85, Math.max(0.3, v));
      resize();
      syncStyleUI();
      freeSyncStyle();
    });
    $("f-ps2-scale").addEventListener("change", function () { store("forja.ps2escala", String(ps2Scale)); });
    freeSyncStyle();
  }
  function freeSyncStyle() {
    if (!freeRefs.styleChips) return;
    Object.keys(freeRefs.styleChips).forEach(function (id) { freeRefs.styleChips[id].setAttribute("aria-pressed", String(visualStyle === id)); });
    $("f-ps2-opts").hidden = !ps2();
    $("f-ps2-scale").value = ps2Scale;
    $("o-f-ps2").textContent = Math.round(ps2Scale * 100) + "%";
  }

  function freeBind() {
    FREE_TABS.forEach(function (t) {
      var b = freeEl("button", "", t[1]);
      b.type = "button"; b.setAttribute("role", "tab"); b.id = "ft-" + t[0]; b.setAttribute("aria-controls", "ftab-" + t[0]);
      b.addEventListener("click", function () { freeTab(t[0]); });
      b.addEventListener("keydown", function (e) {
        var i = FREE_TABS.findIndex(function (x) { return x[0] === t[0]; });
        var j = e.key === "ArrowRight" ? (i + 1) % FREE_TABS.length : e.key === "ArrowLeft" ? (i + FREE_TABS.length - 1) % FREE_TABS.length : -1;
        if (j >= 0) { freeTab(FREE_TABS[j][0]); freeRefs.tabs[FREE_TABS[j][0]].focus(); }
      });
      $("free-tablist").appendChild(b);
      freeRefs.tabs[t[0]] = b;
    });
    freeTab("pecas");
    freeBindVisual();
    freeBindCatalog();
    freeBindSculpt();
    // catálogo: busca + categoria
    var f0 = freeEl("option", "", "Todas as categorias"); f0.value = ""; $("f-filter").appendChild(f0);
    FR.CATEGORIES.forEach(function (c) {
      var o = freeEl("option", "", c[1]); o.value = c[0]; $("f-filter").appendChild(o);
      var o2 = freeEl("option", "", c[1]); o2.value = c[0]; $("f-cat-sel").appendChild(o2);
    });
    $("f-search").addEventListener("input", freeRenderPresets);
    $("f-filter").addEventListener("change", freeRenderPresets);
    freeRenderPresets();
    FR.PRIM_IDS.forEach(function (p) {
      var b = freeEl("button", "chip", FR.PRIMS[p].label);
      b.type = "button";
      b.addEventListener("click", function () { freeAddPrim(p); });
      $("f-prims").appendChild(b);
    });
    freeNumRow("f-pos", "p", "0.05"); freeNumRow("f-rot", "r", "5"); freeNumRow("f-scl", "s", "0.05");
    $("f-su").addEventListener("change", function () {
      var inst = freeSel ? FR.find(freeDoc, freeSel) : null, v = Math.abs(parseFloat($("f-su").value));
      if (!inst || !isFinite(v) || v === 0) { freeRenderProps(); return; }
      freeCommit(FR.update(freeDoc, freeSel, { transform: { scale: inst.transform.scale.map(function (s) { return (s < 0 ? -1 : 1) * v; }) } }));
    });
    $("f-name").addEventListener("change", function () { if (freeSel) freeCommit(FR.update(freeDoc, freeSel, { name: $("f-name").value })); });
    $("f-cat-sel").addEventListener("change", function () { if (freeSel) freeCommit(FR.update(freeDoc, freeSel, { category: $("f-cat-sel").value })); });
    $("f-parent").addEventListener("change", function () { if (freeSel) freeReparent(freeSel, $("f-parent").value || null); });
    $("f-joint").addEventListener("change", function () { if (freeSel) freeCommit(FR.setJoint(freeDoc, freeSel, $("f-joint").value || null), freeSel); });
    $("f-color").addEventListener("input", function () {
      var obj = freeSel ? freeObjs[freeSel] : null;
      if (!obj) return;
      obj.visual.forEach(function (v) { v.traverse(function (o) { if (o.isMesh && o.material && obj.owned.indexOf(o.material) !== -1) freeSetColor(o.material, $("f-color").value); }); });
    });
    $("f-color").addEventListener("change", function () { if (freeSel) freeCommit(FR.update(freeDoc, freeSel, { color: $("f-color").value })); });
    $("f-color-clear").addEventListener("click", function () { if (freeSel) freeCommit(FR.update(freeDoc, freeSel, { color: "" })); });
    $("f-double").addEventListener("change", function () { if (freeSel) freeCommit(FR.update(freeDoc, freeSel, { double: $("f-double").checked })); });
    $("f-dup").addEventListener("click", freeDuplicate);
    $("f-edit-mesh").addEventListener("click", freeEditMesh);
    ["f-auto-sculpt-p", "f-auto-sculpt-c"].forEach(function (id) {
      $(id).checked = freeAutoOn();
      $(id).addEventListener("change", function () {
        store("forja.autoesculpir", $(id).checked ? "1" : "0");
        ["f-auto-sculpt-p", "f-auto-sculpt-c"].forEach(function (o) { $(o).checked = $(id).checked; });
      });
    });
    $("f-mirror").addEventListener("click", freeMirror);
    $("f-group").addEventListener("click", freeGroup);
    $("f-hide").addEventListener("click", function () { if (freeSel) freeToggle(freeSel, "visible"); });
    $("f-lock").addEventListener("click", function () { if (freeSel) freeToggle(freeSel, "locked"); });
    $("f-frame").addEventListener("click", freeFrame);
    $("f-del").addEventListener("click", freeDelete);
    $("f-new-group").addEventListener("click", freeNewGroup);
    // arquivos GLB
    $("f-glb-file").addEventListener("change", function () {
      var files = $("f-glb-file").files ? Array.prototype.slice.call($("f-glb-file").files) : [];
      files.forEach(function (f) {
        if (f.size > 40 * 1024 * 1024) { toast(f.name + ": arquivo muito grande (limite de 40 MB)."); return; }
        var done = function (buf) { freeReadGLB(buf, f.name); };
        if (f.arrayBuffer) f.arrayBuffer().then(done, function () { toast("Não consegui ler " + f.name + "."); });
        else { var fr = new FileReader(); fr.onload = function () { done(fr.result); }; fr.onerror = function () { toast("Não consegui ler " + f.name + "."); }; fr.readAsArrayBuffer(f); }
      });
      $("f-glb-file").value = "";
    });
    // projeto
    $("f-proj-name").addEventListener("change", function () {
      var v = $("f-proj-name").value.trim().slice(0, 60);
      if (!v) { $("f-proj-name").value = freeDoc.name; return; }
      freeDoc = JSON.parse(FR.serialize(freeDoc)); freeDoc.name = v; freeRoot.name = v; freePersist();
    });
    $("f-save").addEventListener("click", freeSaveProject);
    $("f-new").addEventListener("click", function () { freeLoadDoc(FR.newDoc(), "Nova criatura. Se você tinha salvado a anterior, ela continua na lista."); });
    $("f-png").addEventListener("click", exportPNG);
    $("f-glb").addEventListener("click", exportFreeGLB);
    $("f-fbx").addEventListener("click", exportFreeFBX);
    $("f-json").addEventListener("click", function () { saveFile(freeFileBase() + ".criatura.json", FR.serialize(freeDoc), "application/json"); });
    $("f-copy").addEventListener("click", function () {
      var text = FR.serialize(freeDoc);
      var done = function () { toast("JSON copiado."); };
      var fail = function () { $("f-json-box").value = text; $("f-json-box").select(); toast("Copie o texto selecionado."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail); else fail();
    });
    $("f-load").addEventListener("click", function () { freeLoadText($("f-json-box").value); });
    $("f-json-file").addEventListener("change", function () {
      var f = $("f-json-file").files && $("f-json-file").files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast("Arquivo grande demais para um projeto."); return; }
      var fr = new FileReader();
      fr.onload = function () { freeLoadText(String(fr.result)); };
      fr.onerror = function () { toast("Não consegui ler o arquivo."); };
      fr.readAsText(f);
      $("f-json-file").value = "";
    });
    freeRenderProjects();
    freeRenderAssets();
    // barra de ferramentas do palco
    ["select", "translate", "rotate", "scale"].forEach(function (t) { $("ftool-" + t).addEventListener("click", function () { freeSetTool(t); }); });
    $("ftool-space").addEventListener("click", function () { freeSpace = freeSpace === "world" ? "local" : "world"; if (freeTC) freeTC.setSpace(freeSpace); freeSyncTools(); });
    $("ftool-snap").addEventListener("click", function () { freeSnap = !freeSnap; freeSnapApply(); freeSyncTools(); });
    $("ftool-grid").addEventListener("click", function () { freeGridOn = !freeGridOn; if (freeGrid) freeGrid.visible = freeOn && freeGridOn; freeSyncTools(); });
    $("ftool-frame").addEventListener("click", freeFrame);
    $("redo").addEventListener("click", function () { freeStep("redo"); });
    $("mode-char").addEventListener("click", function () { freeSetMode(false); });
    $("mode-free").addEventListener("click", function () { freeSetMode(true); });
    document.addEventListener("keydown", freeKey);
    freeSyncTools();
  }

