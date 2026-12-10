const test = require("node:test");
const assert = require("node:assert");
const R = require("../src/rig.js");
const Q = R.q;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + " != " + b);
const nearV = (a, b, e = 1e-5) => a.forEach((v, i) => near(v, b[i], e));

test("mapeia ossos de MPFB game_engine, Mixamo, VRM e Blender", () => {
  const mpfb = ["root", "pelvis", "spine_01", "spine_02", "spine_03", "spine_04", "spine_05", "neck_01", "head", "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "thumb_01_l", "index_01_l",
    "upperarm_r", "lowerarm_r", "hand_r", "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "upperarm_twist_01_l"];
  let m = R.mapBones(mpfb);
  assert.deepStrictEqual(m.missing, []);
  assert.strictEqual(m.map.armL, "upperarm_l"); assert.strictEqual(m.map.foreR, "lowerarm_r");
  assert.strictEqual(m.map.shinL, "calf_l"); assert.strictEqual(m.map.hips, "pelvis");
  assert.strictEqual(m.map.spine, "spine_01"); assert.ok(["spine_03", "spine_04"].includes(m.map.chest));

  const mix = ["mixamorig:Hips", "mixamorig:Spine", "mixamorig:Spine1", "mixamorig:Spine2", "mixamorig:Neck", "mixamorig:Head", "mixamorig:LeftShoulder", "mixamorig:LeftArm",
    "mixamorig:LeftForeArm", "mixamorig:LeftHand", "mixamorig:LeftHandThumb1", "mixamorig:RightArm", "mixamorig:RightForeArm", "mixamorig:RightHand",
    "mixamorig:LeftUpLeg", "mixamorig:LeftLeg", "mixamorig:LeftFoot", "mixamorig:LeftToeBase", "mixamorig:RightUpLeg", "mixamorig:RightLeg", "mixamorig:RightFoot"];
  m = R.mapBones(mix);
  assert.deepStrictEqual(m.missing, []);
  assert.strictEqual(m.map.armL, "mixamorig:LeftArm"); assert.strictEqual(m.map.shinR, "mixamorig:RightLeg");
  assert.strictEqual(m.map.chest, "mixamorig:Spine2"); assert.strictEqual(m.map.thighL, "mixamorig:LeftUpLeg");

  const vrm = ["hips", "spine", "chest", "upperChest", "neck", "head", "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand", "rightUpperArm", "rightLowerArm", "rightHand",
    "leftUpperLeg", "leftLowerLeg", "leftFoot", "leftToes", "rightUpperLeg", "rightLowerLeg", "rightFoot"];
  m = R.mapBones(vrm);
  assert.deepStrictEqual(m.missing, []);
  assert.strictEqual(m.map.armR, "rightUpperArm"); assert.strictEqual(m.map.chest, "chest");

  const blender = ["spine", "chest", "neck", "head", "upper_arm.L", "forearm.L", "hand.L", "upper_arm.R", "forearm.R", "hand.R", "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R", "hips"];
  m = R.mapBones(blender);
  assert.deepStrictEqual(m.missing, []);
  assert.strictEqual(m.map.foreL, "forearm.L"); assert.strictEqual(m.map.shinR, "shin.R");
});
test("ossos de dedos, dedões, twist, IK e malhas extras são ignorados; faltas são reportadas", () => {
  assert.strictEqual(R.classify("hand_ik_l"), null);
  assert.strictEqual(R.classify("thumb_01_l"), null);
  assert.strictEqual(R.classify("upperarm_twist_01_r"), null);
  assert.strictEqual(R.classify("clavicle_l"), null);
  assert.strictEqual(R.classify("Cube.001"), null);
  const m = R.mapBones(["pelvis", "head", "Cube"]);
  assert.ok(m.missing.includes("armL") && !m.missing.includes("head"));
  assert.deepStrictEqual(R.mapBones([]).map, {});
});

// esqueleto de teste: cadeia com rolls aleatórios, para provar que o resultado não depende dos eixos locais dos ossos
function skeleton(tpose, seed) {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const rq = () => Q.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() + 0.2]);
  const sx = (side) => (side === "L" ? 1 : -1);
  const defs = [
    ["hips", null, [0, 1, 0]], ["spine", "hips", [0, 1.1, 0]], ["chest", "spine", [0, 1.3, 0]], ["head", "chest", [0, 1.6, 0]],
  ];
  ["L", "R"].forEach((sd) => {
    defs.push(["arm" + sd, "chest", [sx(sd) * 0.2, 1.5, 0]]);
    defs.push(["fore" + sd, "arm" + sd, tpose ? [sx(sd) * 0.5, 1.5, 0] : [sx(sd) * 0.35, 1.25, 0.05]]);
    defs.push(["hand" + sd, "fore" + sd, tpose ? [sx(sd) * 0.8, 1.5, 0] : [sx(sd) * 0.45, 1.0, 0.1]]);
    defs.push(["thigh" + sd, "hips", [sx(sd) * 0.1, 0.95, 0]]);
    defs.push(["shin" + sd, "thigh" + sd, [sx(sd) * 0.1, 0.5, 0]]);
    defs.push(["foot" + sd, "shin" + sd, [sx(sd) * 0.1, 0.08, 0.05]]);
  });
  const bones = {}, order = [];
  defs.forEach(([name, parent, pos]) => {
    const wq = rq();
    bones[name] = { name, parent, worldQ: wq, worldPos: pos };
    order.push(name);
  });
  order.forEach((n) => {
    const b = bones[n], p = b.parent && bones[b.parent];
    b.localQ = p ? Q.norm(Q.mul(Q.inv(p.worldQ), b.worldQ)) : b.worldQ;
  });
  return { bones: order.map((n) => bones[n]), by: bones };
}
// avalia as rotações do mundo a partir das locais (como o Three.js faz)
function evalWorld(sk, locals) {
  const w = {};
  sk.bones.forEach((b) => {
    const lq = locals[b.name] || b.localQ;
    w[b.name] = b.parent ? Q.norm(Q.mul(w[b.parent], lq)) : lq;
  });
  return w;
}
const map17 = Object.fromEntries(R.JOINTS.map((j) => [j, j]));
// direção do osso no mundo = (rotação do mundo) aplicada à direção de repouso do segmento, em coordenadas do osso
function segDir(sk, w, j, child) {
  const b = sk.by[j], c = sk.by[child];
  const d = [c.worldPos[0] - b.worldPos[0], c.worldPos[1] - b.worldPos[1], c.worldPos[2] - b.worldPos[2]];
  const len = Math.hypot(...d), u = d.map((v) => v / len);
  const inBone = Q.rot(Q.inv(b.worldQ), u);   // a mesma direção vista nos eixos do osso (muda com o roll, o que importa é o resultado no mundo)
  return Q.rot(w[j], inBone);
}

for (const tpose of [true, false]) {
  test(`normalizado: offset zero deixa braços e pernas retos para baixo (${tpose ? "T-pose" : "A-pose"}), com rolls arbitrários`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const sk = skeleton(tpose, seed);
      const prep = R.prepare(sk.bones, map17, true);
      const w = evalWorld(sk, R.pose(prep, {}));
      for (const [j, c] of [["armL", "foreL"], ["foreL", "handL"], ["armR", "foreR"], ["thighL", "shinL"], ["shinL", "footL"], ["thighR", "shinR"]])
        nearV(segDir(sk, w, j, c), [0, -1, 0]);
    }
  });
}
test("T-pose: braço direito com Z = -90° volta à horizontal para o lado direito (-X), independente do roll do osso", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const sk = skeleton(true, seed);
    const prep = R.prepare(sk.bones, map17, true);
    const w = evalWorld(sk, R.pose(prep, { armR: [0, 0, -90], armL: [0, 0, 90] }));
    nearV(segDir(sk, w, "armR", "foreR"), [-1, 0, 0]);
    nearV(segDir(sk, w, "armL", "foreL"), [1, 0, 0]);
  }
});
test("X = -90° no braço levanta para a frente (+Z); no ombro o antebraço acompanha em cadeia", () => {
  const sk = skeleton(false, 5), prep = R.prepare(sk.bones, map17, true);
  const w = evalWorld(sk, R.pose(prep, { armR: [-90, 0, 0] }));
  nearV(segDir(sk, w, "armR", "foreR"), [0, 0, 1]);
  nearV(segDir(sk, w, "foreR", "handR"), [0, 0, 1]); // sem offset próprio, o antebraço segue o braço
  const w2 = evalWorld(sk, R.pose(prep, { armR: [-90, 0, 0], foreR: [-90, 0, 0] }));
  nearV(segDir(sk, w2, "foreR", "handR"), [0, 1, 0]); // dobra o cotovelo para cima, no referencial do braço
});
test("sem normalizar: offset zero reproduz exatamente o repouso do arquivo", () => {
  const sk = skeleton(false, 3), prep = R.prepare(sk.bones, map17, false);
  const res = R.pose(prep, {});
  sk.bones.forEach((b) => {
    const q = res[b.name];
    const same = q.every((v, i) => Math.abs(v - b.localQ[i]) < 1e-6) || q.every((v, i) => Math.abs(v + b.localQ[i]) < 1e-6);
    assert.ok(same, b.name);
  });
});
test("ossos não mapeados ficam fora do resultado; hierarquia sem pai não quebra", () => {
  const sk = skeleton(true, 2);
  const partial = { armR: "armR", foreR: "foreR" };
  const res = R.pose(R.prepare(sk.bones, partial, true), { armR: [0, 0, -45] });
  assert.deepStrictEqual(Object.keys(res).sort(), ["armR", "foreR"]);
  assert.deepStrictEqual(Object.keys(R.pose(R.prepare([], {}, true), {})), []);
});
test("quaternions: Euler bate com a ordem XYZ do Three.js e vetores opostos não geram NaN", () => {
  nearV(Q.rot(R.q.fromEulerDeg(0, 0, 90), [1, 0, 0]), [0, 1, 0]);
  nearV(Q.rot(R.q.fromEulerDeg(90, 0, 0), [0, 1, 0]), [0, 0, 1]);
  nearV(Q.rot(R.q.fromEulerDeg(30, 40, 50), [1, 2, 3]), Q.rot(Q.mul(Q.mul(R.q.fromEulerDeg(30, 0, 0), R.q.fromEulerDeg(0, 40, 0)), R.q.fromEulerDeg(0, 0, 50)), [1, 2, 3]));
  const q = Q.fromUnitVectors([0, 1, 0], [0, -1, 0]);
  assert.ok(q.every(Number.isFinite));
  nearV(Q.rot(q, [0, 1, 0]), [0, -1, 0]);
});
