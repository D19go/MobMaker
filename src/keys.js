/* ForjaKeys: lógica pura do editor de keyframes (sem DOM e sem Three.js), para poder ser testada isoladamente.
   Os ângulos são em graus e somam ao "descanso" de cada junta, como poses e animações procedurais do app. */
(function (root) {
  "use strict";

  var JOINTS = ["hips", "spine", "chest", "neck", "head",
    "armL", "foreL", "handL", "armR", "foreR", "handR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
  var LABELS = {
    hips: "Quadril", spine: "Coluna", chest: "Peito", neck: "Pescoço", head: "Cabeça",
    armL: "Ombro E", foreL: "Antebraço E", handL: "Mão E", armR: "Ombro D", foreR: "Antebraço D", handR: "Mão D",
    thighL: "Coxa E", shinL: "Canela E", footL: "Pé E", thighR: "Coxa D", shinR: "Canela D", footR: "Pé D"
  };
  var LIMITS = { rot: 180, hips: 0.5, minDur: 0.5, maxDur: 60, minFps: 12, maxFps: 60, maxKeys: 400 };
  var EASES = { linear: "Linear", suave: "Suave (entra e sai devagar)", degrau: "Degrau (sem transição)" };

  function num(v, lo, hi, def) {
    v = parseFloat(v);
    if (!isFinite(v)) return def;
    return Math.min(hi, Math.max(lo, v));
  }
  function mirrorName(j) {
    if (/L$/.test(j)) return j.slice(0, -1) + "R";
    if (/R$/.test(j)) return j.slice(0, -1) + "L";
    return j;
  }
  // Espelha as rotações de um lado para o outro: o eixo X (frente/trás) fica, Y e Z invertem.
  function mirrorRot(r) { return [r[0], -r[1] === 0 ? 0 : -r[1], -r[2] === 0 ? 0 : -r[2]]; }

  function newClip(name) {
    return { versao: 1, nome: name || "Animação", duracao: 3, fps: 30, loop: true, ease: "suave", keyframes: [] };
  }
  function snapTime(clip, t) {
    var step = 1 / clip.fps;
    return Math.round(Math.min(clip.duracao, Math.max(0, t)) / step) * step;
  }
  function cleanRot(r) {
    var o = [0, 0, 0], i;
    if (!Array.isArray(r)) return o;
    for (i = 0; i < 3; i++) o[i] = Math.round(num(r[i], -LIMITS.rot, LIMITS.rot, 0) * 100) / 100;
    return o;
  }
  function sortKeys(clip) {
    clip.keyframes.sort(function (a, b) { return a.tempo - b.tempo; });
    return clip;
  }
  function findKey(clip, t) {
    var tol = 0.5 / clip.fps, i;
    for (i = 0; i < clip.keyframes.length; i++) if (Math.abs(clip.keyframes[i].tempo - t) < tol) return i;
    return -1;
  }

  // Valida qualquer entrada (JSON do usuário, localStorage) e devolve { ok, clip, notices }.
  function sanitize(data) {
    var notices = [];
    if (typeof data === "string") {
      try { data = JSON.parse(data); } catch (e) { return { ok: false, error: "O texto não é um JSON válido.", notices: notices }; }
    }
    if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.keyframes))
      return { ok: false, error: "Não parece um clipe da Forja: falta a lista de keyframes.", notices: notices };
    var c = newClip(typeof data.nome === "string" && data.nome.trim() ? data.nome.trim().slice(0, 40) : "Animação");
    c.duracao = num(data.duracao, LIMITS.minDur, LIMITS.maxDur, 3);
    c.fps = Math.round(num(data.fps, LIMITS.minFps, LIMITS.maxFps, 30));
    c.loop = data.loop !== false;
    c.ease = EASES[data.ease] ? data.ease : "suave";
    var dropped = 0;
    data.keyframes.slice(0, LIMITS.maxKeys).forEach(function (k) {
      if (!k || typeof k !== "object") { dropped++; return; }
      var t = parseFloat(k.tempo);
      if (!isFinite(t)) { dropped++; return; }
      var kf = { tempo: snapTime(c, t), ossos: {} };
      var ossos = k.ossos && typeof k.ossos === "object" ? k.ossos : {};
      Object.keys(ossos).forEach(function (j) {
        if (JOINTS.indexOf(j) === -1) { dropped++; return; }
        kf.ossos[j] = cleanRot(ossos[j]);
      });
      if (k.quadril !== undefined) kf.quadril = Math.round(num(k.quadril, -LIMITS.hips, LIMITS.hips, 0) * 1000) / 1000;
      var at = findKey(c, kf.tempo);
      if (at >= 0) { // dois keyframes no mesmo instante: o segundo completa o primeiro
        Object.keys(kf.ossos).forEach(function (j) { c.keyframes[at].ossos[j] = kf.ossos[j]; });
        if (kf.quadril !== undefined) c.keyframes[at].quadril = kf.quadril;
      } else c.keyframes.push(kf);
    });
    if (data.keyframes.length > LIMITS.maxKeys) notices.push("Mais de " + LIMITS.maxKeys + " keyframes: o excedente foi ignorado.");
    if (dropped) notices.push(dropped + " item(ns) inválido(s) foram ignorados.");
    sortKeys(c);
    return { ok: true, clip: c, notices: notices };
  }

  function ease(kind, u) {
    if (kind === "degrau") return u < 1 ? 0 : 1;
    if (kind === "suave") return u * u * (3 - 2 * u);
    return u;
  }
  // Cada junta tem a própria trilha: usa só os keyframes que a mencionam; antes do primeiro e depois do último, segura o valor.
  function trackOf(clip, joint) {
    var out = [];
    clip.keyframes.forEach(function (k) {
      var v = joint === "_quadril" ? (k.quadril === undefined ? null : [k.quadril]) : (k.ossos[joint] || null);
      if (v) out.push({ t: k.tempo, v: v });
    });
    return out;
  }
  function sampleTrack(tr, t, kind) {
    if (!tr.length) return null;
    if (t <= tr[0].t) return tr[0].v.slice();
    var last = tr[tr.length - 1];
    if (t >= last.t) return last.v.slice();
    var i = 0;
    while (i < tr.length - 1 && tr[i + 1].t <= t) i++;
    var a = tr[i], b = tr[i + 1], u = ease(kind, (t - a.t) / (b.t - a.t)), o = [], n;
    for (n = 0; n < a.v.length; n++) o.push(a.v[n] + (b.v[n] - a.v[n]) * u);
    return o;
  }
  // Pose completa no instante t: { joints: {nome: [x,y,z]}, hipsY }
  function sample(clip, t) {
    var res = { joints: {}, hipsY: 0 };
    keyedJoints(clip).forEach(function (j) {
      var v = sampleTrack(trackOf(clip, j), t, clip.ease);
      if (v) res.joints[j] = v;
    });
    var q = sampleTrack(trackOf(clip, "_quadril"), t, clip.ease);
    if (q) res.hipsY = q[0];
    return res;
  }
  function keyedJoints(clip) {
    var set = {};
    clip.keyframes.forEach(function (k) { Object.keys(k.ossos).forEach(function (j) { set[j] = true; }); });
    return JOINTS.filter(function (j) { return set[j]; });
  }
  function hasHips(clip) { return clip.keyframes.some(function (k) { return k.quadril !== undefined; }); }

  // Grava (ou substitui) um keyframe em t com a pose de trabalho. Só entram juntas já animadas ou editadas.
  function record(clip, t, pose, hipsY, editedSet) {
    var next = JSON.parse(JSON.stringify(clip));
    t = snapTime(next, t);
    var want = {};
    keyedJoints(next).forEach(function (j) { want[j] = true; });
    Object.keys(editedSet || {}).forEach(function (j) { if (JOINTS.indexOf(j) !== -1) want[j] = true; });
    var at = findKey(next, t), kf = at >= 0 ? next.keyframes[at] : { tempo: t, ossos: {} };
    var fresh = Object.keys(want).filter(function (j) { return keyedJoints(next).indexOf(j) === -1; });
    Object.keys(want).forEach(function (j) { kf.ossos[j] = cleanRot(pose[j]); });
    if (hasHips(next) || (editedSet && editedSet._quadril)) kf.quadril = Math.round(num(hipsY, -LIMITS.hips, LIMITS.hips, 0) * 1000) / 1000;
    if (at < 0) {
      if (next.keyframes.length >= LIMITS.maxKeys) return { clip: clip, error: "Limite de " + LIMITS.maxKeys + " keyframes." };
      next.keyframes.push(kf);
    }
    sortKeys(next);
    // junta que entra no clipe depois do começo: o primeiro keyframe a prende na posição de descanso,
    // senão ela ficaria parada no valor novo desde o instante zero
    var first = next.keyframes[0];
    if (first.tempo < t - 0.5 / next.fps) {
      fresh.forEach(function (j) { if (!first.ossos[j]) first.ossos[j] = [0, 0, 0]; });
      if (kf.quadril !== undefined && first.quadril === undefined && !hasHipsBefore(clip)) first.quadril = 0;
    }
    return { clip: next, index: findKey(next, t) };
  }
  function hasHipsBefore(clip) { return hasHips(clip); }
  function removeKey(clip, index) {
    var next = JSON.parse(JSON.stringify(clip));
    if (index < 0 || index >= next.keyframes.length) return clip;
    next.keyframes.splice(index, 1);
    return next;
  }
  function moveKey(clip, index, t) {
    var next = JSON.parse(JSON.stringify(clip));
    if (index < 0 || index >= next.keyframes.length) return { clip: clip, error: "Keyframe inexistente." };
    t = snapTime(next, t);
    var at = findKey(next, t);
    if (at >= 0 && at !== index) return { clip: clip, error: "Já existe um keyframe nesse instante." };
    next.keyframes[index].tempo = t;
    return { clip: sortKeys(next) };
  }
  function setDuration(clip, d) {
    var next = JSON.parse(JSON.stringify(clip));
    next.duracao = num(d, LIMITS.minDur, LIMITS.maxDur, next.duracao);
    next.keyframes = next.keyframes.filter(function (k) { return k.tempo <= next.duracao + 1e-9; });
    return next;
  }
  // Repete o primeiro keyframe no fim do clipe para o ciclo fechar sem salto.
  function closeLoop(clip) {
    if (clip.keyframes.length < 2) return { clip: clip, error: "Grave pelo menos dois keyframes." };
    var next = JSON.parse(JSON.stringify(clip)), first = next.keyframes[0], endT = snapTime(next, next.duracao);
    var at = findKey(next, endT), kf = at >= 0 ? next.keyframes[at] : { tempo: endT, ossos: {} };
    if (at >= 0 && at === 0) return { clip: clip, error: "O clipe precisa de duração maior que o primeiro keyframe." };
    Object.keys(first.ossos).forEach(function (j) { kf.ossos[j] = first.ossos[j].slice(); });
    if (first.quadril !== undefined) kf.quadril = first.quadril;
    if (at < 0) next.keyframes.push(kf);
    return { clip: sortKeys(next) };
  }
  // Converte uma animação procedural (função animate) em keyframes editáveis.
  function fromProcedural(animateFn, name, period, speed, steps, label) {
    var c = newClip(label || name);
    c.duracao = Math.min(LIMITS.maxDur, Math.max(LIMITS.minDur, period / (speed || 1)));
    c.ease = "suave";
    var n = Math.max(4, steps || 8), i, t;
    for (i = 0; i <= n; i++) {
      t = (i / n) * c.duracao;
      var a = animateFn(name, t, speed);
      if (!a) return null;
      var kf = { tempo: snapTime(c, t), ossos: {}, quadril: Math.round(a.hipsY * 1000) / 1000 };
      Object.keys(a.joints).forEach(function (j) { if (JOINTS.indexOf(j) !== -1) kf.ossos[j] = cleanRot(a.joints[j]); });
      c.keyframes.push(kf);
    }
    // todas as juntas citadas em algum quadro entram em todos, para a trilha nunca ficar "furada"
    var all = {};
    c.keyframes.forEach(function (k) { Object.keys(k.ossos).forEach(function (j) { all[j] = true; }); });
    c.keyframes.forEach(function (k) { Object.keys(all).forEach(function (j) { if (!k.ossos[j]) k.ossos[j] = [0, 0, 0]; }); });
    return c;
  }
  // Amostra o clipe em intervalos regulares (para exportar trilhas de quaternion que batem com a prévia).
  function bake(clip) {
    var n = Math.max(2, Math.round(clip.duracao * clip.fps)), times = [], frames = [], i;
    for (i = 0; i <= n; i++) {
      var t = (i / n) * clip.duracao;
      times.push(t);
      frames.push(sample(clip, t));
    }
    return { times: times, frames: frames };
  }

  var api = {
    JOINTS: JOINTS, LABELS: LABELS, LIMITS: LIMITS, EASES: EASES,
    newClip: newClip, sanitize: sanitize, sample: sample, record: record, removeKey: removeKey, moveKey: moveKey,
    setDuration: setDuration, closeLoop: closeLoop, fromProcedural: fromProcedural, bake: bake,
    keyedJoints: keyedJoints, hasHips: hasHips, findKey: findKey, snapTime: snapTime, mirrorName: mirrorName, mirrorRot: mirrorRot,
    cleanRot: cleanRot
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ForjaKeys = api;
})(typeof window !== "undefined" ? window : this);
