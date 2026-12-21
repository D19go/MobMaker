// Peças presas a uma junta do personagem: núcleo (dados) e cena (a peça segue a junta).
const test = require("node:test");
const assert = require("node:assert");
const F = require("../src/free.js");
const { boot, enterFree, extra } = require("./free-helpers");

const withPrim = () => {
  let d = { instances: [], counter: 0, format: F.FORMAT, version: 1 };
  const a = F.add(d, { name: "A" }); const b = F.add(a.doc, { name: "B" });
  return { d: b.doc, a: a.id, b: b.id };
};

test("prender a uma junta: guarda a junta, zera o pai e valida o nome", () => {
  const { d, a } = withPrim();
  const r = F.setJoint(d, a, "armR");
  assert.ok(!r.error, r.error);
  assert.strictEqual(F.find(r.doc, a).joint, "armR");
  assert.strictEqual(F.find(r.doc, a).parentId, null);
  assert.strictEqual(F.setJoint(d, a, "dedo").error, "Junta desconhecida.");
  assert.strictEqual(F.setJoint(d, "nada", "armR").error, "Peça inexistente.");
  assert.strictEqual(F.setJoint(r.doc, a, "armR").changes.length, 0, "mesma junta não muda nada");
});

test("peça presa não muda de pai; soltar volta ao normal", () => {
  const { d, a, b } = withPrim();
  const j = F.setJoint(d, b, "head").doc;
  assert.ok(F.reparent(j, b, a).error, "peça presa recusa novo pai");
  const solta = F.setJoint(j, b, null).doc;
  assert.strictEqual(F.find(solta, b).joint, null);
  assert.ok(!F.reparent(solta, b, a).error, "solta aceita pai de novo");
});

test("abrir um projeto: junta válida fica, nome inválido vira solto", () => {
  const { d, a } = withPrim();
  const withJoint = F.setJoint(d, a, "hips").doc;
  const back = F.sanitize(F.serialize(withJoint));
  assert.ok(back.ok);
  assert.strictEqual(F.find(back.doc, a).joint, "hips");
  const bad = F.sanitize({ format: F.FORMAT, version: 1, instances: [
    { id: "p9", name: "n", source: { type: "primitive", prim: "esfera" }, joint: "rabo" },
    { id: "p8", name: "m", source: { type: "primitive", prim: "esfera" }, joint: "hips" }] });
  assert.strictEqual(bad.doc.instances[0].joint, null, "junta desconhecida vira solta");
  assert.strictEqual(bad.doc.instances[1].joint, "hips");
});

test("cena: a peça presa fica pendurada na junta do personagem, e o personagem aparece", () => {
  const a = boot(undefined, { extra });
  enterFree(a);
  a.chip("f-prims", "Caixa").listeners.click[0]();
  const id = a.doc().instances[0].id;
  assert.strictEqual(a.charRoot().visible, false, "sem peça presa, o personagem fica escondido no Criador Livre");
  const f = a.env.get("f-joint");
  f.value = "armR";
  f.listeners.change.forEach((fn) => fn({}));
  assert.strictEqual(a.doc().instances[0].joint, "armR");
  // a peça sai de freeRoot e passa a ser filha da junta: procura na cena inteira
  const findIn = (o, pred) => { if (pred(o)) return o; for (const c of o.children || []) { const r = findIn(c, pred); if (r) return r; } return null; };
  const grp = findIn(a.scene(), (o) => o.userData && o.userData.instanceId === id);
  assert.ok(grp, "grupo da peça existe na cena");
  assert.ok(grp.parent && grp.parent.name === "armR", "peça dentro da junta armR: " + (grp.parent && grp.parent.name));
  assert.strictEqual(a.charRoot() && a.charRoot().visible, true, "o personagem aparece no Criador Livre enquanto houver peça presa");
  // reconstruir o personagem (Sortear) não pode levar a peça junto nem deixá-la sem junta
  a.click("random");
  const again = findIn(a.scene(), (o) => o.userData && o.userData.instanceId === id);
  assert.ok(again && again.parent && again.parent.name === "armR", "peça continua presa à junta depois de reconstruir");
  // o personagem é o filho da cena que contém a junta da peça
  let top = again.parent; while (top.parent && top.parent !== a.scene()) top = top.parent;
  assert.strictEqual(top.visible, true, "o personagem aparece enquanto houver peça presa");
});
