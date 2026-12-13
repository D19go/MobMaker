  /* ---------- importação unificada ----------
     Todo arquivo ou texto que entra na Forja passa por aqui: o tipo é reconhecido pelo CONTEÚDO (não só pela extensão)
     e vai para o importador que já existia para ele. Só há formatos que o app já sabe ler:
       .glb                       -> corpo com esqueleto (modo Personagem) ou peça (Criador Livre)
       JSON de personagem         -> modo Personagem
       JSON de criatura (.criatura.json) -> Criador Livre
       JSON de clipe de animação  -> editor de keyframes do modo Personagem */
  var IMP_MAX = 60 * 1024 * 1024;
  function impDecode(u8) {
    try { if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(u8); } catch (e) { /* cai no manual */ }
    var s = "";
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    try { return decodeURIComponent(escape(s)); } catch (e2) { return s; }
  }
  function impKindOfData(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return "desconhecido";
    if (Array.isArray(d.instances)) return "criatura";
    if (Array.isArray(d.keyframes)) return "clipe";
    if ((d.parts && typeof d.parts === "object") || typeof d.base === "string" || typeof d.species === "string") return "personagem";
    if (d.asset && typeof d.asset === "object" && (d.meshes || d.nodes || d.scenes)) return "gltf";
    return "desconhecido";
  }
  /* reconhece o conteúdo: { kind: "glb" | "json" | erro, text?, jsonKind? } */
  function impSniff(buf, name) {
    var u8 = new Uint8Array(buf);
    if (!u8.length) return { kind: "vazio" };
    if (u8.length >= 4 && u8[0] === 0x67 && u8[1] === 0x6C && u8[2] === 0x54 && u8[3] === 0x46) return { kind: "glb" };
    if (u8.length >= 4 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return { kind: "png" };
    if (u8.length >= 2 && u8[0] === 0x50 && u8[1] === 0x4B) return { kind: "zip" };
    var text = impDecode(u8.subarray(0, Math.min(u8.length, IMP_MAX)));
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var first = text.replace(/^\s+/, "").charAt(0);
    if (first === "{" || first === "[") {
      var data;
      try { data = JSON.parse(text); } catch (e) { return { kind: "json-invalido", text: text }; }
      return { kind: "json", text: text, jsonKind: impKindOfData(data) };
    }
    if (/\.glb$/i.test(name || "")) return { kind: "glb" };  /* extensão diz GLB: o leitor de GLB explica o que está errado */
    return { kind: "desconhecido" };
  }
  function impMsg(name, msg) { toast((name ? name + ": " : "") + msg); }
  function impClip(text) {
    var r = KF.sanitize(text);
    if (!r.ok) { toast(r.error); return false; }
    kfEnter(); kfT = 0; kfEdited = {};
    kfApply(r.clip, r.notices.length ? r.notices.join(" ") : "Clipe carregado.");
    return true;
  }
  /* ctx: tipo esperado pelo lugar onde o texto foi colado ("personagem" | "criatura" | "clipe"); sem ctx é arquivo */
  function impText(text, ctx, name) {
    var kind, data;
    try { data = JSON.parse(text); kind = impKindOfData(data); } catch (e) { kind = "invalido"; }
    if (kind === "invalido") { impMsg(name, "o texto não é um JSON válido."); return false; }
    if (kind === "gltf") { impMsg(name, "isto é um .gltf em texto; a Forja lê só .glb (binário). Exporte o modelo como .glb."); return false; }
    if (kind === "desconhecido") {
      if (!ctx) { impMsg(name, "não reconheci este JSON: ele não é um personagem, uma criatura do Criador Livre nem um clipe de animação."); return false; }
      kind = ctx;  /* deixa o importador do lugar dar a própria mensagem de erro */
    }
    var wasFree = !!freeOn;
    if (kind === "criatura") {
      if (!freeOn) freeSetMode(true);
      if (!freeOn) { impMsg(name, "não consegui abrir o Criador Livre para carregar esta criatura."); return false; }
      freeLoadText(text);
      if (!wasFree) toast("Abri o Criador Livre para carregar a criatura.");
      return true;
    }
    if (freeOn) freeSetMode(false);
    if (freeOn) { impMsg(name, "não consegui voltar ao modo Personagem."); return false; }
    if (kind === "clipe") { var ok = impClip(text); if (ok && wasFree) toast("Abri o modo Personagem para carregar o clipe."); return ok; }
    var r = C.sanitize(text);
    if (!r.ok) { impMsg(name, r.error); return false; }
    var notes = r.notices.length ? r.notices.slice() : ["Personagem carregado."];
    if (wasFree) notes.push("Abri o modo Personagem para carregar.");
    commit(r.character, notes);
    return true;
  }
  var impGlbBodyUsed = false;
  function impBuffer(buf, name) {
    var s = impSniff(buf, name);
    if (s.kind === "glb") {
      if (freeOn) {
        if (buf.byteLength > 40 * 1024 * 1024) { impMsg(name, "arquivo muito grande (limite de 40 MB)."); return false; }
        freeReadGLB(buf, name);
      } else {
        if (impGlbBodyUsed) { impMsg(name, "o modo Personagem usa um corpo GLB por vez; este arquivo foi ignorado."); return false; }
        impGlbBodyUsed = true;
        glbRead(buf, name);
      }
      return true;
    }
    if (s.kind === "json") return impText(s.text, null, name);
    if (s.kind === "json-invalido") { impMsg(name, "o JSON está corrompido ou incompleto e não pôde ser lido."); return false; }
    if (s.kind === "vazio") { impMsg(name, "o arquivo está vazio."); return false; }
    if (s.kind === "png") { impMsg(name, "PNG é só uma imagem (exportação). A Forja não consegue abrir imagens; use .glb ou .json."); return false; }
    if (s.kind === "zip") { impMsg(name, "arquivos compactados (.zip) não são lidos. Extraia e envie o .glb ou o .json."); return false; }
    impMsg(name, "formato não reconhecido. A Forja abre .glb e .json (personagem, criatura do Criador Livre ou clipe de animação).");
    return false;
  }
  function impReadFile(f, cb) {
    if (f.size > IMP_MAX) { impMsg(f.name, "arquivo muito grande (limite de 60 MB)."); return; }
    var fail = function () { impMsg(f.name, "não consegui ler o arquivo."); };
    if (f.arrayBuffer) f.arrayBuffer().then(cb, fail);
    else { var fr = new FileReader(); fr.onload = function () { cb(fr.result); }; fr.onerror = fail; fr.readAsArrayBuffer(f); }
  }
  function impFiles(list) {
    var files = list ? Array.prototype.slice.call(list) : [];
    impGlbBodyUsed = false;
    files.forEach(function (f) { impReadFile(f, function (buf) { impBuffer(buf, f.name || ""); }); });
    return files.length;
  }
