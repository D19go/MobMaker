/* ForjaFree: núcleo puro do Criador Livre. Sem DOM e sem Three.js, para poder ser testado isoladamente.
   A criatura é uma lista de instâncias independentes (id estável, categoria só como metadado, hierarquia opcional).
   Edições geram "mudanças" {id, before, after, index}, que se aplicam e se desfazem sem copiar o documento inteiro. */
(function (root) {
  "use strict";

  var SC = typeof module !== "undefined" && module.exports ? require("./sculpt.js") : root.ForjaSculpt;
  var FORMAT = "forja-creature", VERSION = 2;
  var LIMITS = { instances: 500, pos: 100, rot: 360, scaleMin: 0.001, scaleMax: 100, name: 60 };

  var CATEGORIES = [
    ["head", "Cabeça"], ["torso", "Tronco"], ["arm", "Braço"], ["hand", "Mão"], ["leg", "Perna"], ["foot", "Pé"], ["wing", "Asa"],
    ["tail", "Cauda"], ["tentacle", "Tentáculo"], ["horn", "Chifre"], ["eye", "Olho"], ["mouth", "Boca"], ["shell", "Carapaça"],
    ["spike", "Espinho"], ["accessory", "Acessório"], ["generic", "Genérico"]
  ];
  var CAT_IDS = CATEGORIES.map(function (c) { return c[0]; });

  function P(label, min, max, step, def, int) { return { label: label, min: min, max: max, step: step, def: def, int: !!int }; }
  var PRIMS = {
    caixa: { label: "Caixa", params: { w: P("Largura", 0.02, 6, 0.01, 0.4), h: P("Altura", 0.02, 6, 0.01, 0.4), d: P("Profundidade", 0.02, 6, 0.01, 0.4) } },
    esfera: { label: "Esfera", params: { r: P("Raio", 0.01, 3, 0.01, 0.25), seg: P("Segmentos", 4, 40, 1, 16, true) } },
    cilindro: { label: "Cilindro", params: { rt: P("Raio de cima", 0, 3, 0.01, 0.1), rb: P("Raio de baixo", 0, 3, 0.01, 0.1), h: P("Altura", 0.02, 6, 0.01, 0.6), seg: P("Lados", 3, 40, 1, 14, true) } },
    cone: { label: "Cone", params: { r: P("Raio", 0.01, 3, 0.01, 0.12), h: P("Altura", 0.02, 6, 0.01, 0.4), seg: P("Lados", 3, 40, 1, 12, true) } },
    prisma: { label: "Prisma", params: { r: P("Raio", 0.01, 3, 0.01, 0.2), h: P("Altura", 0.02, 6, 0.01, 0.5), seg: P("Lados", 3, 12, 1, 6, true) } },
    toro: { label: "Toro (anel)", params: { r: P("Raio do anel", 0.03, 3, 0.01, 0.3), tube: P("Espessura", 0.01, 1, 0.01, 0.08), seg: P("Segmentos", 4, 40, 1, 16, true) } },
    plano: { label: "Plano", params: { w: P("Largura", 0.02, 6, 0.01, 0.8), h: P("Altura", 0.02, 6, 0.01, 0.5) } },
    tentaculo: { label: "Tentáculo / chifre / cauda", params: {
      len: P("Comprimento", 0.05, 6, 0.01, 1), r0: P("Raio da base", 0.005, 1, 0.005, 0.1), r1: P("Raio da ponta", 0, 1, 0.005, 0.02),
      bend: P("Curvatura (graus)", -360, 360, 1, 60), seg: P("Lados", 3, 20, 1, 8, true), rings: P("Anéis", 3, 40, 1, 14, true) } }
  };
  var PRIM_IDS = Object.keys(PRIMS);

  var PRESETS = [
    { id: "cabeca", label: "Cabeça", category: "head", prim: "esfera", params: { r: 0.22 }, color: "#8a9a6a" },
    { id: "tronco", label: "Tronco", category: "torso", prim: "esfera", params: { r: 0.35 }, scale: [1, 1.3, 0.8], color: "#7a6a58" },
    { id: "olho", label: "Olho", category: "eye", prim: "esfera", params: { r: 0.05, seg: 12 }, color: "#f2efc8" },
    { id: "boca", label: "Dente", category: "mouth", prim: "cone", params: { r: 0.025, h: 0.12, seg: 6 }, color: "#efe8d0" },
    { id: "braco", label: "Braço", category: "arm", prim: "cilindro", params: { rt: 0.055, rb: 0.07, h: 0.6 }, color: "#8a9a6a" },
    { id: "perna", label: "Perna", category: "leg", prim: "cilindro", params: { rt: 0.08, rb: 0.1, h: 0.8 }, color: "#8a9a6a" },
    { id: "mao", label: "Mão", category: "hand", prim: "esfera", params: { r: 0.07, seg: 10 }, color: "#8a9a6a" },
    { id: "pe", label: "Pé", category: "foot", prim: "caixa", params: { w: 0.14, h: 0.07, d: 0.26 }, color: "#6e6e5c" },
    { id: "tentaculo", label: "Tentáculo", category: "tentacle", prim: "tentaculo", params: { len: 1, r0: 0.09, r1: 0.015, bend: 80 }, color: "#a05a8a" },
    { id: "chifre", label: "Chifre", category: "horn", prim: "tentaculo", params: { len: 0.4, r0: 0.06, r1: 0, bend: 40, rings: 8 }, color: "#e6dcc0" },
    { id: "cauda", label: "Cauda", category: "tail", prim: "tentaculo", params: { len: 1.2, r0: 0.12, r1: 0.02, bend: 30 }, color: "#8a9a6a" },
    { id: "espinho", label: "Espinho", category: "spike", prim: "cone", params: { r: 0.05, h: 0.3, seg: 6 }, color: "#d8d0b0" },
    { id: "placa", label: "Placa / carapaça", category: "shell", prim: "caixa", params: { w: 0.3, h: 0.3, d: 0.04 }, color: "#5a6a5a" },
    { id: "asa", label: "Asa (membrana)", category: "wing", prim: "plano", params: { w: 1, h: 0.6 }, color: "#6a3a4a", double: true }
  ];

  // ---------- utilidades ----------
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function num(v, lo, hi, def) { v = parseFloat(v); if (!isFinite(v)) return def; return Math.min(hi, Math.max(lo, v)); }
  function rd(v) { return Math.round(v * 10000) / 10000; }
  function vec3(a, lo, hi, def) {
    var o = [], i;
    for (i = 0; i < 3; i++) o.push(rd(num(Array.isArray(a) ? a[i] : undefined, lo, hi, def[i])));
    return o;
  }
  function scale3(a) {
    var o = [], i, v;
    for (i = 0; i < 3; i++) {
      v = parseFloat(Array.isArray(a) ? a[i] : undefined);
      if (!isFinite(v) || v === 0) v = 1;
      var s = v < 0 ? -1 : 1, m = Math.min(LIMITS.scaleMax, Math.max(LIMITS.scaleMin, Math.abs(v)));
      o.push(rd(s * m));
    }
    return o;
  }
  var HEX = /^#[0-9a-fA-F]{6}$/, SLUG = /^[a-z0-9_-]{1,40}$/;
  function cleanName(n, fallback) {
    n = typeof n === "string" ? n.trim().slice(0, LIMITS.name) : "";
    return n || fallback;
  }
  function cleanParams(prim, params) {
    var spec = PRIMS[prim].params, out = {};
    Object.keys(spec).forEach(function (k) {
      var s = spec[k], v = num(params && params[k], s.min, s.max, s.def);
      out[k] = s.int ? Math.round(v) : rd(v);
    });
    return out;
  }
  function cleanSource(src) {
    if (src && src.type === "primitive" && PRIMS[src.prim]) return { type: "primitive", prim: src.prim, params: cleanParams(src.prim, src.params) };
    if (src && src.type === "group") return { type: "group" };
    if (src && src.type === "file" && typeof src.assetId === "string" && src.assetId) return { type: "file", assetId: src.assetId.slice(0, 120) };
    if (src && src.type === "sculpt" && SC) return SC.clean(src);
    // peça do catálogo do criador de personagem (cabeça, tronco, roupa, arma…): só a referência é guardada
    if (src && src.type === "catalog" && SLUG.test(src.slot || "") && SLUG.test(src.id || ""))
      return { type: "catalog", slot: src.slot, id: src.id, side: src.side === "L" || src.side === "R" ? src.side : "C", base: SLUG.test(src.base || "") ? src.base : "humano" };
    return null;
  }

  // ---------- documento ----------
  function newDoc(name) {
    return { format: FORMAT, version: VERSION, name: cleanName(name, "Criatura sem nome"), settings: { style: "modern" }, counter: 0, instances: [] };
  }
  function find(doc, id) {
    for (var i = 0; i < doc.instances.length; i++) if (doc.instances[i].id === id) return doc.instances[i];
    return null;
  }
  function indexOf(doc, id) {
    for (var i = 0; i < doc.instances.length; i++) if (doc.instances[i].id === id) return i;
    return -1;
  }
  function children(doc, id) { return doc.instances.filter(function (x) { return x.parentId === id; }); }
  function descendants(doc, id) {
    var out = [], stack = [id], seen = {};
    while (stack.length) {
      var cur = stack.pop();
      children(doc, cur).forEach(function (c) { if (!seen[c.id]) { seen[c.id] = 1; out.push(c); stack.push(c.id); } });
    }
    return out;
  }
  function isAncestor(doc, maybeAncestor, id) {
    var cur = find(doc, id), guard = 0;
    while (cur && cur.parentId && guard++ < 1000) {
      if (cur.parentId === maybeAncestor) return true;
      cur = find(doc, cur.parentId);
    }
    return false;
  }
  // Lista em ordem de árvore: [{ inst, depth }]
  function tree(doc) {
    var out = [];
    function walk(parentId, depth) {
      doc.instances.forEach(function (x) { if ((x.parentId || null) === parentId) { out.push({ inst: x, depth: depth }); walk(x.id, depth + 1); } });
    }
    walk(null, 0);
    return out;
  }
  // juntas do personagem às quais uma peça pode ser presa (mesma lista de ForjaKeys.JOINTS)
  var JOINT_KEYS = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "armR", "foreR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
  function makeInstance(doc, spec) {
    var src = cleanSource(spec.source) || { type: "primitive", prim: "esfera", params: cleanParams("esfera", {}) };
    var id = "p" + (doc.counter + 1);
    var t = spec.transform || {};
    return {
      id: id, name: cleanName(spec.name, src.type === "primitive" ? PRIMS[src.prim].label : src.type === "group" ? "Grupo" : src.type === "sculpt" ? "Escultura" : src.type === "catalog" ? src.id : "Peça"),
      category: CAT_IDS.indexOf(spec.category) !== -1 ? spec.category : "generic",
      source: src,
      transform: { position: vec3(t.position, -LIMITS.pos, LIMITS.pos, [0, 0, 0]), rotation: vec3(t.rotation, -LIMITS.rot, LIMITS.rot, [0, 0, 0]), scale: scale3(t.scale) },
      color: HEX.test(spec.color || "") ? spec.color.toLowerCase() : null,
      double: !!spec.double,
      parentId: spec.parentId && find(doc, spec.parentId) && JOINT_KEYS.indexOf(spec.joint) === -1 ? spec.parentId : null,
      joint: JOINT_KEYS.indexOf(spec.joint) !== -1 ? spec.joint : null,
      visible: spec.visible !== false, locked: !!spec.locked
    };
  }
  function withChanges(doc, changes, extra) {
    var next = clone(doc);
    if (extra) Object.keys(extra).forEach(function (k) { next[k] = extra[k]; });
    changes.forEach(function (c) {
      var i = indexOf(next, c.id);
      if (c.after === null) { if (i !== -1) next.instances.splice(i, 1); }
      else if (c.before === null) { next.instances.splice(Math.min(c.index, next.instances.length), 0, clone(c.after)); }
      else if (i !== -1) next.instances[i] = clone(c.after);
    });
    return next;
  }
  // Aplica uma lista de mudanças ("do") ou a desfaz ("undo"). Devolve { doc, changes } com as mudanças já na direção aplicada.
  function applyChanges(doc, changes, dir) {
    var list = dir === "undo" ? changes.slice().reverse().map(function (c) { return { id: c.id, before: c.after, after: c.before, index: c.index }; }) : changes;
    return { doc: withChanges(doc, list), changes: list };
  }

  // ---------- comandos (cada um devolve { doc, changes, id? } ou { error }) ----------
  function add(doc, spec) {
    if (doc.instances.length >= LIMITS.instances) return { error: "Limite de " + LIMITS.instances + " peças." };
    var inst = makeInstance(doc, spec);
    var ch = [{ id: inst.id, before: null, after: inst, index: doc.instances.length }];
    return { doc: withChanges(doc, ch, { counter: doc.counter + 1 }), changes: ch, id: inst.id };
  }
  function addPreset(doc, presetId, offset) {
    var pr = PRESETS.filter(function (p) { return p.id === presetId; })[0];
    if (!pr) return { error: "Peça desconhecida." };
    var o = offset || [0, 0, 0];
    return add(doc, { name: pr.label, category: pr.category, source: { type: "primitive", prim: pr.prim, params: pr.params }, color: pr.color, double: pr.double,
      transform: { position: [o[0], o[1], o[2]], scale: pr.scale || [1, 1, 1] } });
  }
  function addPrimitive(doc, prim, offset) {
    if (!PRIMS[prim]) return { error: "Forma desconhecida." };
    var o = offset || [0, 0, 0];
    return add(doc, { name: PRIMS[prim].label, category: "generic", source: { type: "primitive", prim: prim, params: {} }, color: "#9aa4ae", transform: { position: [o[0], o[1], o[2]] } });
  }
  function addSculpt(doc, templateId, offset) {
    if (!SC || !SC.TEMPLATES[templateId]) return { error: "Modelo de escultura desconhecido." };
    var o = offset || [0, 0, 0];
    return add(doc, { name: SC.TEMPLATES[templateId].label.replace(/ \(.*$/, ""), category: "generic", source: SC.TEMPLATES[templateId].src(), color: "#7fa889", transform: { position: [o[0], o[1] + (SC.TEMPLATES[templateId].lift || 0), o[2]] } });
  }
  function addGroup(doc, offset) {
    var o = offset || [0, 0, 0];
    return add(doc, { name: "Grupo", category: "generic", source: { type: "group" }, transform: { position: [o[0], o[1], o[2]] } });
  }
  function remove(doc, id) {
    var root = find(doc, id);
    if (!root) return { error: "Peça inexistente." };
    var ids = [id].concat(descendants(doc, id).map(function (d) { return d.id; }));
    var ch = ids.map(function (x) { return { id: x, before: clone(find(doc, x)), after: null, index: indexOf(doc, x) }; });
    // índices decrescentes: ao desfazer (lista invertida) cada peça volta à sua posição original, de baixo para cima
    ch.sort(function (a, b) { return b.index - a.index; });
    return { doc: withChanges(doc, ch), changes: ch };
  }
  // patch: { name, category, color, visible, locked, double, transform: {position,rotation,scale}, params: {...} }
  function update(doc, id, patch) {
    var cur = find(doc, id);
    if (!cur) return { error: "Peça inexistente." };
    var next = clone(cur);
    if (patch.name !== undefined) next.name = cleanName(patch.name, cur.name);
    if (patch.category !== undefined && CAT_IDS.indexOf(patch.category) !== -1) next.category = patch.category;
    if (patch.color !== undefined) next.color = HEX.test(patch.color || "") ? patch.color.toLowerCase() : null;
    if (patch.visible !== undefined) next.visible = !!patch.visible;
    if (patch.locked !== undefined) next.locked = !!patch.locked;
    if (patch.double !== undefined) next.double = !!patch.double;
    if (patch.transform) {
      var t = patch.transform;
      if (t.position) next.transform.position = vec3(t.position, -LIMITS.pos, LIMITS.pos, cur.transform.position);
      if (t.rotation) next.transform.rotation = vec3(t.rotation, -LIMITS.rot, LIMITS.rot, cur.transform.rotation);
      if (t.scale) next.transform.scale = scale3(t.scale.map(function (v, i) { return parseFloat(v) === 0 ? cur.transform.scale[i] : v; }));
    }
    if (patch.params && cur.source.type === "primitive") {
      var merged = Object.assign({}, cur.source.params, patch.params);
      next.source = { type: "primitive", prim: cur.source.prim, params: cleanParams(cur.source.prim, merged) };
    }
    if (patch.sculpt && cur.source.type === "sculpt" && SC) next.source = SC.clean(patch.sculpt);
    // peça pronta (forma básica, catálogo, arquivo GLB) -> malha editável. Só esta instância muda: a biblioteca e as outras cópias não.
    if (patch.toSculpt && SC && cur.source.type !== "sculpt" && cur.source.type !== "group" && patch.toSculpt.src) {
      next.source = SC.clean(patch.toSculpt.src);
      if (patch.color === undefined && !cur.color && HEX.test(patch.toSculpt.color || "")) next.color = patch.toSculpt.color.toLowerCase();
    }
    if (JSON.stringify(next) === JSON.stringify(cur)) return { doc: doc, changes: [] };
    var ch = [{ id: id, before: clone(cur), after: next, index: indexOf(doc, id) }];
    return { doc: withChanges(doc, ch), changes: ch };
  }
  function reparent(doc, id, parentId) {
    var cur = find(doc, id);
    if (!cur) return { error: "Peça inexistente." };
    parentId = parentId || null;
    if (parentId) {
      if (!find(doc, parentId)) return { error: "Pai inexistente." };
      if (parentId === id || isAncestor(doc, id, parentId)) return { error: "Uma peça não pode ser filha de si mesma nem de uma descendente." };
    }
    if (cur.joint && parentId) return { error: "Peça presa a uma junta: solte-a antes de mudar o pai." };
    if ((cur.parentId || null) === parentId) return { doc: doc, changes: [] };
    var next = clone(cur); next.parentId = parentId;
    var ch = [{ id: id, before: clone(cur), after: next, index: indexOf(doc, id) }];
    return { doc: withChanges(doc, ch), changes: ch };
  }
  // Prende a peça a uma junta do personagem (ou solta, com joint nulo). A posição da peça passa a ser relativa à junta.
  // Peça presa não tem "Dentro de": a junta é o pai dela.
  function setJoint(doc, id, joint) {
    var cur = find(doc, id);
    if (!cur) return { error: "Peça inexistente." };
    joint = joint || null;
    if (joint && JOINT_KEYS.indexOf(joint) === -1) return { error: "Junta desconhecida." };
    if ((cur.joint || null) === joint) return { doc: doc, changes: [] };
    var next = clone(cur); next.joint = joint;
    if (joint) next.parentId = null;
    var ch = [{ id: id, before: clone(cur), after: next, index: indexOf(doc, id) }];
    return { doc: withChanges(doc, ch), changes: ch };
  }
  // Copia a peça e seus descendentes com ids novos; a cópia da raiz sai um pouco deslocada.
  function duplicate(doc, id) {
    var root = find(doc, id);
    if (!root) return { error: "Peça inexistente." };
    var group = [root].concat(descendants(doc, id));
    if (doc.instances.length + group.length > LIMITS.instances) return { error: "Limite de " + LIMITS.instances + " peças." };
    var counter = doc.counter, map = {}, ch = [], idx = doc.instances.length;
    group.forEach(function (g) { counter++; map[g.id] = "p" + counter; });
    group.forEach(function (g) {
      var c = clone(g);
      c.id = map[g.id];
      c.parentId = g.id === id ? g.parentId : map[g.parentId];
      if (g.id === id) {
        c.name = cleanName(g.name + " (cópia)", g.name);
        c.transform.position = [rd(c.transform.position[0] + 0.15), c.transform.position[1], c.transform.position[2]];
      }
      ch.push({ id: c.id, before: null, after: c, index: idx++ });
    });
    return { doc: withChanges(doc, ch, { counter: counter }), changes: ch, id: map[id] };
  }

  // Junta várias mudanças sequenciais (cada uma calculada sobre o resultado da anterior) num único passo de histórico.
  function combine(steps) {
    var doc = null, changes = [];
    steps.forEach(function (s) { doc = s.doc; changes = changes.concat(s.changes); });
    return { doc: doc, changes: changes };
  }
  // Põe a peça dentro de um grupo novo, na mesma posição; a pose no espaço do pai não muda.
  function groupSelected(doc, id) {
    var cur = find(doc, id);
    if (!cur) return { error: "Peça inexistente." };
    var a = add(doc, { name: "Grupo", category: cur.category, source: { type: "group" }, parentId: cur.parentId, transform: { position: cur.transform.position.slice() } });
    if (a.error) return a;
    var r = reparent(a.doc, id, a.id), u = update(r.doc, id, { transform: { position: [0, 0, 0] } });
    var c = combine([a, r, u]);
    c.id = a.id;
    return c;
  }
  // Cópia refletida no plano X=0 do pai: posição.x, rotação Y/Z e escala.x trocam de sinal (vale para o espaço local do pai).
  function mirror(doc, id) {
    var cur = find(doc, id);
    if (!cur) return { error: "Peça inexistente." };
    var d = duplicate(doc, id);
    if (d.error) return d;
    var t = cur.transform;
    var u = update(d.doc, d.id, { name: cur.name + " (espelho)", transform: {
      position: [-t.position[0], t.position[1], t.position[2]], rotation: [t.rotation[0], -t.rotation[1], -t.rotation[2]], scale: [-t.scale[0], t.scale[1], t.scale[2]] } });
    var c = combine([d, u]);
    c.id = d.id;
    return c;
  }

  // ---------- histórico ----------
  function newHistory() { return { undo: [], redo: [] }; }
  function record(h, changes) {
    if (!changes || !changes.length) return h;
    h.undo.push(changes);
    if (h.undo.length > 200) h.undo.shift();
    h.redo = [];
    return h;
  }
  function undo(h, doc) {
    if (!h.undo.length) return null;
    var ch = h.undo.pop(), r = applyChanges(doc, ch, "undo");
    h.redo.push(ch);
    return r;
  }
  function redo(h, doc) {
    if (!h.redo.length) return null;
    var ch = h.redo.pop(), r = applyChanges(doc, ch, "do");
    h.undo.push(ch);
    return r;
  }

  // ---------- JSON ----------
  function sanitize(data) {
    var notices = [];
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch (e) { return { ok: false, error: "O texto não é um JSON válido.", notices: notices }; }
    }
    if (!data || typeof data !== "object" || Array.isArray(data) || data.format !== FORMAT || !Array.isArray(data.instances))
      return { ok: false, error: "Não parece um projeto do Criador Livre.", notices: notices };
    if (typeof data.version === "number" && data.version > VERSION) return { ok: false, error: "Projeto de uma versão mais nova da Forja.", notices: notices };
    var doc = newDoc(data.name);
    doc.settings.style = data.settings && data.settings.style === "ps2" ? "ps2" : "modern";
    var seen = {}, dropped = 0, maxN = 0;
    data.instances.slice(0, LIMITS.instances).forEach(function (x) {
      if (!x || typeof x !== "object" || typeof x.id !== "string" || !x.id || seen[x.id]) { dropped++; return; }
      var src = cleanSource(x.source);
      if (!src) { dropped++; return; }
      seen[x.id] = 1;
      var m = /^p(\d+)$/.exec(x.id);
      if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
      var t = x.transform || {};
      doc.instances.push({
        id: x.id, name: cleanName(x.name, "Peça"), category: CAT_IDS.indexOf(x.category) !== -1 ? x.category : "generic", source: src,
        transform: { position: vec3(t.position, -LIMITS.pos, LIMITS.pos, [0, 0, 0]), rotation: vec3(t.rotation, -LIMITS.rot, LIMITS.rot, [0, 0, 0]), scale: scale3(t.scale) },
        color: HEX.test(x.color || "") ? x.color.toLowerCase() : (x.materialOverrides && HEX.test(x.materialOverrides.color || "") ? x.materialOverrides.color.toLowerCase() : null),
        double: !!x.double, parentId: typeof x.parentId === "string" && JOINT_KEYS.indexOf(x.joint) === -1 ? x.parentId : null, joint: JOINT_KEYS.indexOf(x.joint) !== -1 ? x.joint : null, visible: x.visible !== false, locked: !!x.locked
      });
    });
    // pais inexistentes e ciclos viram raiz
    var bad = 0;
    doc.instances.forEach(function (x) {
      if (x.parentId && (!find(doc, x.parentId) || x.parentId === x.id)) { x.parentId = null; bad++; }
    });
    doc.instances.forEach(function (x) {
      if (x.parentId && isAncestor(doc, x.id, x.parentId)) { x.parentId = null; bad++; }
    });
    doc.counter = Math.max(maxN, parseInt(data.counter, 10) || 0, doc.instances.length);
    if (dropped) notices.push(dropped + " peça(s) inválida(s) foram ignoradas.");
    if (data.instances.length > LIMITS.instances) notices.push("Mais de " + LIMITS.instances + " peças: o excedente foi ignorado.");
    if (bad) notices.push(bad + " vínculo(s) de hierarquia inválido(s) foram desfeitos.");
    return { ok: true, doc: doc, notices: notices };
  }
  function serialize(doc) { return JSON.stringify(doc); }

  // ---------- geometria do tentáculo (sem Three.js) ----------
  // Cresce ao longo de +Y a partir da origem e curva no plano XY. Devolve { positions: [..], indices: [..] }.
  function tentacle(p, reduce) {
    p = cleanParams("tentaculo", p);
    var seg = reduce ? Math.max(3, Math.round(p.seg / 2)) : p.seg, rings = reduce ? Math.max(3, Math.round(p.rings / 2)) : p.rings;
    var bend = p.bend * Math.PI / 180, pos = [], idx = [], i, j;
    for (i = 0; i <= rings; i++) {
      var t = i / rings, a = bend * t, cx, cy, nx, ny;
      if (Math.abs(bend) < 1e-6) { cx = 0; cy = p.len * t; nx = 1; ny = 0; }
      else {
        var R = p.len / bend;            // raio de curvatura
        cx = R * (1 - Math.cos(a)); cy = R * Math.sin(a);
        nx = Math.cos(a); ny = -Math.sin(a);  // normal do plano (perpendicular à tangente (sen a, cos a))
      }
      var r = p.r0 + (p.r1 - p.r0) * t;
      for (j = 0; j < seg; j++) {
        var th = (j / seg) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        pos.push(cx + r * c * nx, cy + r * c * ny, r * s);
      }
    }
    for (i = 0; i < rings; i++) for (j = 0; j < seg; j++) {
      var a0 = i * seg + j, a1 = i * seg + (j + 1) % seg, b0 = (i + 1) * seg + j, b1 = (i + 1) * seg + (j + 1) % seg;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
    // tampas: base e ponta
    var bi = pos.length / 3; pos.push(0, 0, 0);
    var tipI = bi + 1, tl = rings * seg;
    var last = [0, 0, 0], k;
    for (k = 0; k < 3; k++) { var s0 = 0; for (j = 0; j < seg; j++) s0 += pos[(tl + j) * 3 + k]; last[k] = s0 / seg; }
    pos.push(last[0], last[1], last[2]);
    for (j = 0; j < seg; j++) {
      idx.push(bi, j, (j + 1) % seg);
      idx.push(tipI, tl + (j + 1) % seg, tl + j);
    }
    return { positions: pos, indices: idx };
  }

  var api = {
    FORMAT: FORMAT, VERSION: VERSION, LIMITS: LIMITS, CATEGORIES: CATEGORIES, PRIMS: PRIMS, PRIM_IDS: PRIM_IDS, PRESETS: PRESETS,
    newDoc: newDoc, find: find, children: children, descendants: descendants, tree: tree, isAncestor: isAncestor,
    add: add, addSculpt: addSculpt, sculpt: SC, addPreset: addPreset, addPrimitive: addPrimitive, addGroup: addGroup, groupSelected: groupSelected, mirror: mirror, combine: combine, remove: remove, update: update, reparent: reparent, setJoint: setJoint, JOINT_KEYS: JOINT_KEYS, duplicate: duplicate,
    applyChanges: applyChanges, newHistory: newHistory, record: record, undo: undo, redo: redo,
    sanitize: sanitize, serialize: serialize, tentacle: tentacle, cleanParams: cleanParams
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaFree = api;
})(typeof window !== "undefined" ? window : this);
