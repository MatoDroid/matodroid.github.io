// Realistické stromy pre režim ?realita: skutočné polohy (stromy_body.bin), procedurálne 3D vetvy zblízka,
// v diaľke krížené plochy s obrázkom toho istého stromu (vykresleným pri štarte), ročné obdobie podľa dátumu
// (listnaté v zime bez lístia, na jeseň sfarbené), pohyb vo vetre, tiene.
window.RL_TREES = function (A) {
  const { renderer, scene, controls } = A;
  const NEAR = A.treeNear || 260, FAR = 2600, REBUILD = A.treeNear ? 20 : 60;

  // ---------- náhoda so semienkom
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // ---------- textúry kôry, listov a ihličia (kreslené na plátno)
  function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
  const barkTex = canvasTex(128, 256, (x, w, h) => {
    x.fillStyle = '#5a4a3c'; x.fillRect(0, 0, w, h); const r = rng(3);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${30 + r() * 40 | 0},${25 + r() * 30 | 0},${20 + r() * 25 | 0},${0.35 + r() * 0.4})`; x.fillRect(r() * w, r() * h, 2 + r() * 5, 12 + r() * 40); }
    for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(160,150,135,${0.15 + r() * 0.2})`; x.fillRect(r() * w, r() * h, 1 + r() * 3, 6 + r() * 20); }
  });
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  const leafTex = (pal) => canvasTex(256, 256, (x, w, h) => {
    const r = rng(11);
    for (let i = 0; i < 420; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * w * 0.46, px = w / 2 + Math.cos(a) * d, py = h / 2 + Math.sin(a) * d, c = pal[r() * pal.length | 0];
      x.save(); x.translate(px, py); x.rotate(r() * Math.PI * 2); x.fillStyle = c; x.globalAlpha = 0.95;
      x.beginPath(); x.ellipse(0, 0, 4 + r() * 4, 9 + r() * 6, 0, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(0, -12); x.lineTo(0, 12); x.stroke(); x.restore();
    }
  });
  // zimné konáriky: vetvička vyrastá zo spodku obrázka; vlastné zmenšeniny držia krytie, aby sa v diaľke nerozpadla na bodky
  const twigTex = (() => {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = rng(17); x.lineCap = 'round';
    function tw(px, py, a, len, wd, d) {
      let qx = px, qy = py; const n = 3;
      for (let k = 0; k < n; k++) { const ox = qx, oy = qy; a += (r() - 0.5) * 0.28 + (-Math.PI / 2 - a) * 0.05; qx += Math.cos(a) * len / n; qy += Math.sin(a) * len / n; const g = r() * 26 | 0;
        x.strokeStyle = `rgb(${78 + g},${64 + g},${54 + g * 0.8 | 0})`; x.lineWidth = Math.max(1.5, wd * (1 - 0.25 * k / n)); x.beginPath(); x.moveTo(ox, oy); x.lineTo(qx, qy); x.stroke();
        if (d < 4 && r() < 0.75) tw(qx, qy, a + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.45), len * (0.5 + r() * 0.18), wd * 0.6, d + 1); }
      if (d < 4) { tw(qx, qy, a - 0.2 - r() * 0.3, len * 0.66, wd * 0.62, d + 1); tw(qx, qy, a + 0.2 + r() * 0.3, len * 0.66, wd * 0.62, d + 1); }
    }
    tw(S / 2, S - 1, -Math.PI / 2, S * 0.34, 7, 0);
    const mips = [c], cover = A => { let n = 0; for (let i = 3; i < A.length; i += 4) if (A[i] > 115) n++; return n / (A.length / 4); };
    const fill = (cv, want) => { const g = cv.getContext('2d'), im = g.getImageData(0, 0, cv.width, cv.height), D = im.data; let k = 1;
      if (want) { let lo = 1, hi = 12; for (let t = 0; t < 12; t++) { k = (lo + hi) / 2; let n = 0; for (let i = 3; i < D.length; i += 4) if (D[i] * k > 115) n++; if (n / (D.length / 4) < want) lo = k; else hi = k; } }
      for (let i = 0; i < D.length; i += 4) { if (D[i + 3] < 8) { D[i] = 88; D[i + 1] = 74; D[i + 2] = 62; } D[i + 3] = Math.min(255, D[i + 3] * k); } return im; };
    const w0 = cover(x.getImageData(0, 0, S, S).data), ims = [fill(c, 0)];
    for (let s = S / 2; s >= 1; s /= 2) { const m = document.createElement('canvas'); m.width = m.height = s; m.getContext('2d').drawImage(mips[mips.length - 1], 0, 0, s, s); mips.push(m); ims.push(fill(m, s > 3 ? w0 * ({ 256: 0.62, 128: 0.4, 64: 0.27, 32: 0.2 }[s] || 0.16) : 0)); }
    const t = new THREE.DataTexture(new Uint8Array(ims[0].data.buffer), S, S, THREE.RGBAFormat); t.mipmaps = ims.map(m => { const w = m.width, o = new Uint8Array(w * w * 4); for (let y = 0; y < w; y++) o.set(m.data.subarray((w - 1 - y) * w * 4, (w - y) * w * 4), y * w * 4); return { data: o, width: w, height: w }; });   // DataTexture sa neprevracia, preto riadky odzadu
    t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; t.needsUpdate = true; return t;
  })();
  const SUMMER = ['#3f6b25', '#4d7c2b', '#5b8a30', '#2f5a1f', '#6a9436', '#40712a'];
  const AUTUMN = ['#c9822a', '#b5651d', '#d9a13b', '#8e5b1d', '#a8741f', '#c54d1f', '#7d8a2a'];
  const SPRING = ['#7fb24a', '#8cc255', '#6da23f', '#9bd060', '#5e9a3a'];
  const needleTex = canvasTex(128, 256, (x, w, h) => {
    const r = rng(5); x.strokeStyle = '#3b2c20'; x.lineWidth = 3; x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.stroke();
    for (let i = 0; i < 700; i++) { const y = r() * h, s = (r() < 0.5 ? -1 : 1), len = (14 + r() * 22) * (0.55 + 0.45 * (1 - Math.abs(y / h - 0.5) * 2));
      x.strokeStyle = ['#1f3d22', '#2a4d2a', '#183a24', '#2f5530', '#22462a'][r() * 5 | 0]; x.lineWidth = 1.3; x.beginPath(); x.moveTo(w / 2 + s * r() * 4, y); x.lineTo(w / 2 + s * len * 2, y + 10 + r() * 10); x.stroke(); }
  });

  // ---------- geometria: valec (vetva) a karta (list / ihličie)
  const up = new THREE.Vector3(0, 1, 0);
  function builder() { return { p: [], n: [], uv: [], i: [] }; }
  function cyl(B, a, b, r0, r1, sides) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length(); d.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, d), base = B.p.length / 3;
    for (let k = 0; k < 2; k++) for (let s = 0; s <= sides; s++) {
      const ang = s / sides * Math.PI * 2, rr = k ? r1 : r0, v = new THREE.Vector3(Math.cos(ang) * rr, 0, Math.sin(ang) * rr).applyQuaternion(q), nn = v.clone().normalize();
      const P = (k ? b : a).clone().add(v); B.p.push(P.x, P.y, P.z); B.n.push(nn.x, nn.y, nn.z); B.uv.push(s / sides, k ? len * 6 : 0);
    }
    for (let s = 0; s < sides; s++) { const i0 = base + s, i1 = base + s + 1, j0 = i0 + sides + 1, j1 = i1 + sides + 1; B.i.push(i0, j0, i1, i1, j0, j1); }
  }
  function card(B, c, dir, w, l, tilt) {   // plocha s textúrou: stred c, dĺžka pozdĺž dir
    const side = new THREE.Vector3().crossVectors(dir, up); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize().applyAxisAngle(dir, tilt);
    const nrm = new THREE.Vector3().crossVectors(side, dir).normalize(), base = B.p.length / 3, hl = dir.clone().multiplyScalar(l / 2), hw = side.clone().multiplyScalar(w / 2);
    [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([sw, sl, u, v]) => { const P = c.clone().addScaledVector(hw, sw).addScaledVector(hl, sl); B.p.push(P.x, P.y, P.z); B.n.push(nrm.x, Math.abs(nrm.y) + 0.6, nrm.z); B.uv.push(u, v); });
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function toGeo(B) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setIndex(B.i); g.computeBoundingSphere(); return g; }

  // listnatý strom (výška 1, koruna ~0.7 široká)
  function deciduous(seed) {
    const r = rng(seed), W = builder(), L = builder();
    function branch(a, dir, len, rad, depth) {
      let p = a.clone(), d = dir.clone(); const seg = depth < 2 ? 3 : 2;
      for (let s = 0; s < seg; s++) {
        d.add(new THREE.Vector3(r() - 0.5, r() * 0.25, r() - 0.5).multiplyScalar(0.35)).normalize();
        const q = p.clone().addScaledVector(d, len / seg), r1 = rad * (1 - 0.35 * (s + 1) / seg);
        cyl(W, p, q, rad * (1 - 0.35 * s / seg), r1, depth < 1 ? 7 : depth < 3 ? 5 : 3); p = q;
        if (depth >= 3 || len < 0.05) { for (let k = 0; k < 3; k++) { const ld = new THREE.Vector3(r() - 0.5, r() * 0.8 - 0.1, r() - 0.5).normalize(); card(L, p.clone().addScaledVector(ld, 0.03), ld, 0.16, 0.16, r() * Math.PI); } }
      }
      if (depth >= 4 || len < 0.035) return;
      const n = depth === 0 ? 5 : 2 + (r() * 2 | 0);
      for (let k = 0; k < n; k++) {
        const t = depth === 0 ? 0.55 + 0.45 * (k / n) : 0.4 + 0.6 * r();
        const start = a.clone().lerp(p, t), az = r() * Math.PI * 2 + k * 2.4, el = (depth === 0 ? 0.55 : 0.4) + r() * 0.5;
        const nd = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).lerp(d, 0.3).normalize();
        branch(start, nd, len * (depth === 0 ? 0.62 : 0.68) * (0.8 + 0.3 * r()), rad * 0.55, depth + 1);
      }
    }
    branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.5, 0.022, 0);
    return norm(W, L);
  }
  // holý listnatý strom v zime: hustejšie rozkonárenie, vetvičky vyrastajú z konárov von
  function bare(seed) {
    const r = rng(seed), W = builder(), L = builder(), V = (x, y, z) => new THREE.Vector3(x, y, z);
    function twig(p, d, s) { const ld = d.clone().add(V(r() - 0.5, r() * 0.35, r() - 0.5).multiplyScalar(1.1)).normalize(); card(L, p.clone().addScaledVector(ld, s / 2), ld, s * 0.95, s, r() * Math.PI); }
    function branch(a, dir, len, rad, depth) {
      const seg = depth === 0 ? 4 : depth === 1 ? 4 : depth === 2 ? 3 : 2, pts = [a.clone()]; let p = a.clone(), d = dir.clone();
      for (let s = 0; s < seg; s++) {
        d.add(V(r() - 0.5, (depth ? 0.32 : 0.1) * r(), r() - 0.5).multiplyScalar(depth ? 0.42 : 0.16)).normalize();
        const q = p.clone().addScaledVector(d, len / seg), f = depth ? 0.55 : 0.3; cyl(W, p, q, rad * (1 - f * s / seg), rad * (1 - f * (s + 1) / seg), depth < 1 ? 8 : depth < 2 ? 5 : 3); p = q; pts.push(q.clone());
        if (depth >= 2 && r() < 0.5) twig(p, d, 0.14 + r() * 0.06);
      }
      if (depth >= 3) { twig(p, d, 0.17); return; }
      if (depth === 2) twig(p, d, 0.18);
      const n = depth === 0 ? 7 : depth === 1 ? 5 : 3, az0 = r() * 6.28;
      for (let k = 0; k < n; k++) {
        const t = depth === 0 ? 0.5 + 0.5 * k / (n - 1) : 0.3 + 0.7 * (k + r() * 0.6) / n, i = Math.min(seg - 1, t * seg | 0), st = pts[i].clone().lerp(pts[i + 1], Math.min(1, t * seg - i)), az = az0 + k * 2.4, el = 0.35 + r() * 0.35 + (depth === 0 ? 0.5 * k / n : 0);
        branch(st, V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).lerp(d, depth ? 0.4 : 0.12).normalize(), len * (depth === 0 ? 0.85 : 0.6) * (0.8 + 0.35 * r()), rad * (depth === 0 ? 0.5 : 0.52), depth + 1);
      }
    }
    branch(V(0, 0, 0), V(0, 1, 0), 0.42, 0.026, 0);
    return norm(W, L);
  }
  // ihličnan (smrek): kmeň a praslen vetiev s ihličím, zhora užší
  function conifer(seed) {
    const r = rng(seed), W = builder(), L = builder();
    cyl(W, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.022, 0.004, 6);
    for (let y = 0.12; y < 0.97; y += 0.045 + r() * 0.02) {
      const t = (y - 0.12) / 0.85, len = (1 - t) * 0.3 + 0.03, n = 5 + (r() * 3 | 0), a0 = r() * 6;
      for (let k = 0; k < n; k++) {
        const az = a0 + k / n * Math.PI * 2, dir = new THREE.Vector3(Math.cos(az), -0.25 - 0.25 * (1 - t), Math.sin(az)).normalize(), a = new THREE.Vector3(0, y, 0), b = a.clone().addScaledVector(dir, len);
        cyl(W, a, b, 0.006 * (1 - t) + 0.002, 0.0015, 3);
        card(L, a.clone().lerp(b, 0.5), dir, 0.09 + 0.06 * (1 - t), len * 1.05, Math.PI / 2 + (r() - 0.5) * 0.6);
        card(L, a.clone().lerp(b, 0.55), dir, 0.07 + 0.05 * (1 - t), len, (r() - 0.5) * 0.6);
      }
    }
    return norm(W, L);
  }
  function norm(W, L) {   // výška presne 1, koruna polomer ~0.5 -> mierka podľa priemeru koruny
    const wg = toGeo(W), lg = toGeo(L); wg.computeBoundingBox(); lg.computeBoundingBox();
    const bb = wg.boundingBox.clone().union(lg.boundingBox), hgt = bb.max.y, rad = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
    [wg, lg].forEach(g => { g.scale(0.5 / rad, 1 / hgt, 0.5 / rad); g.computeBoundingSphere(); });
    return { wood: wg, leaf: lg };
  }

  // ---------- ročné obdobie
  function season() { const m = new Date().getMonth(), d = new Date().getDate(); const f = m + d / 31;
    if (f < 3.3 || f >= 10.8) return { leaf: 0, pal: AUTUMN };               // zima: listnaté holé
    if (f < 4.3) return { leaf: (f - 3.3), pal: SPRING };                      // apríl: pučí
    if (f < 9.0) return { leaf: 1, pal: SUMMER };
    if (f < 10.8) return { leaf: 1 - Math.max(0, f - 10) / 0.8, pal: AUTUMN };  // jeseň
    return { leaf: 1, pal: SUMMER }; }
  const SEA = season();

  // ---------- materiály s vetrom (vrchol sa kýve podľa výšky a polohy inštancie)
  const WIND = { value: 0 }, TIME = { value: 0 };
  function windy(m) {
    m.onBeforeCompile = s => {
      s.uniforms.uWind = WIND; s.uniforms.uT = TIME;
      s.vertexShader = 'uniform float uWind, uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
        vec3 ip = vec3(0.0);
        #endif
        float hh = max(position.y, 0.0); float ph = ip.x * 0.13 + ip.z * 0.17;
        transformed.x += (sin(uT * 1.3 + ph) * 0.6 + sin(uT * 3.1 + ph * 2.0 + position.x * 9.0) * 0.25) * hh * hh * uWind * 0.02;
        transformed.z += (cos(uT * 1.1 + ph) * 0.6 + cos(uT * 2.7 + ph * 1.7 + position.z * 9.0) * 0.25) * hh * hh * uWind * 0.02;`);
    };
    return m;
  }
  const woodM = windy(new THREE.MeshLambertMaterial({ map: barkTex, color: SEA.leaf > 0.05 ? 0xe2d8cc : 0xd9d4cc }));
  const leafDec = windy(new THREE.MeshLambertMaterial({ map: SEA.leaf > 0.05 ? leafTex(SEA.pal) : twigTex, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide }));
  if (SEA.leaf <= 0.05) leafDec.alphaToCoverage = false;      // vetvičky by sa na hranách miešali so svetlým podkladom (biele obrysy proti oblohe)
  const leafCon = windy(new THREE.MeshLambertMaterial({ map: needleTex, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }));
  const depthOf = map => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.45 });

  // prototypy
  const HOLE = SEA.leaf <= 0.05 && !/stromy=stare/.test(location.search), LIST = HOLE ? bare : deciduous;
  const PROTO = [LIST(1), LIST(7), LIST(23), conifer(4), conifer(9)];
  const isCon = k => k >= 3;

  // ---------- obrázok stromu pre diaľku: vykreslí prototyp zboku do textúry s priehľadnosťou
  function bake(pr, con) {
    const S = 256, rt = new THREE.WebGLRenderTarget(S, S * 2), sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x999988, 2.2)); const dl = new THREE.DirectionalLight(0xffffff, 1.2); dl.position.set(1, 2, 3); sc.add(dl);
    sc.add(new THREE.Mesh(pr.wood, new THREE.MeshLambertMaterial({ map: barkTex, color: 0xb9ada0 })));
    sc.add(new THREE.Mesh(pr.leaf, new THREE.MeshLambertMaterial({ map: con ? needleTex : leafDec.map, alphaTest: con || SEA.leaf > 0.05 ? 0.45 : 0.8, side: THREE.DoubleSide })));
    const cam = new THREE.OrthographicCamera(-0.5, 0.5, 1, 0, -5, 5); cam.position.set(0, 0, 2); cam.lookAt(0, 0, 0); cam.position.set(0, 0, 2);
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), prev = renderer.getRenderTarget(), fog = scene.fog;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
    const px = new Uint8Array(S * S * 2 * 4); renderer.readRenderTargetPixels(rt, 0, 0, S, S * 2, px);
    renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca); rt.dispose();
    const cv = document.createElement('canvas'); cv.width = S; cv.height = S * 2; const x = cv.getContext('2d'), im = x.createImageData(S, S * 2);
    for (let y = 0; y < S * 2; y++) im.data.set(px.subarray((S * 2 - 1 - y) * S * 4, (S * 2 - y) * S * 4), y * S * 4);   // prevrátiť riadky
    let ar = 0, ag = 0, ab = 0, an = 0; const dd = im.data;
    for (let i = 0; i < dd.length; i += 4) { if (dd[i + 3] > 20) { dd[i + 3] = 255; ar += dd[i]; ag += dd[i + 1]; ab += dd[i + 2]; an++; } else dd[i + 3] = 0; }
    if (an) { ar /= an; ag /= an; ab /= an; for (let i = 0; i < dd.length; i += 4) if (!dd[i + 3]) { dd[i] = ar; dd[i + 1] = ag; dd[i + 2] = ab; } }   // okraje bez čiernej
    x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.encoding = THREE.LinearEncoding; t.anisotropy = 4; return t;
  }
  const BILL = PROTO.map((p, k) => bake(p, isCon(k)));
  window.__rlBill = BILL;
  const billGeo = (() => { const g1 = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), g2 = g1.clone().rotateY(Math.PI / 2), g = new THREE.BufferGeometry();
    const p = [...g1.attributes.position.array, ...g2.attributes.position.array], uv = [...g1.attributes.uv.array, ...g2.attributes.uv.array], n = []; for (let i = 0; i < 8; i++) n.push(0, 1, 0);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]); return g; })();

  // ---------- dáta stromov
  let D = null; fetch('stromy_body.bin').then(r => r.arrayBuffer()).then(b => { D = new Float32Array(b); last = null; }).catch(() => { });
  const MAXN = 6000, MAXF = 30000, groups = [];
  PROTO.forEach((pr, k) => {
    const con = isCon(k), wood = new THREE.InstancedMesh(pr.wood, woodM, MAXN), leaf = new THREE.InstancedMesh(pr.leaf, con ? leafCon : leafDec, MAXN);
    const bm = windy(new THREE.MeshLambertMaterial({ map: BILL[k], color: con || SEA.leaf > 0.05 ? 0xffffff : new THREE.Color(1.5, 1.42, 1.35), alphaTest: con || SEA.leaf > 0.05 ? 0.5 : 0.22, alphaToCoverage: true, side: THREE.DoubleSide }));
    const bill = new THREE.InstancedMesh(billGeo, bm, MAXF);
    leaf.customDepthMaterial = depthOf(leaf.material.map); bill.customDepthMaterial = depthOf(BILL[k]);
    leaf.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 3).fill(1), 3); bill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXF * 3).fill(1), 3);
    [wood, leaf, bill].forEach(o => { o.count = 0; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.userData.rlOwn = true; scene.add(o); });
    groups.push({ wood, leaf, bill });
  });

  // ---------- rozmiestnenie okolo bodu pohľadu
  let last = null; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color();
  function rebuild(cx, cz) {
    const cnt = groups.map(() => [0, 0]);
    for (let i = 0; i < D.length; i += 7) {
      const x = D[i], z = -D[i + 1], dist = Math.hypot(x - cx, z - cz); if (dist > FAR) continue;
      if (A.treeFilter && !A.treeFilter(D[i], D[i + 1])) continue;
      if (A.treeBox && (D[i] < A.treeBox[0] || D[i] > A.treeBox[1] || D[i + 1] < A.treeBox[2] || D[i + 1] > A.treeBox[3])) continue;
      const h = Math.max(2, D[i + 3]), con = D[i + 4] === 1, w = D[i + 6] > 0 ? D[i + 6] : h * (con ? 0.42 : 0.62), id = i / 7;
      const k = con ? 3 + (id % 2) : id % 3, g = groups[k], near = dist < NEAR, c = cnt[k];
      q.setFromAxisAngle(sv.set(0, 1, 0), D[i + 5]); pv.set(x, D[i + 2] - 0.15, z); sv.set(w, h, w); m4.compose(pv, q, sv);
      const tint = 0.85 + ((id * 2654435761) % 1000) / 1000 * 0.3; col.setRGB(tint, tint * (0.95 + 0.1 * ((id * 97) % 10) / 10), tint);
      if (near && c[0] < MAXN) { g.wood.setMatrixAt(c[0], m4); g.leaf.setMatrixAt(c[0], m4); g.leaf.setColorAt(c[0], col); c[0]++; }
      else if (!near && c[1] < MAXF) { g.bill.setMatrixAt(c[1], m4); g.bill.setColorAt(c[1], col); c[1]++; }
    }
    groups.forEach((g, k) => { g.wood.count = g.leaf.count = cnt[k][0]; g.bill.count = cnt[k][1];
      [g.wood, g.leaf, g.bill].forEach(o => { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }); });
  }

  // pôvodné jednoduché stromy z dlaždíc skryť
  function hideOld() { for (const t of A.tiles.values()) if (t.tr) t.tr.visible = false; }
  setInterval(hideOld, 1000);

  return {
    update: function update(dt, T, wind) {
      TIME.value = T; WIND.value = wind;
      if (A.treeFilterVer !== update.fv) { update.fv = A.treeFilterVer; last = null; }
      if (!D) return; const t = controls.target;
      if (!last || Math.hypot(t.x - last[0], t.z - last[1]) > REBUILD) { last = [t.x, t.z]; rebuild(t.x, t.z); }
    },
  };
};
