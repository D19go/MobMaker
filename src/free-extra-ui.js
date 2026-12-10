
  /* ---------- Criador Livre: catálogo do criador de personagem como peças soltas ----------
     Cada opção do catálogo (cabeça, tronco, braços, roupas, armas, asas…) é montada pelo mesmo código do modo Personagem
     e congelada em geometria. A peça vira instância livre (mover, girar, escalar, pintar, agrupar). O projeto guarda só
     a referência {slot, id, lado, base}; a geometria é refeita ao abrir. */
  var FREE_CAT_SLOTS = ["head", "torso", "arms", "legs", "hands", "feet", "hair", "glasses", "headgear", "horns", "wings", "top", "bottom", "boots", "gloves",
    "cape", "pauldrons", "bracers", "greaves", "belt", "necklace", "tail", "weapon", "offhand"];
  var FREE_CAT_OF = { core: "torso", head: "head", torso: "torso", arms: "arm", legs: "leg", hands: "hand", feet: "foot", wings: "wing", tail: "tail", horns: "horn" };
  var freeCatCache = {}, freeCatBase = "humano";

  function freeCatNeutral(slot) { return slot === "tail" ? "nenhuma" : slot === "build" ? "padrao" : "nenhum"; }
  function freeCatLabelOf(slot, id) {
    var list = C.CATALOG[slot] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label;
    return id;
  }
  function freeCatSide(o) {
    for (; o; o = o.parent) {
      var m = /^(?:arm|fore|hand|thigh|shin|foot)\d?([LR])$/.exec(o.name || "");
      if (m) return m[1];
    }
    return "C";
  }
  function freeCatVisible(o) {
    for (; o; o = o.parent) if (o.visible === false) return false;
    return true;
  }
  function freeCatDispose(cache) {
    Object.keys(cache).forEach(function (k) {
      var tpl = cache[k];
      if (!tpl) return;
      Object.keys(tpl.parts).forEach(function (s) {
        tpl.parts[s].meshes.forEach(function (m) { try { m.geo.dispose(); m.mat.dispose(); } catch (e) { /* já liberado */ } });
      });
    });
  }
  /* congela os meshes de uma lista em geometria no espaço do personagem, recentrada no âncora */
  function freeCatBake(meshes, slot) {
    var box = new T.Box3(), any = false;
    meshes.forEach(function (m) { var b = new T.Box3().setFromObject(m); if (b.isEmpty && b.isEmpty()) return; box.union(b); any = true; });
    if (!any) return null;
    var cn = box.getCenter(new T.Vector3()), anchor = [cn.x, cn.y, cn.z];
    if ((slot === "arms" || slot === "legs") && box.max) anchor[1] = box.max.y;   // membros giram pela articulação (topo)
    var shift = new T.Matrix4().makeTranslation(-anchor[0], -anchor[1], -anchor[2]), out = [];
    meshes.forEach(function (m) {
      if (!m.geometry) return;
      var geo = m.geometry.clone(), mat4 = new T.Matrix4().multiplyMatrices(shift, m.matrixWorld);
      geo.applyMatrix4(mat4);
      if (m.matrixWorld.determinant() < 0) freeCatFlip(geo);   // espelhamento inverte a ordem dos triângulos
      var mat = Array.isArray(m.material) ? m.material[0] : m.material;
      out.push({ geo: geo, mat: mat.clone(), cast: m.castShadow !== false });
    });
    return { anchor: [Math.round(anchor[0] * 1000) / 1000, Math.round(anchor[1] * 1000) / 1000, Math.round(anchor[2] * 1000) / 1000], meshes: out };
  }
  function freeCatFlip(geo) {
    var i, t;
    if (geo.index) {
      var ix = geo.index.array;
      for (i = 0; i + 2 < ix.length; i += 3) { t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      geo.index.needsUpdate = true;
    } else {
      Object.keys(geo.attributes).forEach(function (k) {
        var at = geo.attributes[k], s = at.itemSize, arr = at.array, j, n, tmp;
        for (i = 0; i + 2 < at.count; i += 3) for (j = 0; j < s; j++) {
          n = (i + 1) * s + j; tmp = arr[n]; arr[n] = arr[(i + 2) * s + j]; arr[(i + 2) * s + j] = tmp;
        }
        at.needsUpdate = true;
      });
    }
  }
  /* monta um personagem de referência só para colher as peças. Preserva o estado do modo Personagem (juntas, repouso, grupos). */
  function freeCatExtract(base, parts, wanted) {
    var c = C.defaultCharacter(base);
    Object.keys(parts).forEach(function (s) { c.parts[s] = parts[s]; });
    var saved = { joints: joints, rest: rest, slotGroups: slotGroups, curSlot: curSlot, hipsBase: hipsBase }, built = {};
    extractSlot = "*";
    var root = null;
    try {
      root = buildCharacter(c);
      Object.keys(joints).forEach(function (n) {
        if (n.indexOf("tail") === 0) return;
        var r = rest[n] || [0, 0, 0];
        joints[n].rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
      });
      root.updateMatrixWorld(true);
      var groups = Object.keys(slotGroups).map(function (k) { return slotGroups[k]; });
      wanted.forEach(function (slot) {
        var sides = { L: [], R: [], C: [] };
        if (slot === "core") {
          root.traverse(function (o) {
            if (!o.isMesh || !freeCatVisible(o)) return;
            for (var p = o; p; p = p.parent) if (p.userData && p.userData.isSlotGroup) return;
            sides[freeCatSide(o)].push(o);
          });
        } else {
          groups.forEach(function (g) {
            if (g.userData.slot !== slot || !freeCatVisible(g)) return;
            var side = freeCatSide(g.userData.owner);
            g.traverse(function (o) { if (o.isMesh && freeCatVisible(o) && !(o.userData && o.userData.socket)) sides[side].push(o); });
          });
        }
        var tpl = { parts: {} };
        ["L", "R", "C"].forEach(function (s) { if (sides[s].length) { var b = freeCatBake(sides[s], slot); if (b) tpl.parts[s] = b; } });
        built[slot] = tpl;
      });
    } finally {
      extractSlot = null;
      joints = saved.joints; rest = saved.rest; slotGroups = saved.slotGroups; curSlot = saved.curSlot; hipsBase = saved.hipsBase;
      if (root) {
        root.traverse(function (o) {
          if (o.isMesh) { try { o.geometry.dispose(); } catch (e) { /* ok */ } var ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(function (m) { if (m && m.dispose) m.dispose(); }); }
        });
      }
    }
    return built;
  }
  /* modelo de uma opção do catálogo (com cache); null se a opção não gera nenhuma malha */
  function freeCatBuild(base, slot, id) {
    var key = base + "|" + slot + "|" + id;
    if (freeCatCache[key] !== undefined) return freeCatCache[key];
    var parts = {};
    var bc = C.defaultCharacter(base);
    C.SLOT_ORDER.forEach(function (s) { parts[s] = freeCatNeutral(s); });
    ["build", "head", "torso", "arms", "legs"].forEach(function (s) { parts[s] = bc.parts[s]; });
    if (slot !== "core") parts[slot] = id;
    var res = freeCatExtract(base, parts, [slot]);
    var tpl = res[slot] && Object.keys(res[slot].parts).length ? res[slot] : null;
    freeCatCache[key] = tpl;
    return tpl;
  }

  function freeCatAddSteps(doc, base, slot, id, tpl, parentId, label) {
    var sides = ["L", "R", "C"].filter(function (s) { return tpl.parts[s]; }), steps = [], cur = doc, gid = parentId || null, cat = FREE_CAT_OF[slot] || "accessory";
    if (sides.length > 1) {
      var g = FR.add(cur, { name: label, category: cat, source: { type: "group" }, parentId: gid });
      if (g.error) return g;
      steps.push(g); cur = g.doc; gid = g.id;
    }
    for (var i = 0; i < sides.length; i++) {
      var s = sides[i], nm = sides.length > 1 ? label + (s === "L" ? " (esquerdo)" : s === "R" ? " (direito)" : "") : label;
      var r = FR.add(cur, { name: nm, category: cat, source: { type: "catalog", slot: slot, id: id, side: s, base: base }, transform: { position: tpl.parts[s].anchor }, parentId: gid });
      if (r.error) return r;
      steps.push(r); cur = r.doc;
    }
    return { steps: steps, doc: cur, id: steps[0].id };
  }
  function freeAddCatalog(slot, id) {
    var tpl;
    try { tpl = freeCatBuild(freeCatBase, slot, id); } catch (e) { toast("Não consegui montar esta peça: " + (e && e.message ? e.message : "erro")); return; }
    if (!tpl) { toast("Esta opção não tem malha visível."); return; }
    var r = freeCatAddSteps(freeDoc, freeCatBase, slot, id, tpl, null, freeCatLabelOf(slot, id));
    if (r.error) { toast(r.error); return; }
    freeCommit(FR.combine(r.steps), r.id);
  }
  /* corpo completo de uma base: um grupo com o núcleo, cada região e cada peça como instâncias separadas */
  function freeAddBase(baseId) {
    var b = C.BASES[baseId];
    if (!b) return;
    var full = C.defaultCharacter(baseId), wanted = ["core"], parts = {};
    FREE_CAT_SLOTS.forEach(function (s) {
      var id = full.parts[s];
      parts[s] = id;
      if (id && id !== freeCatNeutral(s)) wanted.push(s);
    });
    parts.build = full.parts.build;
    var built;
    try { built = freeCatExtract(baseId, parts, wanted); } catch (e) { toast("Não consegui montar o corpo: " + (e && e.message ? e.message : "erro")); return; }
    var g = FR.add(freeDoc, { name: b.label, category: "generic", source: { type: "group" } });
    if (g.error) { toast(g.error); return; }
    var steps = [g], cur = g.doc, count = 0;
    wanted.forEach(function (slot) {
      var tpl = built[slot];
      if (!tpl || !Object.keys(tpl.parts).length) return;
      var id = slot === "core" ? "corpo" : full.parts[slot];
      freeCatCache[baseId + "|" + slot + "|" + id] = tpl;
      var label = slot === "core" ? "Corpo (quadril e pescoço)" : freeCatLabelOf(slot, id);
      var r = freeCatAddSteps(cur, baseId, slot, id, tpl, g.id, label);
      if (r.error) return;
      r.steps.forEach(function (st) { steps.push(st); count++; });
      cur = r.doc;
    });
    freeCommit(FR.combine(steps), g.id);
    toast(b.label + ": " + count + " peça(s) soltas dentro de um grupo.");
  }
  function freeCatBuildVisual(inst, obj) {
    var src = inst.source, tpl = null, part = null, g = obj.group;
    try { tpl = freeCatBuild(src.base || "humano", src.slot, src.id); } catch (e) { tpl = null; }
    part = tpl && tpl.parts[src.side || "C"];
    if (!part) {
      var pg = new T.BoxGeometry(0.3, 0.3, 0.3), pm = new T.MeshBasicMaterial({ color: 0xff8a3d, wireframe: true }), ph = new T.Mesh(pg, pm);
      ph.userData.placeholder = true; ph.name = inst.name + "_faltando";
      g.add(ph); obj.visual.push(ph); obj.owned.push(pg, pm); obj.missing = true;
      return;
    }
    var grp = new T.Group(), own = !!inst.color || inst.double;
    grp.name = inst.name + "_modelo";
    part.meshes.forEach(function (pm) {
      var mat = pm.mat;
      if (own) {
        mat = pm.mat.clone();
        if (inst.color) freeSetColor(mat, inst.color);
        if (inst.double) mat.side = T.DoubleSide;
        obj.owned.push(mat);
      }
      var mesh = new T.Mesh(pm.geo, mat);
      mesh.castShadow = pm.cast; mesh.receiveShadow = !ps2();
      grp.add(mesh);
    });
    g.add(grp); obj.visual.push(grp);
  }
  function freeRenderCatalog() {
    var q = ($("f-cat-search").value || "").trim().toLowerCase(), only = $("f-cat-slot").value, box = $("f-catalog"), n = 0;
    box.textContent = "";
    FREE_CAT_SLOTS.forEach(function (slot) {
      if (only && only !== slot) return;
      var items = (C.CATALOG[slot] || []).filter(function (it) {
        return it.id !== freeCatNeutral(slot) && (!q || (it.label + " " + (C.SLOT_LABELS[slot] || slot)).toLowerCase().indexOf(q) !== -1);
      });
      if (!items.length) return;
      n += items.length;
      box.appendChild(freeEl("h3", "fcat-h", (C.SLOT_LABELS[slot] || slot) + " · " + items.length));
      var row = freeEl("div", "chips");
      items.forEach(function (it) {
        var b = freeEl("button", "chip", it.label);
        b.type = "button"; b.title = C.SLOT_LABELS[slot] || slot;
        b.addEventListener("click", function () { freeAddCatalog(slot, it.id); });
        row.appendChild(b);
      });
      box.appendChild(row);
    });
    $("f-catalog-empty").hidden = n > 0;
    $("f-catalog-count").textContent = n + " opção(ões)";
  }
  function freeBindCatalog() {
    var s0 = freeEl("option", "", "Todas as partes"); s0.value = ""; $("f-cat-slot").appendChild(s0);
    FREE_CAT_SLOTS.forEach(function (s) { var o = freeEl("option", "", C.SLOT_LABELS[s] || s); o.value = s; $("f-cat-slot").appendChild(o); });
    Object.keys(C.BASES).forEach(function (k) {
      var o = freeEl("option", "", C.BASES[k].label); o.value = k; $("f-cat-base").appendChild(o);
      var b = freeEl("button", "chip", C.BASES[k].label + " completo");
      b.type = "button"; b.title = "Cria todas as peças desta base como peças soltas dentro de um grupo";
      b.addEventListener("click", function () { freeAddBase(k); });
      $("f-bases").appendChild(b);
    });
    $("f-cat-base").addEventListener("change", function () { freeCatBase = $("f-cat-base").value || "humano"; });
    $("f-cat-search").addEventListener("input", freeRenderCatalog);
    $("f-cat-slot").addEventListener("change", freeRenderCatalog);
    freeRenderCatalog();
  }

  /* ---------- Criador Livre: escultura orgânica editável ----------
     Volumes (esfera/elipsoide, cápsula afilada, caixa arredondada) que somam ou subtraem com união suave. Cada volume tem
     uma alça no palco; mover, girar ou escalar a alça refaz a malha em tempo real (resolução menor durante o arrasto). */
  var freeSculptSel = null /* {i, p} */, freeHandles = null, freeSculptBusy = 0, freeSculptRaf = 0;
  function freeSculptInst() {
    var inst = freeSel ? FR.find(freeDoc, freeSel) : null;
    return inst && inst.source.type === "sculpt" ? inst : null;
  }
  function freeSculptGeo(m) {
    var geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(m.positions, 3));
    geo.setAttribute("normal", new T.BufferAttribute(m.normals, 3));
    geo.setIndex(new T.BufferAttribute(m.indices, 1));
    geo.computeBoundingSphere();
    return geo;
  }
  function freeSculptRes(src, preview) {
    var r = src.res;
    if (ps2()) r = Math.min(r, 26);
    return preview ? Math.min(r, 28) : r;
  }
  function freeSculptMeshOf(inst) {
    var obj = freeObjs[inst.id], out = null;
    if (obj) obj.visual.forEach(function (v) { if (v.isMesh) out = v; });
    return out;
  }
  function freeSculptBuildVisual(inst, obj) {
    var m = FR.sculpt.mesh(inst.source, { res: freeSculptRes(inst.source, false) });
    if (m.error) toast(m.error);
    if (!m.vertexCount) return;   // sem volume que some: nada para mostrar
    var geo = freeSculptGeo(m), mat = std(inst.color || "#7fa889", 0.65, 0);
    if (inst.double) mat.side = T.DoubleSide;
    var mesh = new T.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = !ps2(); mesh.name = inst.name + "_malha";
    obj.group.add(mesh); obj.visual.push(mesh); obj.owned.push(geo, mat);
  }
  /* prévia durante o arrasto: troca só a geometria da malha, sem tocar no documento */
  function freeSculptPreview(inst, src) {
    var mesh = freeSculptMeshOf(inst), obj = freeObjs[inst.id];
    if (!mesh || !obj) return;
    var t0 = Date.now(), m = FR.sculpt.mesh(src, { res: freeSculptRes(src, true) });
    if (m.error) return;
    var old = mesh.geometry, geo = freeSculptGeo(m);
    mesh.geometry = geo;
    var i = obj.owned.indexOf(old);
    if (i !== -1) obj.owned.splice(i, 1);
    obj.owned.push(geo);
    try { old.dispose(); } catch (e) { /* ok */ }
    freeSculptBusy = Date.now() - t0;
  }
  function freeSculptHandleMeshes() { return freeHandles && freeHandles.visible ? freeHandles.children : []; }
  function freeSculptHandleOf(sel) {
    var found = null;
    if (!freeHandles || !sel) return null;
    freeHandles.children.forEach(function (h) { var d = h.userData.sculptHandle; if (d && d.i === sel.i && d.p === sel.p) found = h; });
    return found;
  }
  function freeSculptRebuildHandles() {
    if (!freeHandles) {
      freeHandles = new T.Group();
      freeHandles.name = "alcas-escultura";
      freeHandles.userData.placeholder = true;
      freeHandles.matrixAutoUpdate = false;
      scene.add(freeHandles);
    }
    freeHandles.children.slice().forEach(function (h) {
      freeHandles.remove(h);
      try { h.geometry.dispose(); h.material.dispose(); } catch (e) { /* ok */ }
    });
    var inst = freeSculptInst();
    freeHandles.visible = !!(freeOn && inst && inst.visible && !inst.locked);
    if (!inst || !freeHandles.visible) return;
    var ext = 0.6, bl = inst.source.blobs;
    bl.forEach(function (b) { ext = Math.max(ext, Math.abs(b.a[0]) * 2, Math.abs(b.a[1]), Math.abs(b.a[2]) * 2); });
    var rad = Math.max(0.018, ext * 0.022);
    bl.forEach(function (b, i) {
      var pts = b.t === "cap" ? ["a", "b"] : ["a"];
      pts.forEach(function (p) {
        var sel = freeSculptSel && freeSculptSel.i === i && freeSculptSel.p === p;
        var col = sel ? 0x4fd8ff : b.op === "sub" ? 0xff5a5a : 0xffb020;
        var geo = p === "b" ? new T.BoxGeometry(rad * 1.5, rad * 1.5, rad * 1.5) : new T.SphereGeometry(rad * (sel ? 1.35 : 1), 10, 8);
        var mat = new T.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 });
        var h = new T.Mesh(geo, mat);
        h.renderOrder = 40;
        h.position.set(b[p][0], b[p][1], b[p][2]);
        if (p === "a" && b.t !== "cap") { h.rotation.order = "ZYX"; h.rotation.set(b.rot[0] * DEG, b.rot[1] * DEG, b.rot[2] * DEG); }
        h.userData.sculptHandle = { i: i, p: p };
        h.userData.placeholder = true;
        freeHandles.add(h);
      });
    });
    freeSculptSyncMatrix();
  }
  function freeSculptSyncMatrix() {
    var inst = freeSculptInst(), obj = inst ? freeObjs[inst.id] : null;
    if (!freeHandles || !obj) return;
    obj.group.updateMatrixWorld(true);
    freeHandles.matrix.copy(obj.group.matrixWorld);
    freeHandles.matrixWorld.copy(obj.group.matrixWorld);
    freeHandles.updateMatrixWorld(true);
  }
  function freeSculptSync() {
    if (!freeReady) return;
    var inst = freeSculptInst();
    if (!inst) freeSculptSel = null;
    else if (freeSculptSel && freeSculptSel.i >= inst.source.blobs.length) freeSculptSel = null;
    freeSculptRebuildHandles();
  }
  function freeSculptSelect(sel) {
    freeSculptSel = sel;
    freeSculptSync();
    freeAttach();
    freeRenderSculpt();
  }
  /* lê a alça (posição, rotação, escala) depois do arrasto e devolve a escultura nova */
  function freeSculptFromHandle(inst, h) {
    var d = h.userData.sculptHandle, src = inst.source, b = src.blobs[d.i], patch = {};
    var s = h.scale, sm = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3;
    patch[d.p] = [h.position.x, h.position.y, h.position.z];
    if (d.p === "a" && b.t !== "cap") {
      patch.rot = [h.rotation.x / DEG, h.rotation.y / DEG, h.rotation.z / DEG];
      patch.r = [b.r[0] * Math.abs(s.x), b.r[1] * Math.abs(s.y), b.r[2] * Math.abs(s.z)];
    } else if (b.t === "cap") {
      if (d.p === "a") patch.ra = b.ra * sm; else patch.rb = b.rb * sm;
    }
    return FR.sculpt.updateBlob(src, d.i, patch);
  }
  function freeSculptCommit(inst, src) { return freeCommit(FR.update(freeDoc, inst.id, { sculpt: src })); }
  function freeSculptDragLive() {
    var inst = freeSculptInst(), h = freeSculptSel ? freeSculptHandleOf(freeSculptSel) : null;
    if (!inst || !h || freeSculptRaf) return;
    freeSculptRaf = requestAnimationFrame(function () {
      freeSculptRaf = 0;
      if (freeSculptBusy > 90 && Math.random() < 0.5) return;   // malha pesada: pula quadros para manter o gizmo fluido
      freeSculptPreview(inst, freeSculptFromHandle(inst, h));
    });
  }

  function freeNumField(label, value, step, min, max, onChange) {
    var wrap = freeEl("label", "", label), inp = document.createElement("input");
    inp.type = "number"; inp.step = String(step); inp.value = String(value);
    if (min !== undefined) inp.min = String(min);
    if (max !== undefined) inp.max = String(max);
    inp.addEventListener("change", function () { onChange(parseFloat(inp.value)); });
    wrap.appendChild(inp);
    return wrap;
  }
  function freeRenderSculpt() {
    var inst = freeSculptInst(), box = $("f-sculpt-edit");
    $("f-sculpt-none").hidden = !!inst;
    box.hidden = !inst;
    if (!inst) { box.textContent = ""; return; }
    box.textContent = "";
    var SC = FR.sculpt, src = inst.source, lock = inst.locked;
    function commit(next) { freeSculptCommit(inst, next); }
    // ---- geral
    var gen = freeEl("div", "group"); gen.appendChild(freeEl("h2", "", "Escultura"));
    var row = freeEl("div", "fnum");
    row.appendChild(freeNumField("Resolução", src.res, 2, SC.LIMITS.resMin, SC.LIMITS.resMax, function (v) { commit(Object.assign({}, src, { res: v })); }));
    row.appendChild(freeNumField("Ruído (m)", src.noise.amp, 0.002, 0, SC.LIMITS.noiseAmp, function (v) { commit(Object.assign({}, src, { noise: Object.assign({}, src.noise, { amp: v }) })); }));
    row.appendChild(freeNumField("Ruído: escala", src.noise.freq, 1, SC.LIMITS.noiseFreqMin, SC.LIMITS.noiseFreqMax, function (v) { commit(Object.assign({}, src, { noise: Object.assign({}, src.noise, { freq: v }) })); }));
    gen.appendChild(row);
    var mir = freeEl("label", "", ""), mc = document.createElement("input");
    mc.type = "checkbox"; mc.checked = !!src.mirror; mc.disabled = lock;
    mc.addEventListener("change", function () { commit(Object.assign({}, src, { mirror: mc.checked })); });
    mir.appendChild(mc); mir.appendChild(freeEl("span", "", " Espelhar em X (simetria automática: o que está de um lado aparece do outro)"));
    gen.appendChild(mir);
    gen.appendChild(freeEl("p", "hint", FR.sculpt.TYPES ? "Mais resolução = mais detalhe e mais lentidão. Com o ruído em 0 a superfície fica lisa." : ""));
    box.appendChild(gen);
    // ---- adicionar volumes
    var add = freeEl("div", "group"); add.appendChild(freeEl("h2", "", "Adicionar volume"));
    var chips = freeEl("div", "chips");
    var at = function () { var c = src.blobs.length ? src.blobs[src.blobs.length - 1] : { a: [0, 0, 0] }; return [c.a[0] + 0.12, c.a[1] + 0.12, c.a[2]]; };
    function chip(text, title, fn) {
      var b = freeEl("button", "chip", text); b.type = "button"; b.title = title; b.disabled = lock;
      b.addEventListener("click", function () { fn(); }); chips.appendChild(b);
    }
    function addAndSelect(next) { if (next.blobs.length === src.blobs.length) { toast("Limite de " + SC.LIMITS.blobs + " volumes."); return; } freeSculptSel = { i: next.blobs.length - 1, p: "a" }; commit(next); }
    chip("+ Esfera", "Elipsoide: tronco, cabeça, olho, junta", function () { var p = at(); addAndSelect(SC.addBlob(src, { t: "sph", a: p, r: [0.15, 0.15, 0.15] })); });
    chip("+ Cápsula", "Membro afilado entre dois pontos: braço, perna, pescoço, chifre", function () { var p = at(); addAndSelect(SC.addBlob(src, { t: "cap", a: p, b: [p[0] + 0.3, p[1] - 0.2, p[2]], ra: 0.08, rb: 0.05 })); });
    chip("+ Caixa", "Caixa de cantos arredondados: placa, mandíbula, pedra", function () { var p = at(); addAndSelect(SC.addBlob(src, { t: "box", a: p, r: [0.12, 0.08, 0.1], rd: 0.04 })); });
    chip("− Buraco", "Subtrai uma esfera: boca, olho fundo, cavidade", function () { var p = at(); addAndSelect(SC.addBlob(src, { t: "sph", op: "sub", a: p, r: [0.08, 0.08, 0.08], k: 0.03 })); });
    chip("+ Tentáculo", "Cadeia de cápsulas que afina e curva", function () { var p = at(), n0 = src.blobs.length; var nx = SC.addChain(src, p, [0.3, -1, 0.2], 0.9, 0.1, 0.015, 5, 50); if (nx.blobs.length > n0) { freeSculptSel = { i: n0, p: "a" }; commit(nx); } else toast("Limite de " + SC.LIMITS.blobs + " volumes."); });
    chip("+ Chifre", "Cadeia curta e pontuda apontando para cima", function () { var p = at(), n0 = src.blobs.length; var nx = SC.addChain(src, p, [0.1, 1, 0.1], 0.35, 0.05, 0.005, 3, 35); if (nx.blobs.length > n0) { freeSculptSel = { i: n0, p: "a" }; commit(nx); } else toast("Limite de " + SC.LIMITS.blobs + " volumes."); });
    add.appendChild(chips);
    add.appendChild(freeEl("p", "hint", src.blobs.length + " de " + SC.LIMITS.blobs + " volumes. Toque numa alça laranja (soma) ou vermelha (subtrai) no palco para editar aquele volume."));
    box.appendChild(add);
    // ---- lista
    var list = freeEl("div", "group"); list.appendChild(freeEl("h2", "", "Volumes"));
    var ul = freeEl("ul", ""); ul.id = "f-blob-list";
    src.blobs.forEach(function (b, i) {
      var li = document.createElement("li"), btn = freeEl("button", "slot");
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(!!(freeSculptSel && freeSculptSel.i === i)));
      btn.appendChild(freeEl("strong", "", (i + 1) + " · " + SC.TYPES[b.t]));
      btn.appendChild(freeEl("span", "", (b.op === "sub" ? "subtrai" : "soma") + " · (" + b.a.map(function (v) { return Math.round(v * 100) / 100; }).join(", ") + ")"));
      btn.addEventListener("click", function () { freeSculptSelect({ i: i, p: "a" }); });
      li.appendChild(btn); ul.appendChild(li);
    });
    list.appendChild(ul);
    box.appendChild(list);
    // ---- volume selecionado
    var sel = freeSculptSel && src.blobs[freeSculptSel.i] ? freeSculptSel.i : -1;
    if (sel >= 0) {
      var b = src.blobs[sel], g2 = freeEl("div", "group");
      g2.appendChild(freeEl("h2", "", "Volume " + (sel + 1)));
      function patch(p) { commit(SC.updateBlob(src, sel, p)); }
      function sel2(label, opts, cur, fn) {
        var w = freeEl("label", "", label), s = document.createElement("select");
        Object.keys(opts).forEach(function (k) { var o = freeEl("option", "", opts[k]); o.value = k; s.appendChild(o); });
        s.value = cur; s.disabled = lock; s.addEventListener("change", function () { fn(s.value); }); w.appendChild(s); return w;
      }
      var r0 = freeEl("div", "fnum");
      r0.appendChild(sel2("Forma", SC.TYPES, b.t, function (v) { patch({ t: v }); }));
      r0.appendChild(sel2("Operação", SC.OPS, b.op, function (v) { patch({ op: v }); }));
      r0.appendChild(freeNumField("Suavidade", b.k, 0.01, 0, SC.LIMITS.kMax, function (v) { patch({ k: v }); }));
      g2.appendChild(r0);
      function vec3Row(title, key) {
        var rr = freeEl("div", "fnum"); rr.appendChild(freeEl("span", "hint", title));
        g2.appendChild(rr);
        var r1 = freeEl("div", "fnum");
        ["X", "Y", "Z"].forEach(function (ax, ix) {
          r1.appendChild(freeNumField(ax, b[key][ix], key === "rot" ? 5 : 0.01, undefined, undefined, function (v) { var a = b[key].slice(); a[ix] = v; var p = {}; p[key] = a; patch(p); }));
        });
        g2.appendChild(r1);
      }
      vec3Row(b.t === "cap" ? "Ponto A (m)" : "Centro (m)", "a");
      if (b.t === "cap") {
        vec3Row("Ponto B (m)", "b");
        var rc = freeEl("div", "fnum");
        rc.appendChild(freeNumField("Raio em A", b.ra, 0.005, SC.LIMITS.radMin, SC.LIMITS.radMax, function (v) { patch({ ra: v }); }));
        rc.appendChild(freeNumField("Raio em B", b.rb, 0.005, SC.LIMITS.radMin, SC.LIMITS.radMax, function (v) { patch({ rb: v }); }));
        g2.appendChild(rc);
      } else {
        vec3Row(b.t === "box" ? "Meia-medida X, Y, Z (m)" : "Raios X, Y, Z (m)", "r");
        vec3Row("Rotação (graus)", "rot");
        if (b.t === "box") g2.appendChild(freeNumField("Arredondamento", b.rd, 0.01, 0, SC.LIMITS.radMax, function (v) { patch({ rd: v }); }));
      }
      var act = freeEl("div", "actions");
      [["Duplicar volume", function () { var nx = SC.duplicateBlob(src, sel); if (nx.blobs.length > src.blobs.length) freeSculptSel = { i: nx.blobs.length - 1, p: "a" }; commit(nx); }],
       ["Espelhar volume", function () { var m = SC.mirrored(b); var nx = SC.addBlob(src, m); if (nx.blobs.length > src.blobs.length) freeSculptSel = { i: nx.blobs.length - 1, p: "a" }; commit(nx); }],
       ["Excluir volume", function () { if (src.blobs.length <= 1) { toast("A escultura precisa de pelo menos um volume."); return; } freeSculptSel = null; commit(SC.removeBlob(src, sel)); }],
       ["Mover a peça inteira", function () { freeSculptSelect(null); }]].forEach(function (a) {
        var bt = freeEl("button", "btn", a[0]); bt.type = "button"; bt.disabled = lock && a[0] !== "Mover a peça inteira";
        bt.addEventListener("click", a[1]); act.appendChild(bt);
      });
      g2.appendChild(act);
      box.appendChild(g2);
    }
  }
  function freeBindSculpt() {
    var SC = FR.sculpt;
    Object.keys(SC.TEMPLATES).forEach(function (k) {
      var b = freeEl("button", "chip", SC.TEMPLATES[k].label);
      b.type = "button";
      b.addEventListener("click", function () {
        var r = FR.addSculpt(freeDoc, k, [0, 0, 0]);
        freeCommit(r, r.id);
        freeTab("escultura");
      });
      $("f-sculpt-templates").appendChild(b);
    });
  }
