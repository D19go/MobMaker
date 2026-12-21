/* ForjaFbx: escreve um modelo em FBX ASCII (7.4), que Blender, Unity e Unreal leem.
   Puro (sem Three.js): recebe nós já prontos, para poder ser testado no Node.
   Unidades: metros, com UnitScaleFactor = 100 (1 unidade = 100 cm). Eixo Y para cima, rotação em Euler XYZ em graus. */
(function (root) {
  "use strict";

  function q(s) { return '"' + String(s == null ? "" : s).replace(/[\\"\r\n]+/g, "_") + '"'; }
  function num(v) { var x = Number(v); return isFinite(x) ? (Math.round(x * 1e6) / 1e6).toString() : "0"; }
  function list(a, f) { return a.map(f || num).join(","); }

  // nodes: [{ name, parent (índice do nó pai ou -1), t:[x,y,z], r:[x,y,z] graus, s:[x,y,z],
  //           mesh: null | { v:[x,y,z,...] (vértices locais), i:[a,b,c,...] (triângulos) }, color: [r,g,b] 0..1 | null }]
  function write(nodes, opts) {
    opts = opts || {};
    var id0 = 1000000, out = [], conns = [], objs = [], geoms = 0, mats = 0;
    var modelId = function (i) { return id0 + i * 4; };
    var geomId = function (i) { return id0 + i * 4 + 1; };
    var matId = function (i) { return id0 + i * 4 + 2; };
    var meshCount = 0, mdl = [];

    nodes.forEach(function (n, i) {
      var mid = modelId(i), hasMesh = !!(n.mesh && n.mesh.v && n.mesh.v.length >= 9 && n.mesh.i && n.mesh.i.length >= 3);
      var t = n.t || [0, 0, 0], r = n.r || [0, 0, 0], s = n.s || [1, 1, 1];
      mdl.push('\tModel: ' + mid + ', ' + q("Model::" + (n.name || "No")) + ', ' + q(hasMesh ? "Mesh" : "Null") + " {\n" +
        '\t\tVersion: 232\n\t\tProperties70:  {\n' +
        '\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A", ' + list(t) + '\n' +
        '\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A", ' + list(r) + '\n' +
        '\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A", ' + list(s) + '\n\t\t}\n\t\tShading: T\n\t\tCulling: "CullingOff"\n\t}');
      conns.push("\tC: \"OO\"," + mid + "," + (n.parent != null && n.parent >= 0 ? modelId(n.parent) : 0));
      if (hasMesh) {
        var v = n.mesh.v, idx = n.mesh.i, pvi = [];
        for (var k = 0; k < idx.length; k += 3) {
          pvi.push(idx[k], idx[k + 1], -(idx[k + 2] + 1));
        }
        var gid = geomId(i);
        objs.push('\tGeometry: ' + gid + ', ' + q("Geometry::" + (n.name || "Malha")) + ', "Mesh" {\n' +
          '\t\tVertices: *' + v.length + ' {\n\t\t\ta: ' + list(v) + '\n\t\t}\n' +
          '\t\tPolygonVertexIndex: *' + pvi.length + ' {\n\t\t\ta: ' + pvi.join(",") + '\n\t\t}\n' +
          '\t\tGeometryVersion: 124\n\t}');
        conns.push("\tC: \"OO\"," + gid + "," + mid);
        geoms++; meshCount++;
        var c = n.color || [0.8, 0.8, 0.8], mid2 = matId(i);
        objs.push('\tMaterial: ' + mid2 + ', ' + q("Material::" + (n.name || "Material")) + ', "" {\n' +
          '\t\tVersion: 102\n\t\tShadingModel: "phong"\n\t\tProperties70:  {\n' +
          '\t\t\tP: "DiffuseColor", "Color", "", "A", ' + list(c) + '\n\t\t}\n\t}');
        conns.push("\tC: \"OO\"," + mid2 + "," + mid);
        mats++;
      }
    });

    var counts = { Model: nodes.length, Geometry: geoms, Material: mats };
    out.push('; FBX 7.4.0 project file', '; Gerado pela Forja de Personagens', '');
    out.push('FBXHeaderExtension:  {\n\tFBXHeaderVersion: 1003\n\tFBXVersion: 7400\n\tCreator: "Forja de Personagens"\n}');
    out.push('GlobalSettings:  {\n\tVersion: 1000\n\tProperties70:  {\n' +
      '\t\tP: "UpAxis", "int", "Integer", "",1\n\t\tP: "UpAxisSign", "int", "Integer", "",1\n' +
      '\t\tP: "FrontAxis", "int", "Integer", "",2\n\t\tP: "FrontAxisSign", "int", "Integer", "",1\n' +
      '\t\tP: "CoordAxis", "int", "Integer", "",0\n\t\tP: "CoordAxisSign", "int", "Integer", "",1\n' +
      '\t\tP: "UnitScaleFactor", "double", "Number", "",100\n\t}\n}');
    out.push('Definitions:  {\n\tVersion: 100\n\tCount: ' + (nodes.length + geoms + mats) + '\n' +
      '\tObjectType: "Model" {\n\t\tCount: ' + counts.Model + '\n\t}\n' +
      '\tObjectType: "Geometry" {\n\t\tCount: ' + counts.Geometry + '\n\t}\n' +
      '\tObjectType: "Material" {\n\t\tCount: ' + counts.Material + '\n\t}\n}');
    out.push('Objects:  {\n' + mdl.join("\n") + "\n" + objs.join("\n") + "\n}");
    out.push('Connections:  {\n' + conns.join("\n") + "\n}");
    return out.join("\n") + "\n";
  }

  var api = { write: write };
  root.ForjaFbx = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
