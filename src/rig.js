/* ForjaRig: mapeamento de ossos de um GLB humanoide para as juntas da Forja e retarget de rotações.
   Puro (sem Three.js): quaternions são [x, y, z, w]. Escrito do zero; não usa código de nenhum projeto externo. */
(function (root) {
  "use strict";

  var JOINTS = ["hips", "spine", "chest", "neck", "head",
    "armL", "foreL", "handL", "armR", "foreR", "handR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR"];

  // ---------- nomes ----------
  var SKIP = { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1, little: 1, toe: 1, toes: 1, twist: 1, roll: 1, ik: 1, pole: 1,
    corrective: 1, helper: 1, end: 1, tip: 1, eye: 1, eyes: 1, jaw: 1, tongue: 1, ball: 1, clavicle: 1, shoulder: 1, finger: 1,
    breast: 1, bust: 1, tail: 1, cloth: 1, skirt: 1, hair: 1 };
  var ROLES = {
    hips: ["hips", "pelvis", "hip"], spine: ["spine"], chest: ["chest", "upperchest"], neck: ["neck"], head: ["head"],
    arm: ["upperarm", "arm", "uparm"], fore: ["forearm", "lowerarm", "lowarm"], hand: ["hand"],
    thigh: ["thigh", "upleg", "upperleg", "uleg"], shin: ["calf", "shin", "lowerleg", "lowleg", "leg"], foot: ["foot"]
  };

  function tokens(raw) {
    var s = String(raw).replace(/^.*[:|]/, "");
    s = s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2").replace(/(\d)([A-Za-z])/g, "$1 $2");
    return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  }
  // Devolve { role, side, order } ou null. side: "L", "R" ou "".
  function classify(raw) {
    var t = tokens(raw), side = "", core = [], order = 0, i;
    for (i = 0; i < t.length; i++) {
      if (t[i] === "mixamorig") continue;
      if (t[i] === "l" || t[i] === "left") { side = side || "L"; continue; }
      if (t[i] === "r" || t[i] === "right") { side = side || "R"; continue; }
      if (/^\d+$/.test(t[i])) { order = parseInt(t[i], 10); continue; }
      if (SKIP[t[i]]) return null;
      core.push(t[i]);
    }
    var c = core.join(""), role = null;
    Object.keys(ROLES).forEach(function (r) { if (!role && ROLES[r].indexOf(c) !== -1) role = r; });
    return role ? { role: role, side: side, order: order } : null;
  }
  var CENTER = { hips: 1, spine: 1, chest: 1, neck: 1, head: 1 };
  var SIDED = { arm: "arm", fore: "fore", hand: "hand", thigh: "thigh", shin: "shin", foot: "foot" };

  // names: lista em ordem de hierarquia. Devolve { map: {juntaDaForja: nomeDoOsso}, missing: [...] }.
  function mapBones(names) {
    var map = {}, spines = [];
    names.forEach(function (n) {
      var c = classify(n);
      if (!c) return;
      if (c.role === "spine") { spines.push({ name: n, order: c.order }); return; }
      if (CENTER[c.role]) { if (!map[c.role]) map[c.role] = n; return; }
      if (!c.side) return;
      var j = SIDED[c.role] + c.side;
      if (!map[j]) map[j] = n;
    });
    if (spines.length) {
      spines.sort(function (a, b) { return a.order - b.order; });
      map.spine = spines[0].name;
      if (!map.chest && spines.length > 1) map.chest = spines[Math.min(spines.length - 1, Math.ceil(spines.length / 2))].name;
    }
    return { map: map, missing: JOINTS.filter(function (j) { return !map[j]; }) };
  }

  // ---------- quaternions ----------
  var ID = [0, 0, 0, 1];
  function mul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function inv(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function norm(q) {
    var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  function rot(q, v) {
    var p = mul(mul(q, [v[0], v[1], v[2], 0]), inv(q));
    return [p[0], p[1], p[2]];
  }
  function unit(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function fromUnitVectors(a, b) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (d < -0.999999) { // opostos: gira meio giro em torno de qualquer eixo perpendicular
      var ax = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      var p = unit([a[1] * ax[2] - a[2] * ax[1], a[2] * ax[0] - a[0] * ax[2], a[0] * ax[1] - a[1] * ax[0]]);
      return [p[0], p[1], p[2], 0];
    }
    return norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
  }
  // Mesma ordem do Euler "XYZ" do Three.js (q = qx * qy * qz), em graus.
  function fromEulerDeg(x, y, z) {
    var d = Math.PI / 180, c1 = Math.cos(x * d / 2), c2 = Math.cos(y * d / 2), c3 = Math.cos(z * d / 2);
    var s1 = Math.sin(x * d / 2), s2 = Math.sin(y * d / 2), s3 = Math.sin(z * d / 2);
    return [
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3
    ];
  }

  // ---------- retarget ----------
  // bones: [{ name, parent (nome ou null), worldQ, worldPos, localQ }] no repouso. Só as juntas mapeadas entram no resultado.
  var CHILD = { armL: "foreL", foreL: "handL", thighL: "shinL", shinL: "footL", armR: "foreR", foreR: "handR", thighR: "shinR", shinR: "footR" };
  // quem herda a correção de repouso de quem (mão acompanha o antebraço, pé acompanha a canela)
  var UP = { foreL: "armL", foreR: "armR", handL: "foreL", handR: "foreR", shinL: "thighL", shinR: "thighR", footL: "shinL", footR: "shinR" };

  // Fórmula: local = Wp^-1 * Gp^-1 * qd * Gc * Wp * repouso
  //   Wp: orientação de repouso do pai no mundo; qd: rotação pedida pela Forja (referencial do modelo, em cadeia);
  //   Gc: correção que deixa este segmento reto para baixo; Gp: a do pai (sai do referencial do filho para o offset não girar com ela).
  function prepare(bones, map, normalize) {
    var by = {}, out = {}, G = {};
    bones.forEach(function (b) { by[b.name] = b; });
    Object.keys(CHILD).forEach(function (j) {
      var b = by[map[j]], c = by[map[CHILD[j]]];
      if (!normalize || !b || !c) return;
      var d = [c.worldPos[0] - b.worldPos[0], c.worldPos[1] - b.worldPos[1], c.worldPos[2] - b.worldPos[2]];
      if (Math.hypot(d[0], d[1], d[2]) < 1e-9) return;
      G[j] = fromUnitVectors(unit(d), [0, -1, 0]);
    });
    JOINTS.forEach(function (j) {
      var b = by[map[j]];
      if (!b) return;
      var par = b.parent && by[b.parent];
      var Gp = UP[j] && G[UP[j]] ? G[UP[j]] : ID;
      var Gc = G[j] ? G[j] : (UP[j] && G[UP[j]] ? G[UP[j]] : ID);
      out[j] = { bone: b.name, Wp: par ? par.worldQ : ID, restLocal: b.localQ, Gp: Gp, Gc: Gc, fixed: !!G[j] };
    });
    return out;
  }
  // offsets: { juntaDaForja: [x, y, z] } em graus. Devolve { nomeDoOsso: quaternionLocal }.
  function pose(prep, offsets) {
    var res = {};
    Object.keys(prep).forEach(function (j) {
      var p = prep[j], o = offsets && offsets[j] ? offsets[j] : [0, 0, 0];
      var qd = fromEulerDeg(o[0], o[1], o[2]);
      var m = mul(mul(inv(p.Wp), inv(p.Gp)), mul(mul(qd, p.Gc), mul(p.Wp, p.restLocal)));
      res[p.bone] = norm(m);
    });
    return res;
  }

  var api = {
    JOINTS: JOINTS, classify: classify, mapBones: mapBones, prepare: prepare, pose: pose,
    q: { mul: mul, inv: inv, rot: rot, fromUnitVectors: fromUnitVectors, fromEulerDeg: fromEulerDeg, norm: norm }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaRig = api;
})(typeof window !== "undefined" ? window : this);
