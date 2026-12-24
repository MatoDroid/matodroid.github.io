// Plynulosť mapy: terén po štvorcoch 125 m (výpočet vo workeri), delenie veľkých sietí na časti, spájanie drobných sietí podľa materiálu.
// Zblízka sa kreslí presne to isté ako predtým; šetrí sa na tom, čo kamera nevidí alebo čo je ďaleko.
window.RYCHLOST = (function () {
  const T = THREE, C = 125;                       // hrana štvorca v bunkách mriežky dlaždice
  const NEAR = [160, 1100];                       // do tejto vzdialenosti plný krok mriežky (dlaždica 1 m / 4 m), ďalej každý druhý bod
  // ---------------------------------------------------------------- výšky a normály z PNG (beží vo workeri)
  function spocitaj(p, w, h, zr, s) {
    const n = w * h, H = new Float32Array(n), N = new Int16Array(n * 2), sc = zr / 65535;
    for (let i = 0; i < n; i++) H[i] = p[i * 4 + 2] > 128 ? ((p[i * 4] << 8) | p[i * 4 + 1]) * sc : NaN;
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
      const q = i * w + j, y = H[q], c = y === y ? y : 0; let l = c, r = c, u = c, d = c, v;
      if (j > 0 && (v = H[q - 1]) === v) l = v; if (j < w - 1 && (v = H[q + 1]) === v) r = v; if (i > 0 && (v = H[q - w]) === v) u = v; if (i < h - 1 && (v = H[q + w]) === v) d = v;
      const nx = (l - r) / (2 * s), nz = (u - d) / (2 * s), k = 32767 / Math.sqrt(nx * nx + 1 + nz * nz); N[q * 2] = Math.round(nx * k); N[q * 2 + 1] = Math.round(nz * k);
    }
    return { H, N, w, h };
  }
  const FN = `const spocitaj=${spocitaj.toString()};
    onmessage=async e=>{const {id,url,zr,s}=e.data;try{const r=await fetch(url);if(!r.ok)throw new Error(url);const b=await createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
    const c=new OffscreenCanvas(b.width,b.height),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0);const o=spocitaj(x.getImageData(0,0,b.width,b.height).data,b.width,b.height,zr,s);b.close();o.id=id;postMessage(o,[o.H.buffer,o.N.buffer]);}catch(x){postMessage({id,err:String(x&&x.message||x)});}};`;
  let W = null, wid = 0; const cakaju = new Map();
  try { if (window.Worker && window.OffscreenCanvas && window.createImageBitmap) { W = new Worker(URL.createObjectURL(new Blob([FN], { type: 'text/javascript' }))); W.onmessage = e => { const p = cakaju.get(e.data.id); cakaju.delete(e.data.id); if (p) p(e.data); }; W.onerror = () => { W = null; cakaju.forEach(p => p({ err: 'worker' })); cakaju.clear(); }; } } catch (e) { W = null; }
  function naHlavnom(url, zr, s) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); ok(spocitaj(x.getImageData(0, 0, i.width, i.height).data, i.width, i.height, zr, s)); }; i.onerror = () => no(new Error(url)); i.src = url; }); }
  async function vysky(url, zr, s) {
    if (W) { const u = new URL(url, location.href).href, o = await new Promise(r => { const id = ++wid; cakaju.set(id, r); W.postMessage({ id, url: u, zr, s }); }); if (!o.err) return { H: o.H, N: o.N, w: o.w, h: o.h }; }
    return naHlavnom(url, zr, s);
  }
  // ---------------------------------------------------------------- textúry: obrázok sa rozbalí mimo hlavného vlákna (inak 100 ms zaseknutie pri každej 2K textúre)
  const vieBmp = (async () => { try { const c = document.createElement('canvas'); c.width = 1; c.height = 2; const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#00f'; x.fillRect(0, 1, 1, 1); const b = await createImageBitmap(c, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }); x.clearRect(0, 0, 1, 2); x.drawImage(b, 0, 0); return x.getImageData(0, 0, 1, 1).data[2] > 200; } catch (e) { return false; } })();
  const TL = new T.TextureLoader();
  function textura(url, hotovo, chyba) {          // ako TextureLoader.load; obrázok je už preklopený (t.preklop), preto flipY = false
    const t = new T.Texture(), zle = e => { if (chyba) chyba(e); };
    vieBmp.then(async v => {
      if (!v) return TL.load(url, q => { t.image = q.image; t.needsUpdate = true; if (hotovo) hotovo(t); }, undefined, zle);
      const r = await fetch(url); if (!r.ok) throw new Error(url); const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      t.image = b; t.flipY = false; t.preklop = true; t.needsUpdate = true; t.addEventListener('dispose', () => b.close()); if (hotovo) hotovo(t);
    }).catch(zle);
    return t;
  }
  // ---------------------------------------------------------------- rozdelenie práce do snímok
  let snimka = 0;
  const dalsia = () => new Promise(r => { if (document.hidden) return setTimeout(r, 0); requestAnimationFrame(r); setTimeout(r, 60); });   // pri pomalom kreslení nečaká dlhšie než 60 ms
  async function dych(limit) { const n = performance.now(); if (n - snimka > 60) snimka = n; if (n - snimka < (limit || 5)) return; await dalsia(); snimka = performance.now(); }
  // ---------------------------------------------------------------- štvorec terénu
  const IDX = new Map();                          // spoločné indexy pre rovnako veľké štvorce bez dier
  const osi = (n, s) => { const a = []; for (let i = 0; i < n; i += s) a.push(i); a.push(n); return a; };
  function indexy(nx, nz, diera) {                // nx, nz = počet vrcholov; za mriežkou je sukňa: horný, dolný, ľavý, pravý okraj
    const key = nx + '_' + nz; if (!diera && IDX.has(key)) return IDX.get(key); const o = [], ok = q => !diera || !diera[q];
    for (let i = 0; i < nz - 1; i++) for (let j = 0; j < nx - 1; j++) { const a = i * nx + j, b = a + 1, c = a + nx, d = c + 1; if (ok(a) && ok(b) && ok(c) && ok(d)) o.push(a, c, b, b, c, d); }
    let v = nx * nz; const okraj = (m, f) => { for (let k = 0; k < m - 1; k++) { const a = f(k), b = f(k + 1); if (ok(a) && ok(b)) o.push(a, v + k, b, b, v + k, v + k + 1); } v += m; };
    okraj(nx, k => k); okraj(nx, k => nz * nx - 1 - k); okraj(nz, k => (nz - 1 - k) * nx); okraj(nz, k => k * nx + nx - 1);
    const r = new T.BufferAttribute(new Uint16Array(o), 1); if (!diera) IDX.set(key, r); return r;
  }
  function stvorec(q, krok) {
    const { hd, s, x0, z0, j0, i0, cj, ci } = q, { H, N, w } = hd, J = osi(cj, krok), I = osi(ci, krok), nx = J.length, nz = I.length, nv = nx * nz, n = nv + 2 * (nx + nz);
    const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), uv = new Float32Array(n * 2); let lo = 1e9, hi = -1e9, diera = null, plne = 0;
    for (let i = 0, k = 0; i < nz; i++) for (let j = 0; j < nx; j++, k++) {
      const gj = j0 + J[j], gi = i0 + I[i], g = gi * w + gj; let y = H[g]; if (y !== y) { (diera || (diera = new Uint8Array(nv)))[k] = 1; y = 0; } else { plne++; if (y < lo) lo = y; if (y > hi) hi = y; }
      pos[k * 3] = x0 + gj * s; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z0 + gi * s; const a = N[g * 2], b = N[g * 2 + 1]; nor[k * 4] = a; nor[k * 4 + 1] = Math.sqrt(Math.max(0, 1073676289 - a * a - b * b)); nor[k * 4 + 2] = b;
      uv[k * 2] = (gj * s + 0.5) / 1001; uv[k * 2 + 1] = 1 - (gi * s + 0.5) / 1001;
    }
    if (!plne) return null;
    let v = nv; const sk = q.sukna, kop = g => { pos[v * 3] = pos[g * 3]; pos[v * 3 + 1] = pos[g * 3 + 1] - sk; pos[v * 3 + 2] = pos[g * 3 + 2]; nor[v * 4] = nor[g * 4]; nor[v * 4 + 1] = nor[g * 4 + 1]; nor[v * 4 + 2] = nor[g * 4 + 2]; uv[v * 2] = uv[g * 2]; uv[v * 2 + 1] = uv[g * 2 + 1]; v++; };
    for (let k = 0; k < nx; k++) kop(k); for (let k = 0; k < nx; k++) kop(nv - 1 - k); for (let k = 0; k < nz; k++) kop((nz - 1 - k) * nx); for (let k = 0; k < nz; k++) kop(k * nx + nx - 1);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(indexy(nx, nz, diera)); g.userData.diera = !!diera;
    const ax = x0 + j0 * s, bx = ax + cj * s, az = z0 + i0 * s, bz = az + ci * s, c = new T.Vector3((ax + bx) / 2, (lo - sk + hi) / 2, (az + bz) / 2); g.boundingSphere = new T.Sphere(c, Math.hypot(bx - ax, hi - lo + sk, bz - az) / 2);
    return g;
  }
  // po nahratí do grafiky netreba kópiu v pamäti procesora
  function uvolni(g) { for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; }); }
  const krokPre = (q, cam, teraz) => { if (q.k0 > 1) return 1; const L = NEAR[q.k0], d = Math.hypot(Math.max(q.ax - cam.x, 0, cam.x - q.bx), Math.max(q.lo - cam.y, 0, cam.y - q.hi), Math.max(q.az - cam.z, 0, cam.z - q.bz)); return d < L || (teraz === 1 && d < L * 1.2) ? 1 : 2; };
  // celá dlaždica: skupina štvorcov; g.material je spoločný materiál (používa ho zvyšok mapy)
  async function teren(hd, k, s, x0, z0, mat, cam, zivy) {
    const g = new T.Group(); g.material = mat; g.userData.st = []; g.matrixAutoUpdate = false;
    const m = Math.max(1, Math.round((hd.w - 1) / C)), pj = Math.ceil((hd.w - 1) / m), pi = Math.ceil((hd.h - 1) / m);
    for (let i0 = 0; i0 < hd.h - 1; i0 += pi) for (let j0 = 0; j0 < hd.w - 1; j0 += pj) {
      const q = { hd, s, x0, z0, j0, i0, cj: Math.min(pj, hd.w - 1 - j0), ci: Math.min(pi, hd.h - 1 - i0), k0: k, sukna: k ? 14 : i0 && j0 && i0 + pi < hd.h - 1 && j0 + pj < hd.w - 1 ? 1.2 : 3, mesh: null, krok: 0 };
      q.ax = x0 + j0 * s; q.bx = q.ax + q.cj * s; q.az = z0 + i0 * s; q.bz = q.az + q.ci * s; q.lo = 1e9; q.hi = -1e9;
      for (let i = 0; i <= q.ci; i += 5) for (let j = 0; j <= q.cj; j += 5) { const y = hd.H[(i0 + i) * hd.w + j0 + j]; if (y < q.lo) q.lo = y; if (y > q.hi) q.hi = y; }
      nastav(g, q, krokPre(q, cam, 0)); if (q.mesh || q.krok) g.userData.st.push(q); await dych(); if (zivy && !zivy()) { zrus(g); return null; }
    }
    return g;
  }
  function nastav(g, q, krok) {
    const ge = stvorec(q, krok); q.krok = krok; if (!ge) { q.prazdny = 1; return; } uvolni(ge);
    if (q.mesh) { const st = q.mesh.geometry; q.mesh.geometry = ge; vyhod(st); return; }
    const m = q.mesh = new T.Mesh(ge, g.material); m.matrixAutoUpdate = false; m.receiveShadow = m.castShadow = true; m.userData.rlOwn = true; m.userData.teren = 1; g.add(m);
  }
  const vyhod = g => { if (!g.userData.diera) g.index = null; g.dispose(); };   // spoločné indexy ostávajú v grafike
  function zrus(g) { if (!g) return; (g.userData.st || []).forEach(q => { if (q.mesh) vyhod(q.mesh.geometry); q.mesh = null; }); g.userData.st = []; }
  // volá sa v každej snímke: najviac 4 ms práce, najprv najbližšie štvorce
  let poslC = 0; const fronta = [];
  function obnov(tiles, cam, now) {
    if (now - poslC > 150) { poslC = now; fronta.length = 0; tiles.forEach(t => { if (t.obj && t.obj.userData.dal) for (const o of t.obj.userData.dal) { const b = o.geometry.boundingSphere; o.layers.mask = b.center.distanceTo(cam) - b.radius < 450 ? 1 : 0; } if (t.lod < 0 || t.lod > 1 || !t.mesh || !t.mesh.userData.st) return; for (const q of t.mesh.userData.st) { if (q.prazdny) continue; const k = krokPre(q, cam, q.krok); if (k !== q.krok) fronta.push([t.mesh, q, k, Math.hypot((q.ax + q.bx) / 2 - cam.x, (q.az + q.bz) / 2 - cam.z)]); } }); fronta.sort((a, b) => b[3] - a[3]); }
    const t0 = performance.now(); while (fronta.length && performance.now() - t0 < 4) { const [g, q, k] = fronta.pop(); if (q.mesh) nastav(g, q, k); }
  }
  // ---------------------------------------------------------------- veľké siete z GLB: rovnaké vrcholy, trojuholníky zoradené do štvorcov, každý štvorec sa dá vynechať zvlášť
  async function rozdel(root) {
    root.updateMatrixWorld(true); const L = []; root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.children.length) L.push(o); });
    for (const o of L) {
      await dych(); const g = o.geometry, A = g.attributes.position, I = g.index; if (!I || I.count / 3 < 12000 || A.isInterleavedBufferAttribute) { o.matrixAutoUpdate = false; continue; }
      const a = A.array, ix = I.array, n = ix.length / 3 | 0, hrana = n < 60000 ? 500 : 250, e = o.matrixWorld.elements, bx = new Int32Array(n), m = new Map(), sc = A.normalized ? 1 / 32767 : 1;
      for (let t = 0; t < n; t++) { const p = ix[t * 3] * 3, x = a[p] * sc, y = a[p + 1] * sc, z = a[p + 2] * sc, c = Math.floor((e[0] * x + e[4] * y + e[8] * z + e[12]) / hrana), d = Math.floor((e[2] * x + e[6] * y + e[10] * z + e[14]) / hrana), k = c * 4096 + d; bx[t] = k; m.set(k, (m.get(k) || 0) + 1); }
      if (m.size < 2) { o.matrixAutoUpdate = false; continue; }
      const zac = new Map(), pis = new Map(); let s = 0; m.forEach((c, k) => { zac.set(k, s); pis.set(k, s); s += c; });
      const out = new ix.constructor(n * 3); for (let t = 0; t < n; t++) { const w = pis.get(bx[t]); pis.set(bx[t], w + 1); out[w * 3] = ix[t * 3]; out[w * 3 + 1] = ix[t * 3 + 1]; out[w * 3 + 2] = ix[t * 3 + 2]; }
      const spol = new T.BufferAttribute(out, 1), par = o.parent, b = new T.Box3(), v = new T.Vector3();
      await dych();
      for (const [k, c] of m) {
        await dych(); const q = new T.BufferGeometry(); for (const nm in g.attributes) q.setAttribute(nm, g.attributes[nm]); q.setIndex(spol); const z = zac.get(k); q.setDrawRange(z * 3, c * 3);
        b.makeEmpty(); for (let i = z * 3; i < (z + c) * 3; i++) b.expandByPoint(v.fromBufferAttribute(A, out[i])); q.boundingBox = b.clone(); q.boundingSphere = b.getBoundingSphere(new T.Sphere());
        const p = new T.Mesh(q, o.material); p.name = o.name; p.position.copy(o.position); p.quaternion.copy(o.quaternion); p.scale.copy(o.scale); p.updateMatrix(); p.matrixAutoUpdate = false; p.renderOrder = o.renderOrder; p.visible = o.visible; Object.assign(p.userData, o.userData); par.add(p);
      }
      par.remove(o);
    }
    root.updateMatrixWorld(true); root.userData.dal = []; root.traverse(o => { if (o.isMesh && /^Kolajnice/.test(o.material.name || '')) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); root.userData.dal.push(o); } });   // koľajnica je zo 450 m tenšia než štvrtina pixela
    return root;
  }
  // ---------------------------------------------------------------- atlas: textúry modelu v pôvodnom rozlíšení na jednom plátne, opakovanie sa rieši v shaderi
  const PAD = 8;
  function atlas(maps, opak) {                    // maps: textúry; opak: množina tých, ktoré sa opakujú -> {tex, r: Map(textúra -> [u, v, šírka, výška])}
    const L = [...maps].sort((a, b) => b.image.height - a.image.height); let S = 0, poz = null, H = 0;
    for (S of [512, 1024, 2048, 4096]) {
      let x = 0, y = 0, rad = 0; poz = []; let ok = true;
      for (const t of L) { const w = t.image.width + 2 * PAD, h = t.image.height + 2 * PAD; if (w > S) { ok = false; break; } if (x + w > S) { x = 0; y += rad; rad = 0; } poz.push([x + PAD, y + PAD]); x += w; rad = Math.max(rad, h); if (y + h > S) { ok = false; break; } }
      if (ok) { H = Math.min(S, Math.ceil((y + rad) / 64) * 64); break; } poz = null;
    }
    if (!poz) return null; const c = document.createElement('canvas'); c.width = S; c.height = H; const x = c.getContext('2d'), r = new Map();
    L.forEach((t, i) => { const im = t.image, [a, b] = poz[i], w = im.width, h = im.height;
      x.save(); x.translate(a, b); x.beginPath(); x.rect(-PAD, -PAD, w + 2 * PAD, h + 2 * PAD); x.clip();
      if (opak.has(t)) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) x.drawImage(im, dx, dy); } else { x.drawImage(im, -PAD, -PAD, w + 2 * PAD, h + 2 * PAD); x.clearRect(0, 0, w, h); x.drawImage(im, 0, 0); }
      x.restore(); r.set(t, [a / S, b / H, w / S, h / H]); });
    const t0 = L[0], tex = new T.CanvasTexture(c); tex.flipY = false; tex.encoding = t0.encoding; tex.anisotropy = Math.max(4, t0.anisotropy); return { tex, r };
  }
  function atlasMat(m) {
    m.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec4 rct;\nvarying vec4 vRct;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRct = rct;');
      s.fragmentShader = 'varying vec4 vRct;\n' + s.fragmentShader.replace('#include <map_fragment>', `vec2 rSz = vec2(abs(vRct.z), vRct.w), rUv = vRct.z < 0.0 ? clamp(vUv, 0.0, 1.0) : fract(vUv);
vec4 texelColor = mapTexelToLinear(texture2DGradEXT(map, vRct.xy + rUv * rSz, dFdx(vUv) * rSz, dFdy(vUv) * rSz)); diffuseColor *= texelColor;`);
    };
    m.customProgramCacheKey = () => 'atlas';
  }
  // ---------------------------------------------------------------- spojenie drobných sietí s rovnakým vzhľadom do jednej (farba ide do vrcholov)
  // časti novej dlaždice sa do grafiky nahrajú postupne (asi 1,5 MB na snímku), nie všetky v jednej snímke
  function postupne(root) {
    const L = [], vid = new Set(); root.traverse(o => { if (o.isMesh && o.layers.mask) { L.push(o); o.layers.mask = 0; } });
    const krok = () => { let b = 0; while (L.length && b < 1.5e6) { const o = L.shift(); o.layers.mask = 1; for (const k in o.geometry.attributes) { const a = o.geometry.attributes[k]; if (a.array && !vid.has(a)) { vid.add(a); b += a.array.byteLength; } } } if (L.length) dalsia().then(krok); };
    krok(); return root;
  }
  function spoj(root, nechaj, svieti, at) {   // at = smie sa použiť atlas (WebGL2)
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), G = new Map(), von = [];
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.visible || (nechaj && nechaj.has(o)) || o.children.length || o.geometry.morphAttributes.position) return; const m = o.material, u = t => t ? t.uuid : '';
      const doAt = at && m.map && m.map.image && m.map.wrapS !== T.MirroredRepeatWrapping && m.map.wrapT !== T.MirroredRepeatWrapping && Math.max(m.map.image.width, m.map.image.height) <= 2048, key = [m.type, doAt ? 'atlas' + m.map.encoding + m.map.flipY : u(m.map), u(m.normalMap), u(m.roughnessMap), u(m.metalnessMap), u(m.emissiveMap), u(m.aoMap), u(m.alphaMap), m.transparent, m.opacity, m.side, m.alphaTest, m.depthWrite, m.polygonOffset, m.polygonOffsetFactor, m.emissive ? m.emissive.getHex() : 0, m.roughness === undefined ? '' : m.roughness.toFixed(1), m.metalness, m.flatShading, m.normalScale ? m.normalScale.x : 0, svieti && svieti.has(m), !!o.geometry.attributes.normal].join('|');
      if (!G.has(key)) G.set(key, []); G.get(key).push(o); von.push(o);
    });
    if (G.size >= von.length) return root;
    G.forEach(L => {
      if (L.length < 2) return; let nv = 0, ni = 0; for (const o of L) { nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
      const m0 = L[0].material, uvs = !!(m0.map || m0.normalMap || m0.emissiveMap || m0.alphaMap), hasN = !!L[0].geometry.attributes.normal, pos = new Float32Array(nv * 3), nor = hasN && new Float32Array(nv * 3), uv = uvs && new Float32Array(nv * 2), col = new Uint16Array(nv * 4), ix = new Uint32Array(ni), v = new T.Vector3(), M = new T.Matrix4(), N = new T.Matrix3(); let a = 0, b = 0;
      const maps = new Set(L.map(o => o.material.map).filter(Boolean)), opak = new Set(); let AT = null;
      if (maps.size > 1) {
        for (const o of L) { const U = o.geometry.attributes.uv; if (U) for (let i = 0; i < U.count; i++) { const p = U.getX(i), q = U.getY(i); if (p < -0.01 || p > 1.01 || q < -0.01 || q > 1.01) { opak.add(o.material.map); break; } } }
        AT = atlas(maps, opak); if (!AT) return;   // nezmestí sa: ostane po starom
      }
      const rct = AT && new Float32Array(nv * 4);
      const f16 = x => Math.max(0, Math.min(65535, Math.round(x * 65535)));
      for (const o of L) {
        const g = o.geometry, P = g.attributes.position, Q = g.attributes.normal, U = g.attributes.uv, K = o.material.vertexColors && g.attributes.color, c = o.material.color, nk = K && K.normalized ? 1 / (K.array instanceof Uint8Array ? 255 : 65535) : 1; M.multiplyMatrices(inv, o.matrixWorld); N.getNormalMatrix(M); const zrk = M.determinant() < 0;
        const rr = AT && AT.r.get(o.material.map), zn = rr && !opak.has(o.material.map) ? -1 : 1;
        for (let i = 0; i < P.count; i++) { const w = a + i; if (rr) { rct[w * 4] = rr[0]; rct[w * 4 + 1] = rr[1]; rct[w * 4 + 2] = rr[2] * zn; rct[w * 4 + 3] = rr[3]; } v.fromBufferAttribute(P, i).applyMatrix4(M); pos[w * 3] = v.x; pos[w * 3 + 1] = v.y; pos[w * 3 + 2] = v.z; if (nor && Q) { v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize(); nor[w * 3] = v.x; nor[w * 3 + 1] = v.y; nor[w * 3 + 2] = v.z; } if (uv && U) { uv[w * 2] = U.getX(i); uv[w * 2 + 1] = U.getY(i); }
          col[w * 4] = f16(c.r * (K ? K.getX(i) * nk : 1)); col[w * 4 + 1] = f16(c.g * (K ? K.getY(i) * nk : 1)); col[w * 4 + 2] = f16(c.b * (K ? K.getZ(i) * nk : 1)); col[w * 4 + 3] = 65535; }
        const I = g.index, n = I ? I.count : P.count; for (let i = 0; i < n; i += 3) { const p = I ? I.getX(i) : i, q = I ? I.getX(i + 1) : i + 1, r = I ? I.getX(i + 2) : i + 2; ix[b++] = a + p; ix[b++] = a + (zrk ? r : q); ix[b++] = a + (zrk ? q : r); } a += P.count;
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new T.BufferAttribute(nor, 3)); if (uv) g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('color', new T.BufferAttribute(col, 4, true)); if (rct) g.setAttribute('rct', new T.BufferAttribute(rct, 4)); g.setIndex(new T.BufferAttribute(ix, 1)); g.computeBoundingSphere();
      const m = m0.clone(); m.color.setRGB(1, 1, 1); m.vertexColors = true; m.name = m0.name; if (AT) { m.map = AT.tex; atlasMat(m); maps.forEach(t => { t.dispose(); if (t.image.close) t.image.close(); }); } if (svieti && svieti.has(m0)) svieti.add(m); const s = new T.Mesh(g, m); s.name = L[0].name; s.renderOrder = L[0].renderOrder; s.userData.spojene = 1; s.matrixAutoUpdate = false; root.add(s); L.forEach(o => o.parent.remove(o));
    });
    return root;
  }
  // ---------------------------------------------------------------- poradie kreslenia: odpredu dozadu po pásmach, terén na konci pásma (zakryté pixely sa potom nepočítajú)
  function zorad(renderer, camera) {
    let sn = 0, posl = null; const cp = new T.Vector3();
    const kluc = o => { const u = o.userData; if (u._sn === sn) return u._d; u._sn = sn; const s = o.geometry && o.geometry.boundingSphere; let d; if (o.isInstancedMesh || !s || !(s.radius > 0)) d = o.frustumCulled ? 1 : 3; else { cp.copy(s.center).applyMatrix4(o.matrixWorld); const r = Math.max(1, cp.distanceTo(camera.position) - s.radius); d = r < 60 ? 1 : r < 200 ? 2 : r < 500 ? 3 : r < 1200 ? 4 : 5; } return u._d = d * 2 + (u.teren ? 1 : 0); };
    renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || kluc(a.object) - kluc(b.object) || a.program.id - b.program.id || a.material.id - b.material.id || a.z - b.z || a.id - b.id);
    return () => { sn++; };
  }
  return { textura, zorad, postupne, vysky, teren, zrus, obnov, rozdel, spoj, dych, dalsia, NEAR };
})();
