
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
    freeAutoSculpt(r.steps.map(function (st) { return st.id; }));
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
  var freeSculptSel = null /* {i, p} (volume) ou {c, k} (ponto de cadeia) */, freeHandles = null, freeSculptBusy = 0, freeSculptRaf = 0;
  var freeSculptDrag = null /* estado do arrasto em curso */, freeSculptToken = 0, freeHandlesSig = "";
  function freeIsChainSel(sel) { return !!sel && sel.c !== undefined; }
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
  // só as alças reais são clicáveis: linhas e "fantasmas" do espelho não entram na seleção
  function freeSculptHandleMeshes() { return freeHandles && freeHandles.visible ? freeHandles.children.filter(function (h) { return h.userData.sculptHandle; }) : []; }
  function freeSculptHandleOf(sel) {
    var found = null;
    if (!freeHandles || !sel) return null;
    freeHandles.children.forEach(function (h) {
      var d = h.userData.sculptHandle;
      if (!d) return;
      if (freeIsChainSel(sel) ? (d.c === sel.c && d.k === sel.k) : (d.i === sel.i && d.p === sel.p)) found = h;
    });
    return found;
  }
  function freeSculptClearHandles() {
    if (!freeHandles) return;
    freeHandles.children.slice().forEach(function (h) {
      freeHandles.remove(h);
      try { h.geometry.dispose(); h.material.dispose(); } catch (e) { /* ok */ }
    });
  }
  function freeSculptRebuildHandles() {
    if (!freeHandles) {
      freeHandles = new T.Group();
      freeHandles.name = "alcas-escultura";
      freeHandles.userData.placeholder = true;
      freeHandles.matrixAutoUpdate = false;
      scene.add(freeHandles);
    }
    var inst = freeSculptInst();
    var visible = !!(freeOn && inst && inst.visible && !inst.locked);
    // assinatura: se nada que afeta as alças mudou, não destrói e recria tudo (antes eram até 3 reconstruções por edição)
    var sig = visible ? JSON.stringify([inst.id, inst.source, freeSculptSel]) : "off";
    freeHandles.visible = visible;
    if (sig === freeHandlesSig && (freeHandles.children.length || !visible)) { freeSculptSyncMatrix(); return; }
    freeHandlesSig = sig;
    freeSculptClearHandles();
    if (!inst || !visible) return;
    var ext = 0.6, bl = inst.source.blobs, chs = inst.source.chains || [], mirror = !!inst.source.mirror;
    bl.forEach(function (b) { ext = Math.max(ext, Math.abs(b.a[0]) * 2, Math.abs(b.a[1]), Math.abs(b.a[2]) * 2); });
    chs.forEach(function (c) { c.pts.forEach(function (q) { ext = Math.max(ext, Math.abs(q.p[0]) * 2, Math.abs(q.p[1]), Math.abs(q.p[2]) * 2); }); });
    var rad = Math.max(0.018, ext * 0.022);
    function ghost(pos, tag) {
      var g = new T.Mesh(new T.SphereGeometry(rad * 0.7, 8, 6), new T.MeshBasicMaterial({ color: 0x9aa4b0, depthTest: false, transparent: true, opacity: 0.35 }));
      g.renderOrder = 38; g.position.set(-pos[0], pos[1], pos[2]);
      g.userData.sculptGhost = tag; g.userData.placeholder = true;
      freeHandles.add(g);
    }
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
        if (mirror) ghost(b[p], { i: i, p: p });
      });
    });
    chs.forEach(function (c, ci) {
      // linha ligando os pontos (a "espinha" da cadeia)
      var arr = new Float32Array(c.pts.length * 3);
      c.pts.forEach(function (q, k) { arr[k * 3] = q.p[0]; arr[k * 3 + 1] = q.p[1]; arr[k * 3 + 2] = q.p[2]; });
      var lg = new T.BufferGeometry();
      lg.setAttribute("position", new T.BufferAttribute(arr, 3));
      var ln = new T.Line(lg, new T.LineBasicMaterial({ color: c.op === "sub" ? 0xff5a5a : 0xffd27a, depthTest: false, transparent: true, opacity: 0.8 }));
      ln.renderOrder = 39; ln.frustumCulled = false;
      ln.userData.sculptLine = ci; ln.userData.placeholder = true;
      freeHandles.add(ln);
      c.pts.forEach(function (q, k) {
        var sel = freeSculptSel && freeSculptSel.c === ci && freeSculptSel.k === k;
        // travado = caixa roxa (âncora); livre = esfera; selecionado = ciano
        var col = sel ? 0x4fd8ff : q.lock ? 0xb066ff : c.op === "sub" ? 0xff5a5a : 0xffb020;
        var geo = q.lock ? new T.BoxGeometry(rad * 1.6, rad * 1.6, rad * 1.6) : new T.SphereGeometry(rad * (sel ? 1.35 : k === 0 ? 1.15 : 0.9), 10, 8);
        var h = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 }));
        h.renderOrder = 41;
        h.position.set(q.p[0], q.p[1], q.p[2]);
        h.userData.sculptHandle = { c: ci, k: k };
        h.userData.placeholder = true;
        freeHandles.add(h);
        if (mirror) ghost(q.p, { c: ci, k: k });
      });
    });
    freeSculptSyncMatrix();
  }
  /* durante o arrasto de uma cadeia: reposiciona as outras alças e a linha, sem recriar nada */
  function freeSculptUpdateHandles(src, skip) {
    if (!freeHandles) return;
    freeHandles.children.forEach(function (h) {
      var d = h.userData.sculptHandle, g = h.userData.sculptGhost, ln = h.userData.sculptLine, c;
      if (d && d.c !== undefined && h !== skip) { c = src.chains[d.c]; if (c && c.pts[d.k]) h.position.set(c.pts[d.k].p[0], c.pts[d.k].p[1], c.pts[d.k].p[2]); }
      else if (g && g.c !== undefined) { c = src.chains[g.c]; if (c && c.pts[g.k]) h.position.set(-c.pts[g.k].p[0], c.pts[g.k].p[1], c.pts[g.k].p[2]); }
      else if (ln !== undefined) {
        c = src.chains[ln];
        var attr = c && h.geometry && h.geometry.getAttribute ? h.geometry.getAttribute("position") : null;
        if (attr && attr.array && attr.array.length === c.pts.length * 3) {
          c.pts.forEach(function (q, k) { attr.array[k * 3] = q.p[0]; attr.array[k * 3 + 1] = q.p[1]; attr.array[k * 3 + 2] = q.p[2]; });
          attr.needsUpdate = true;
        }
      }
    });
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
    else if (freeSculptSel) {
      var sl = freeSculptSel;
      if (freeIsChainSel(sl) ? !(inst.source.chains[sl.c] && inst.source.chains[sl.c].pts[sl.k]) : sl.i >= inst.source.blobs.length) freeSculptSel = null;
    }
    freeSculptRebuildHandles();
  }
  function freeSculptSelect(sel) {
    freeSculptSel = sel ? Object.assign({}, sel) : null;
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
  // ponto selecionado no palco, na forma usada pelos vínculos ({b} volume, {c,k} ponto de cadeia)
  function freeSelRef(sel) { if (!sel) return null; if (sel.i !== undefined) return { b: sel.i }; if (sel.c !== undefined) return { c: sel.c, k: sel.k }; return null; }
  // toda alteração passa pelos vínculos: o ponto que o usuário mexe é o da seleção (ou o informado)
  function freeSculptCommit(inst, src, ref) {
    var fixed = FR.sculpt.linkResolve(src, ref === undefined ? freeSelRef(freeSculptSel) : ref);
    return freeCommit(FR.update(freeDoc, inst.id, { sculpt: fixed }));
  }
  /* ---- arrasto: estado próprio, com número de série; nada de fechar sobre instância/alça antigas ---- */
  function freeSculptDragBegin() {
    var inst = freeSculptInst();
    if (!inst || !freeSculptSel) { freeSculptDrag = null; return; }
    freeSculptDrag = { id: inst.id, sel: Object.assign({}, freeSculptSel), start: FR.sculpt.clean(inst.source), cur: null, src: null, token: ++freeSculptToken };
  }
  /* cadeia: quadro a quadro, a partir do último estado resolvido (contínuo); rotação/raio: sempre do estado inicial */
  function freeSculptChainFromHandle(d, h) {
    var SC = FR.sculpt, ci = d.sel.c, k = d.sel.k, q = h.quaternion, s = h.scale, next;
    if (freeTool === "rotate" && q && isFinite(q.w)) next = SC.rotateChainPoint(d.start, ci, k, [q.x, q.y, q.z, q.w]);
    else if (freeTool === "scale" && s) next = SC.setChainPointRadius(d.start, ci, k, d.start.chains[ci].pts[k].r * (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3);
    else {
      next = SC.moveChainPoint(d.cur || d.start, ci, k, [h.position.x, h.position.y, h.position.z]);
      d.cur = next;
      var p = next.chains[ci].pts[k].p;
      h.position.set(p[0], p[1], p[2]);   // o gizmo acompanha o ponto quando a trava/alcance o limita
    }
    return next;
  }
  function freeSculptDragLive() {
    if (!freeSculptDrag) freeSculptDragBegin();
    var d = freeSculptDrag, inst = freeSculptInst(), h = d ? freeSculptHandleOf(d.sel) : null;
    if (!d || !inst || !h || inst.id !== d.id) return;
    var src;
    if (freeIsChainSel(d.sel)) { src = freeSculptChainFromHandle(d, h); freeSculptUpdateHandles(src, h); }
    else src = freeSculptFromHandle(inst, h);
    src = FR.sculpt.linkResolve(src, freeSelRef(d.sel));
    d.src = src;
    if (freeSculptRaf) return;
    var tok = d.token;
    freeSculptRaf = requestAnimationFrame(function () {
      freeSculptRaf = 0;
      var dd = freeSculptDrag, i2 = freeSculptInst();
      if (!dd || dd.token !== tok || !dd.src || !i2 || i2.id !== dd.id) return;   // arrasto já terminou ou mudou: descarta
      if (freeSculptBusy > 90 && Math.random() < 0.5) return;   // malha pesada: pula quadros para manter o gizmo fluido
      freeSculptPreview(i2, dd.src);
    });
  }
  /* soltar: cancela qualquer prévia pendente (antes ela podia sobrescrever a malha final com uma versão velha) e confirma um comando */
  function freeSculptDragEnd() {
    var d = freeSculptDrag;
    freeSculptDrag = null;
    freeSculptToken++;
    if (freeSculptRaf) { (typeof cancelAnimationFrame === "function" && cancelAnimationFrame(freeSculptRaf)); freeSculptRaf = 0; }
    var inst = freeSculptInst();
    if (!d || !inst || inst.id !== d.id) return false;
    if (d.src) freeSculptCommit(inst, d.src, freeSelRef(d.sel));
    return true;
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

  /* ---------- malha editável para peças prontas ----------
     Formas básicas, opções do catálogo e arquivos GLB viram um volume "vol" dentro da escultura: o mesmo motor (somar,
     subtrair, espelhar, escalar, cadeias, ruído) passa a valer para eles. A conversão troca a fonte SÓ desta instância;
     a biblioteca (lista de peças, catálogo, arquivos) e as outras cópias do mesmo modelo continuam como estavam. */
  var FREE_DETAIL = { baixo: 24, medio: 36, alto: 48 };
  function freeAutoOn() { return store("forja.autoesculpir") === "1"; }
  function freeDetailKey() { var k = store("forja.detalhemalha"); return FREE_DETAIL[k] ? k : "medio"; }
  function freeConvertible(inst) { return !!inst && inst.source.type !== "sculpt" && inst.source.type !== "group"; }
  function freeConvertSculpt(id, quiet) {
    var inst = FR.find(freeDoc, id), obj = freeObjs[id];
    if (!inst || !obj) return false;
    if (inst.source.type === "sculpt") { toast("Esta peça já é uma malha editável."); return false; }
    if (inst.source.type === "group") { toast("Um grupo não tem malha própria: selecione uma peça dentro dele."); return false; }
    if (inst.locked) { toast("A peça está bloqueada: destrave para converter."); return false; }
    if (obj.missing) { toast("O arquivo desta peça não está carregado: envie o .glb de novo em Minhas peças."); return false; }
    var keep = visualStyle, swapped = false, col, res;
    if (keep === "ps2") { visualStyle = "modern"; freeBuildVisual(inst, obj); swapped = true; }   // converte a forma completa, não a versão simplificada do PS2
    try {
      col = FR.sculpt.collectTriangles(obj.visual);
      res = col.tri.length ? FR.sculpt.fromTriangles(col.tri, { cells: FREE_DETAIL[freeDetailKey()] }) : { error: "Esta peça não tem malha visível para converter." };
    } catch (e) { res = { error: "Não consegui converter esta peça: " + (e && e.message ? e.message : "erro") }; }
    if (swapped) { visualStyle = keep; freeBuildVisual(inst, obj); }
    if (res.error) { toast(res.error); return false; }
    var ok = freeCommit(FR.update(freeDoc, id, { toSculpt: { src: res.src, color: col.color } }), id);
    if (ok && !quiet) toast("Malha editável criada. Desfazer volta à peça original. Cores de partes diferentes viram uma só (a dominante).");
    return ok;
  }
  function freeConvertCopy(id) {
    var inst = FR.find(freeDoc, id);
    if (!freeConvertible(inst)) { toast(inst && inst.source.type === "sculpt" ? "Esta peça já é uma malha editável." : "Selecione uma peça (não um grupo)."); return false; }
    var r = FR.duplicate(freeDoc, id);
    if (!freeCommit(r, r.id)) return false;
    if (!freeConvertSculpt(r.id, true)) return false;
    toast("Cópia convertida em malha editável; a peça original continua na cena.");
    return true;
  }
  /* peças recém-adicionadas: converte já na entrada, se a opção estiver ligada (cada uma vira um passo desfazível) */
  function freeAutoSculpt(ids) {
    if (!freeAutoOn()) return;
    var n = 0;
    (ids || []).forEach(function (id) { var i = FR.find(freeDoc, id); if (freeConvertible(i) && freeConvertSculpt(id, true)) n++; });
    if (n) toast(n === 1 ? "Peça adicionada como malha editável: use a aba Escultura." : n + " peças adicionadas como malha editável: use a aba Escultura.");
  }
  function freeEditMesh() {
    var inst = freeSel ? FR.find(freeDoc, freeSel) : null;
    if (!inst) return;
    if (inst.source.type === "group") { toast("Um grupo não tem malha própria: selecione uma peça dentro dele."); return; }
    if (inst.source.type === "sculpt" || freeConvertSculpt(freeSel)) freeTab("escultura");
  }
  function freeRenderConvert(inst) {
    var cv = $("f-sculpt-convert");
    cv.textContent = "";
    cv.hidden = !freeConvertible(inst);
    if (cv.hidden) return;
    var g = freeEl("div", "group"), lock = inst.locked;
    g.appendChild(freeEl("h2", "", "Converter em malha editável"));
    g.appendChild(freeEl("p", "hint", "“" + inst.name + "” ainda é uma peça pronta. Convertida, ela passa a ser uma escultura: mova, gire e escale o volume, some e subtraia outros volumes, ponha tentáculos, espelhe e aplique ruído, como em qualquer escultura. Só esta peça muda; a lista de peças e as outras cópias continuam intactas, e Desfazer devolve a original."));
    var w = freeEl("label", "", "Detalhe da malha"), sel = document.createElement("select");
    [["baixo", "Baixo (leve)"], ["medio", "Médio"], ["alto", "Alto (pesado)"]].forEach(function (o) { var op = freeEl("option", "", o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.value = freeDetailKey();
    sel.addEventListener("change", function () { store("forja.detalhemalha", sel.value); });
    w.appendChild(sel); g.appendChild(w);
    var act = freeEl("div", "actions");
    [["Converter esta peça", function () { if (freeConvertSculpt(inst.id)) freeTab("escultura"); }],
     ["Converter uma cópia (mantém a original)", function () { if (freeConvertCopy(inst.id)) freeTab("escultura"); }]].forEach(function (a) {
      var b = freeEl("button", "btn", a[0]); b.type = "button"; b.disabled = lock; b.addEventListener("click", a[1]); act.appendChild(b);
    });
    g.appendChild(act);
    g.appendChild(freeEl("p", "hint", "A malha vira um volume de distâncias com resolução limitada: cantos muito vivos ficam levemente arredondados, a superfície fica cerca de 1% maior, e as cores de partes diferentes viram uma só (a dominante, que você pode trocar em Propriedades)."));
    cv.appendChild(g);
  }
  function freeRenderSculpt() {
    var inst = freeSculptInst(), box = $("f-sculpt-edit");
    freeRenderConvert(freeSel ? FR.find(freeDoc, freeSel) : null);
    $("f-sculpt-none").hidden = !!inst || !$("f-sculpt-convert").hidden;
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
    function addCh(dir, len, r0, r1, segs, bend) {
      var p = at(), n0 = src.chains.length, nx = SC.addChainCurve(src, p, dir, len, r0, r1, segs, bend);
      if (nx.chains.length > n0) { freeSculptSel = { c: n0, k: nx.chains[n0].pts.length - 1 }; commit(nx); } else toast("Limite de " + SC.LIMITS.chains + " cadeias.");
    }
    chip("+ Tentáculo", "Cadeia articulada: mover um ponto arrasta os vizinhos; trave pontos para fixá-los", function () { addCh([0.3, -1, 0.2], 0.9, 0.1, 0.015, 5, 50); });
    chip("+ Chifre", "Cadeia curta e pontuda apontando para cima", function () { addCh([0.1, 1, 0.1], 0.35, 0.05, 0.005, 3, 35); });
    add.appendChild(chips);
    add.appendChild(freeEl("p", "hint", src.blobs.length + " de " + SC.LIMITS.blobs + " volumes · " + src.chains.length + " de " + SC.LIMITS.chains + " cadeias. Toque numa alça laranja (soma) ou vermelha (subtrai) no palco para editar aquele volume. Cadeias: alça esfera = ponto livre (segue o arrasto); caixa roxa = ponto travado (âncora fixa)."));
    box.appendChild(add);
    // ---- lista
    var list = freeEl("div", "group"); list.appendChild(freeEl("h2", "", "Volumes"));
    var ul = freeEl("ul", ""); ul.id = "f-blob-list";
    src.blobs.forEach(function (b, i) {
      var li = document.createElement("li"), btn = freeEl("button", "slot");
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(!!(freeSculptSel && freeSculptSel.i === i)));
      btn.appendChild(freeEl("strong", "", (i + 1) + " · " + (b.t === "vol" ? "Malha convertida" : SC.TYPES[b.t])));
      btn.appendChild(freeEl("span", "", (b.op === "sub" ? "subtrai" : "soma") + " · (" + b.a.map(function (v) { return Math.round(v * 100) / 100; }).join(", ") + ")"));
      btn.addEventListener("click", function () { freeSculptSelect({ i: i, p: "a" }); });
      li.appendChild(btn); ul.appendChild(li);
    });
    src.chains.forEach(function (c, ci) {
      var li = document.createElement("li"), btn = freeEl("button", "slot");
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(!!(freeSculptSel && freeSculptSel.c === ci)));
      btn.appendChild(freeEl("strong", "", "Cadeia " + (ci + 1) + " · " + c.pts.length + " pontos"));
      btn.appendChild(freeEl("span", "", (c.op === "sub" ? "subtrai" : "soma") + " · " + c.pts.filter(function (q) { return q.lock; }).length + " travado(s)" + (c.free ? " · esticar" : "")));
      btn.addEventListener("click", function () { freeSculptSelect({ c: ci, k: freeSculptSel && freeSculptSel.c === ci ? freeSculptSel.k : 0 }); });
      li.appendChild(btn); ul.appendChild(li);
    });
    list.appendChild(ul);
    box.appendChild(list);
    if (freeIsChainSel(freeSculptSel) && src.chains[freeSculptSel.c]) { freeRenderChain(box, inst, src, commit); return; }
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
      if (b.t === "vol") {
        r0.appendChild(freeEl("p", "hint", "Malha convertida de uma peça pronta. Escala 1 = tamanho original."));
        var np = FR.sculpt.volPoints(src, sel) || [0, 0, 0], big = Math.max(np[0], np[1], np[2]);
        r0.appendChild(freeEl("p", "hint", "Pontos da malha: " + np.join(" × ") + ". Menos pontos deixam a peça leve, mas perdem detalhe. Mais pontos só deixam a superfície com grade mais fina: o detalhe perdido na conversão não volta."));
        var pw = freeEl("label", "", "Pontos (no maior eixo)"), ps = document.createElement("select");
        [[24, "Baixo (24)"], [36, "Médio (36)"], [48, "Alto (48)"]].forEach(function (o) { var op = document.createElement("option"); op.value = String(o[0]); op.textContent = o[1]; if (o[0] === big) op.selected = true; ps.appendChild(op); });
        ps.value = String(big);
        pw.appendChild(ps); r0.appendChild(pw);
        var pb = freeEl("button", "btn", "Aplicar pontos"); pb.type = "button"; pb.disabled = inst.locked;
        pb.addEventListener("click", function () {
          var r = FR.sculpt.volRedetail(src, sel, Number(ps.value));
          if (r.error) { toast(r.error); return; }
          commit(r);
          toast("Malha com " + Number(ps.value) + " pontos no maior eixo.");
        });
        r0.appendChild(pb);
      }
      else r0.appendChild(sel2("Forma", SC.TYPES, b.t, function (v) { patch({ t: v }); }));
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
        vec3Row(b.t === "vol" ? "Escala X, Y, Z (1 = original)" : b.t === "box" ? "Meia-medida X, Y, Z (m)" : "Raios X, Y, Z (m)", "r");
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
      freeRenderLinks(box, inst, src, { b: sel }, commit);
    }
  }
  /* painel da cadeia selecionada: pontos, trava, raio, inserir/remover */
  function freeRenderChain(box, inst, src, commit) {
    var SC = FR.sculpt, ci = freeSculptSel.c, c = src.chains[ci], k = Math.min(freeSculptSel.k, c.pts.length - 1), q = c.pts[k], lock = inst.locked;
    var g = freeEl("div", "group");
    g.appendChild(freeEl("h2", "", "Cadeia " + (ci + 1)));
    var r0 = freeEl("div", "fnum");
    var ow = freeEl("label", "", "Operação"), os = document.createElement("select");
    Object.keys(SC.OPS).forEach(function (o) { var op = freeEl("option", "", SC.OPS[o]); op.value = o; os.appendChild(op); });
    os.value = c.op; os.disabled = lock; os.addEventListener("change", function () { commit(SC.updateChain(src, ci, { op: os.value })); });
    ow.appendChild(os); r0.appendChild(ow);
    r0.appendChild(freeNumField("Suavidade", c.k, 0.01, 0, SC.LIMITS.kMax, function (v) { commit(SC.updateChain(src, ci, { k: v })); }));
    g.appendChild(r0);
    var fl = freeEl("label", ""), fc = document.createElement("input");
    fc.type = "checkbox"; fc.checked = !!c.free; fc.disabled = lock; fc.className = "f-chain-free";
    fc.addEventListener("change", function () { commit(SC.updateChain(src, ci, { free: fc.checked })); });
    fl.appendChild(fc); fl.appendChild(freeEl("span", "", " Esticar (mexe só no ponto, sem arrastar os vizinhos)"));
    g.appendChild(fl);
    var pr = freeEl("div", "chips");
    c.pts.forEach(function (pt, i) {
      var b = freeEl("button", "chip", (pt.lock ? "🔒 " : "") + (i + 1)); b.type = "button";
      b.setAttribute("aria-pressed", String(i === k));
      b.title = i === 0 ? "Base" : i === c.pts.length - 1 ? "Ponta" : "Ponto " + (i + 1);
      b.addEventListener("click", function () { freeSculptSelect({ c: ci, k: i }); });
      pr.appendChild(b);
    });
    g.appendChild(pr);
    g.appendChild(freeEl("span", "hint", "Ponto " + (k + 1) + (k === 0 ? " (base)" : k === c.pts.length - 1 ? " (ponta)" : "") + (q.lock ? " · travado: fica fixo como âncora" : " · livre: segue o arrasto dos vizinhos")));
    var r1 = freeEl("div", "fnum");
    ["X", "Y", "Z"].forEach(function (ax, ix) {
      r1.appendChild(freeNumField(ax, q.p[ix], 0.01, undefined, undefined, function (v) { var t = q.p.slice(); t[ix] = v; commit(SC.moveChainPoint(src, ci, k, t)); }));
    });
    g.appendChild(r1);
    var r2 = freeEl("div", "fnum");
    r2.appendChild(freeNumField("Raio", q.r, 0.005, SC.LIMITS.radMin, SC.LIMITS.radMax, function (v) { commit(SC.setChainPointRadius(src, ci, k, v)); }));
    g.appendChild(r2);
    var act = freeEl("div", "actions");
    [[q.lock ? "Destravar ponto (L)" : "Travar ponto (L)", function () { commit(SC.setChainLock(src, ci, k, !q.lock)); }],
     ["Destravar todos", function () { var n = src; c.pts.forEach(function (pt, i) { if (pt.lock) n = SC.setChainLock(n, ci, i, false); }); commit(n); }],
     ["Inserir ponto depois", function () { if (k >= c.pts.length - 1) { toast("Selecione um ponto que não seja a ponta."); return; } if (c.pts.length >= SC.LIMITS.chainPtsMax) { toast("Máximo de " + SC.LIMITS.chainPtsMax + " pontos."); return; } commit(SC.insertChainPoint(src, ci, k)); }],
     ["Remover ponto", function () { if (c.pts.length <= SC.LIMITS.chainPtsMin) { toast("A cadeia precisa de pelo menos " + SC.LIMITS.chainPtsMin + " pontos."); return; } freeSculptSel = { c: ci, k: Math.max(0, k - 1) }; commit(SC.removeChainPoint(src, ci, k)); }],
     ["Excluir cadeia", function () { freeSculptSel = null; commit(SC.removeChain(src, ci)); }],
     ["Mover a peça inteira", function () { freeSculptSelect(null); }]].forEach(function (a) {
      var bt = freeEl("button", "btn", a[0]); bt.type = "button"; bt.disabled = lock && a[0] !== "Mover a peça inteira";
      bt.addEventListener("click", a[1]); act.appendChild(bt);
    });
    g.appendChild(act);
    g.appendChild(freeEl("p", "hint", "Mover (W): o ponto arrasta os vizinhos em cadeia, mantendo as distâncias. Girar (E): o trecho depois do ponto gira junto, como uma articulação. Escalar (R): muda o raio do ponto. Travar (L) deixa o ponto como âncora até destravar."));
    box.appendChild(g);
    freeRenderLinks(box, inst, src, { c: ci, k: k }, commit);
  }
  /* vínculos: o ponto selecionado passa a seguir o destino. Juntar mantém a distância atual; Travar encaixa no destino. */
  function freeRenderLinks(box, inst, src, ref, commit) {
    var SC = FR.sculpt, lock = inst.locked, g = freeEl("div", "group");
    g.appendChild(freeEl("h2", "", "Ligações"));
    g.appendChild(freeEl("p", "hint", "Ligue este ponto a outro para que eles andem juntos. Quando o destino mexer, este ponto segue. Quando você mexer neste ponto, a distância guardada muda."));
    var parent = SC.parentOf(src.links, ref);
    if (parent) g.appendChild(freeEl("p", "hint", "Este ponto segue " + SC.refLabel(parent.p) + ". Desfaça a ligação para ligá-lo a outro ponto."));
    var cands = SC.linkableRefs(src).filter(function (o) { return !SC.sameRef(o.ref, ref); });
    if (cands.length && !parent) {
      var w = freeEl("label", "", "Ligar a");
      var sel = document.createElement("select");
      cands.forEach(function (o, i) { var op = document.createElement("option"); op.value = String(i); op.textContent = o.label; sel.appendChild(op); });
      w.appendChild(sel); g.appendChild(w);
      var act = freeEl("div", "actions");
      [["Juntar (mantém a distância)", "junta"], ["Travar (encaixa no destino)", "trava"]].forEach(function (a) {
        var b = freeEl("button", "btn", a[0]); b.type = "button"; b.disabled = lock;
        b.addEventListener("click", function () {
          var dest = cands[Number(sel.value)];
          if (!dest) return;
          var next = SC.addLink(src, dest.ref, ref, a[1]);
          if (next.links.length === src.links.length) { toast("Não dá para ligar: o destino já segue este ponto (ciclo) ou o limite de ligações foi atingido."); return; }
          commit(next, ref);
          toast(a[1] === "trava" ? "Ponto encaixado e travado no destino." : "Pontos juntos: eles se movem como uma peça só.");
        });
        act.appendChild(b);
      });
      var mb = freeEl("button", "btn", "Mesclar (vira um ponto só)"); mb.type = "button"; mb.disabled = lock;
      mb.addEventListener("click", function () {
        var dest = cands[Number(sel.value)];
        if (!dest) return;
        var next = SC.mergePoints(src, ref, dest.ref);
        if (next.error) { toast(next.error); return; }
        var nr = SC.mergedRef(ref, dest.ref);
        freeSculptSel = { c: nr.c, k: nr.k };
        commit(next, null);
        toast("Pontos mesclados: o destino ficou no lugar dele e o outro sumiu.");
      });
      act.appendChild(mb);
      g.appendChild(act);
    }
    var mine = src.links.map(function (l, i) { return { l: l, i: i }; }).filter(function (o) { return SC.sameRef(o.l.c, ref) || SC.sameRef(o.l.p, ref); });
    if (!mine.length) g.appendChild(freeEl("span", "hint", "Nenhuma ligação neste ponto."));
    mine.forEach(function (o) {
      var row = freeEl("div", "actions"), other = SC.sameRef(o.l.c, ref) ? o.l.p : o.l.c, dist = Math.sqrt(o.l.off[0] * o.l.off[0] + o.l.off[1] * o.l.off[1] + o.l.off[2] * o.l.off[2]);
      row.appendChild(freeEl("span", "", (SC.sameRef(o.l.c, ref) ? "Segue " : "Seguido por ") + SC.refLabel(other) + " · " + dist.toFixed(2) + " m"));
      var un = freeEl("button", "btn", "Desfazer ligação"); un.type = "button"; un.disabled = lock;
      un.addEventListener("click", function () { commit(SC.removeLink(src, o.i), ref); });
      row.appendChild(un); g.appendChild(row);
    });
    box.appendChild(g);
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
