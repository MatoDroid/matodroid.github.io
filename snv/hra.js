// Jazda autom a pretekárska hra v 3D mape. Mapa (app.js) dáva dlaždice, výšky a vrstvy cez window.__hraCtx;
// tu je model auta, kolízie, fyzika, súperi, preteky, HUD a zvuk. Trate: auto/trate.json (praca/68_trate.py), auto: praca/67_auto_koncept.py.
window.__hraInit = function (X) {
  const PJ = window.PODJAZD;
  const { scene, camera, renderer, tiles, heightAt, CAR, BUS, DZ, SM, $ } = X, V3 = THREE.Vector3;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), lerp = (a, b, t) => a + (b - a) * t;
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } return null; };

  // ============================================================= KOLÍZNE MRIEŽKY (skutočné trojuholníky ciest, mostov a stien)
  const CELL = 6, KIND = { Cesta_Asfalt: 1, Cesta_Makadam: 2, Chodnik: 3, Trat: 2, Schody: 3, Beton: 4 };   // 4 = doska mosta
  function makeGrid(list) {   // list: [{P: Float32Array, k: druh}] po 9 čísel na trojuholník
    let n = 0; list.forEach(l => n += l.n); if (!n) return null;
    const P = new Float32Array(n * 9), K = new Uint8Array(n); let o = 0;
    list.forEach(l => { P.set(l.P.subarray(0, l.n * 9), o * 9); K.fill(l.k, o, o + l.n); o += l.n; });
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const nx = Math.floor((x1 - x0) / CELL) + 1, nz = Math.floor((z1 - z0) / CELL) + 1, C = new Uint32Array(nx * nz + 1);
    const each = f => { for (let t = 0; t < n; t++) { const q = t * 9, a = Math.floor((Math.min(P[q], P[q + 3], P[q + 6]) - x0) / CELL), b = Math.floor((Math.max(P[q], P[q + 3], P[q + 6]) - x0) / CELL), c = Math.floor((Math.min(P[q + 2], P[q + 5], P[q + 8]) - z0) / CELL), d = Math.floor((Math.max(P[q + 2], P[q + 5], P[q + 8]) - z0) / CELL); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) f(j * nx + i, t); } };
    each(c => { C[c + 1]++; }); for (let i = 0; i < nx * nz; i++) C[i + 1] += C[i];
    const L = new Uint32Array(C[nx * nz]), w = C.slice(); each((c, t) => { L[w[c]++] = t; });
    return { P, K, C, L, x0, z0, x1, z1, nx, nz };
  }
  function tris(mesh, wall, out, k) {   // vyberie steny (strmé) alebo povrchy (ploché) zo siete
    const g = mesh.geometry, A = g.attributes.position, I = g.index ? g.index.array : null, t0 = I ? g.drawRange.start / 3 : 0, n = I ? Math.min(I.length / 3 - t0, g.drawRange.count / 3) | 0 : A.count / 3 | 0;   // sieť môže byť len časť spoločných indexov
    mesh.updateMatrixWorld(true); const e = mesh.matrixWorld.elements; let a = A.array, st = 3, of = 0; if (A.isInterleavedBufferAttribute) { a = A.data.array; st = A.data.stride; of = A.offset; }
    const P = new Float32Array(n * 9); let m = 0; const v = new Float64Array(9);
    for (let t = 0; t < n; t++) {
      for (let c = 0; c < 3; c++) { const i = (I ? I[(t0 + t) * 3 + c] : t * 3 + c) * st + of, x = a[i], y = a[i + 1], z = a[i + 2]; v[c * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[c * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[c * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-9 || (Math.abs(ny) / l < 0.5) !== wall) continue; P.set(v, m * 9); m++;
    }
    if (m) out.push({ P, n: m, k });
  }
  const GR = new Map();   // objekt dlaždice / model -> {s: povrchy, w: steny}
  const BUILD = {
    obj(o) { const s = [], w = []; o.traverse(c => { if (!c.isMesh) return; const nm = c.name + '|' + (c.parent ? c.parent.name : ''), mt = c.material && c.material.name; if (/^(Cesty|Mosty|Schody)/.test(nm)) tris(c, false, s, KIND[mt] || (/^Mosty/.test(nm) ? 4 : 1)); if (/^(Budovy|Mosty)/.test(nm)) tris(c, true, w, /^Mosty/.test(nm) ? 4 : 0); }); return { s: makeGrid(s), w: makeGrid(w) }; },
    solid(o) { const w = []; o.traverse(c => { if (c.isMesh) tris(c, true, w, 0); }); return { s: null, w: makeGrid(w) }; }
  };
  let gridsT = 0;
  function syncGrids(force) {   // najviac jedna nová mriežka na snímku (bez sekania), okrem štartu
    const live = new Set(); let made = 0;
    const add = (o, f) => { if (!o || !o.isObject3D) return; live.add(o); if (!GR.has(o) && (force || !made)) { made++; GR.set(o, BUILD[f](o)); } };
    const L = [...tiles.values()].filter(t => t.obj || t.st).sort((a, b) => X.rectDist(a, CAR.x, CAR.z) - X.rectDist(b, CAR.x, CAR.z));
    for (const t of L) { add(t.obj, 'obj'); add(t.st, 'solid'); } for (const n in X.MLOAD) add(X.MLOAD[n], 'solid');
    for (const o of GR.keys()) if (!live.has(o)) GR.delete(o);
  }
  // povrch pod bodom: najvyšší z (terén, cesta, most), na ktorý auto dočiahne; čo je vysoko nad ním (nadjazd), sa ignoruje
  const SF = { h: NaN, k: 0 };
  function surf(x, z, y, top) {
    if (!top) { const p = PJ.at(x, z, y); if (p === p) { SF.h = p; SF.k = 1; return SF; } }
    let g = heightAt(x, z); const pt = PJ.top(x, z, top ? 99 : y); if (pt > g) g = pt; let best = -1e9, bk = 0, low = 1e9, lk = 0; SF.h = NaN; SF.k = 0; if (g !== g) return SF;
    const lim = y + 0.9; if (g <= lim) best = g; else low = g;
    for (const G of GR.values()) {
      const s = G.s; if (!s || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      const c = Math.floor((z - s.z0) / CELL) * s.nx + Math.floor((x - s.x0) / CELL), P = s.P;
      for (let i = s.C[c]; i < s.C[c + 1]; i++) {
        const t = s.L[i], q = t * 9, ax = P[q], az = P[q + 2], bx = P[q + 3] - ax, bz = P[q + 5] - az, cx = P[q + 6] - ax, cz = P[q + 8] - az, d = bx * cz - cx * bz; if (Math.abs(d) < 1e-9) continue;
        const px = x - ax, pz = z - az, u = (px * cz - cx * pz) / d, v = (bx * pz - px * bz) / d; if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const h = P[q + 1] + u * (P[q + 4] - P[q + 1]) + v * (P[q + 7] - P[q + 1]);
        if (top || h <= lim) { if (h > best) { best = h; bk = s.K[t]; } } else if (h < low && h > g - 0.3) { low = h; lk = s.K[t]; }
      }
    }
    if (low < 1e9 && best < low && low - y < 1.8 && low - best < 1.8) { best = low; bk = lk; }   // nízky nábeh mosta: pod ním sa jazdiť nedá, auto naň vyjde
    if (best < -1e8) { best = low; bk = lk; } SF.h = best; SF.k = bk; return SF;
  }
  // výška pre chodca: rovnaké povrchy ako pre auto (cesta, most, schody aj terén), aby pred mostom neprepadol na terén; NaN = mriežka dlaždice ešte nie je hotová
  let walkT = 0;
  function walkY(x, z, y) {
    CAR.x = x; CAR.z = z; if (walkT++ % 3 === 0) syncGrids(false);
    let t = null; for (const q of tiles.values()) if (q.obj && X.rectDist(q, x, z) <= 0) { t = q; break; }
    return t && GR.has(t.obj) ? surf(x, z, y).h : NaN;
  }
  // steny: rez trojuholníkov rovinou vo výške Y -> úsečky; f(bod na stene, vzdialenosť)
  function walls(x, z, r, Y, f) {
    PJ.walls(x, z, r, Y, f, seg);
    for (const G of GR.values()) {
      const s = G.w; if (!s || x < s.x0 - r || x > s.x1 + r || z < s.z0 - r || z > s.z1 + r) continue;
      const a = Math.max(0, Math.floor((x - r - s.x0) / CELL)), b = Math.min(s.nx - 1, Math.floor((x + r - s.x0) / CELL)), c = Math.max(0, Math.floor((z - r - s.z0) / CELL)), d = Math.min(s.nz - 1, Math.floor((z + r - s.z0) / CELL)), P = s.P;
      for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (let k = s.C[j * s.nx + i], e = s.C[j * s.nx + i + 1]; k < e; k++) {
        const q = s.L[k] * 9; let n = 0, x1, z1, x2, z2;
        for (let m = 0; m < 3; m++) { const p = q + m * 3, o = q + ((m + 1) % 3) * 3, ya = P[p + 1] - Y, yb = P[o + 1] - Y; if ((ya < 0) === (yb < 0)) continue; const t = ya / (ya - yb), X_ = P[p] + t * (P[o] - P[p]), Z_ = P[p + 2] + t * (P[o + 2] - P[p + 2]); if (n++) { x2 = X_; z2 = Z_; } else { x1 = X_; z1 = Z_; } }
        if (n < 2) continue; seg(x, z, r, x1, z1, x2, z2, f);
      }
    }
  }
  function seg(x, z, r, x1, z1, x2, z2, f) {
    const dx = x2 - x1, dz = z2 - z1, l = dx * dx + dz * dz, t = l > 1e-9 ? clamp(((x - x1) * dx + (z - z1) * dz) / l, 0, 1) : 0, px = x1 + dx * t, pz = z1 + dz * t, d = Math.hypot(x - px, z - pz); if (d < r) f(px, pz, d);
  }
  // body (stromy, lampy, stĺpy, semafory...) a ploty v jednej mriežke 10 m
  const PH = new Map(), FH = new Map(), PC = 10, hk = (i, j) => i * 100003 + j;
  const addP = (x, z, r, id) => { const k = hk(Math.floor(x / PC), Math.floor(z / PC)); (PH.get(k) || PH.set(k, []).get(k)).push({ x, z, r, id }); };
  const addF = (a, b, id) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / PC) || 1, s = [a[0], -a[1], b[0], -b[1], id], ks = new Set(); for (let i = 0; i <= n * 2; i++) { const t = i / n / 2; ks.add(hk(Math.floor((a[0] + (b[0] - a[0]) * t) / PC), Math.floor(-(a[1] + (b[1] - a[1]) * t) / PC))); } ks.forEach(k => (FH.get(k) || FH.set(k, []).get(k)).push(s)); };
  let obst = null;
  function loadObst() {
    const J = u => fetch(u).then(r => r.ok ? r.json() : []).catch(() => []);
    return obst || (obst = Promise.all([fetch('stromy_body.bin').then(r => r.arrayBuffer()).then(b => new Float32Array(b)).catch(() => []), J('lampy_body.json'), J('vedenia_osm.json'), J('ploty_osm.json')]).then(([T, L, V, O]) => {
      for (let i = 0; i + 6 < T.length; i += 7) addP(T[i], -T[i + 1], clamp(T[i + 3] * 0.018, 0.14, 0.4), 'lTree');
      L.forEach(b => { if (!b.off) addP(b.x, -b.y, 0.12, 'lLamp'); });
      V.forEach(l => (l.p || []).forEach(i => l.v[i] && addP(l.v[i][0], -l.v[i][1], 0.2, 'lVed')));
      O.forEach(f => { for (let i = 0; i + 1 < f.v.length; i++) addF(f.v[i], f.v[i + 1], 'lPlot'); });
      const seen = new Set(); (SM.list || []).forEach(s => { const k = Math.round(s.x * 2) + '_' + Math.round(s.y * 2); if (!seen.has(k)) { seen.add(k); addP(s.x, -s.y, 0.12, ''); } });
    }));
  }
  const layer = {}, on = id => { if (!id) return true; const e = layer[id] || (layer[id] = $(id)); return !e || e.checked; };
  function cells(M, x, z, r, f) { for (let i = Math.floor((x - r) / PC); i <= Math.floor((x + r) / PC); i++) for (let j = Math.floor((z - r) / PC); j <= Math.floor((z + r) / PC); j++) { const a = M.get(hk(i, j)); if (a) a.forEach(f); } }

  // ============================================================= MODEL AUTA
  const TL = new THREE.TextureLoader(), tex = (u, f) => new Promise((ok, no) => TL.load('auto/' + (u.includes('?') ? u : u + '?v=2'), t => { if (f) f(t); ok(t); }, undefined, no));
  let ENV = null; const MATS = new Set();
  function envMap() {   // odrazy na laku a sklách: obloha, horizont s domami, cesta
    if (ENV) return ENV; const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    [[0, '#3f7fc4'], [0.3, '#86b4e0'], [0.44, '#dfeaf3'], [0.495, '#fff6e6'], [0.505, '#6d6a62'], [0.6, '#4c4b48'], [1, '#2b2b2b']].forEach(([p, k]) => g.addColorStop(p, k)); x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; x.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 26; i++) { x.beginPath(); x.ellipse(rnd() * 1024, 60 + rnd() * 130, 40 + rnd() * 90, 5 + rnd() * 13, 0, 0, 7); x.fill(); }
    for (let i = 0; i < 60; i++) { const w = 14 + rnd() * 40, h = 8 + rnd() * 42, v = 60 + rnd() * 90 | 0; x.fillStyle = `rgb(${v + 14},${v + 6},${v - 6})`; x.fillRect(rnd() * 1024, 256 - h, w, h); }
    const s = x.createRadialGradient(330, 95, 0, 330, 95, 60); s.addColorStop(0, '#fff'); s.addColorStop(0.3, 'rgba(255,250,230,.9)'); s.addColorStop(1, 'rgba(255,250,230,0)'); x.fillStyle = s; x.fillRect(250, 20, 160, 160);
    const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.encoding = THREE.sRGBEncoding; const p = new THREE.PMREMGenerator(renderer); ENV = p.fromEquirectangular(t).texture; p.dispose(); t.dispose(); return ENV;
  }
  const blobT = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.filter = 'blur(7px)'; x.fillStyle = '#000'; x.fillRect(14, 13, 100, 38); return new THREE.CanvasTexture(c); })();
  const beamT = (() => {   // stopa svetlometov: dva mäkké kužele, ktoré sa do diaľky rozširujú a strácajú
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N), D = im.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N; let a = 0; for (const y0 of [57, 71]) { const v = (j + 0.5 - y0 - Math.sign(y0 - 64) * u * 6) / (4 + 27 * u); a += Math.exp(-v * v * 1.5); } a *= Math.min(1, u / 0.1) * Math.pow(1 - u, 1.7) * 0.6; const q = (j * N + i) * 4; D[q] = 255; D[q + 1] = 240; D[q + 2] = 208; D[q + 3] = 255 * Math.min(1, a) * Math.min(1, j / 10, (N - 1 - j) / 10); }
    x.putImageData(im, 0, 0); return new THREE.CanvasTexture(c);
  })();
  const COLORS = { Červená: 0xb00808, Modrá: 0x0a3fb0, Oranžová: 0xe05a00, Zelená: 0x0c7a3a, Strieborná: 0xa9b1b8, Čierna: 0x0b0c0e };
  let shared = null;
  const sharedTex = () => shared || (shared = Promise.all([tex('k_ao.jpg', t => { t.flipY = false; }), tex('k_dezen.jpg', t => { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 4); }), tex('k_lak.png', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); }), tex('k_palubovka.jpg', t => { t.flipY = false; })]).catch(e => { shared = null; throw e; }));
  const glbs = {}, glb = n => glbs[n] || (glbs[n] = X.loadGLB(`auto/${n}.glb`).then(s => { if (!s) throw new Error(n); return s; }).catch(e => { delete glbs[n]; throw e; }));
  // predné kolesá sú v modeli vytočené „napevno“ (~25°): os kolesa = smer najmenšieho rozptylu vrcholov, otočíme ju do osi z
  function straighten(m) {
    for (const c of m.children) {
      if (!/^WheelFront(L|R)/.test(c.name) || /strmen/.test(c.name)) continue;
      const geos = o => { const g = []; o.traverse(x => { if (x.isMesh) g.push(x.geometry); }); return g; }, G = geos(c); if (!G.length || G[0].userData.rovne) continue;
      const C = [0, 0, 0, 0, 0, 0]; for (const g of G) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); C[0] += x * x; C[1] += y * y; C[2] += z * z; C[3] += x * y; C[4] += x * z; C[5] += y * z; } }
      const t = C[0] + C[1] + C[2], v = new THREE.Vector3(0, 0, 1);
      for (let i = 0; i < 80; i++) v.set((t - C[0]) * v.x - C[3] * v.y - C[4] * v.z, -C[3] * v.x + (t - C[1]) * v.y - C[5] * v.z, -C[4] * v.x - C[5] * v.y + (t - C[2]) * v.z).normalize();
      if (v.z < 0) v.negate();
      const q = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v, new THREE.Vector3(0, 0, 1)));
      const side = c.name.slice(0, 11), pad = m.children.filter(x => x.name.startsWith(side) && /strmen/.test(x.name));
      for (const g of G.concat(...pad.map(geos))) if (!g.userData.rovne) { g.applyMatrix4(q); g.userData.rovne = +(Math.acos(Math.min(1, v.z)) * 180 / Math.PI).toFixed(1); }
    }
  }
  async function makeKoncept(color, lo) {
    const [src, [ao, dz, lak, pal]] = await Promise.all([glb(lo ? 'koncept_lo' : 'koncept'), sharedTex()]), env = envMap(), root = new THREE.Group(), body = new THREE.Group(), m = src.clone(true), M = {};
    const Std = o => new THREE.MeshStandardMaterial(Object.assign({ envMap: env, envMapIntensity: 0.9 }, lo ? {} : { aoMap: ao, aoMapIntensity: 0.85 }, o));
    const paint = (c, r) => lo ? Std({ color: c, metalness: 0.45, roughness: 0.22, envMapIntensity: 1.1 }) : new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.32 + r, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, envMapIntensity: 1.25, normalMap: lak, normalScale: new THREE.Vector2(0.22, 0.22) });
    const mk = {
      'Paint 1 Carmine': () => paint(color, 0), 'Paint 2 Carmine': () => paint(0x15171a, 0.05),
      Glass: () => new THREE.MeshPhysicalMaterial({ color: 0x0b1116, metalness: 0, roughness: 0.03, transparent: true, opacity: lo ? 0.92 : 0.5, envMap: env, envMapIntensity: 1.6, clearcoat: lo ? 0 : 1, depthWrite: !!lo }),
      Headlight: () => Std({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 1 }), Brakelight: () => Std({ color: 0x220000, emissive: 0xff1008, emissiveIntensity: 0.35 }), Signallight: () => Std({ color: 0x331500, emissive: 0xff6a00, emissiveIntensity: 0.25 }),
      Tireside: () => Std({ color: 0x141414, roughness: 0.75, envMapIntensity: 0.4 }), Tiretread: () => Std(Object.assign({ color: 0x161616, roughness: 0.85, envMapIntensity: 0.35 }, lo ? {} : { normalMap: dz })),
      Rim2: () => Std({ color: 0xd9dde0, metalness: 1, roughness: 0.14, envMapIntensity: 1.2 }), Rim1: () => Std({ color: 0x0c0d0f, metalness: 0.6, roughness: 0.35 }), Disc: () => Std({ color: 0x8d8f92, metalness: 1, roughness: 0.4 }), Brake: () => Std({ color: 0xc01010, metalness: 0.3, roughness: 0.3 }),
      Mirror: () => Std({ color: 0xffffff, metalness: 1, roughness: 0.02 }), Hardware: () => Std({ color: 0x9a9da0, metalness: 1, roughness: 0.4 }), Dashboard: () => Std({ color: 0x050505, emissive: 0xff8a20, emissiveMap: pal, emissiveIntensity: 1.2 }),
      'Interior 3 Carmine': () => Std({ color: 0x8c1206, roughness: 0.5, envMapIntensity: 0.4 }), 'Interior 1': () => Std({ color: 0x101113, roughness: 0.55, envMapIntensity: 0.4 }), 'Interior 2': () => Std({ color: 0x1a1b1e, roughness: 0.6, envMapIntensity: 0.4 })
    };
    const wheels = [], pads = [];
    m.traverse(o => { if (o.isMesh) { const n = o.material.name, k = M[n] || (M[n] = (mk[n] || (() => Std({ color: 0x0d0e10, roughness: 0.6, metalness: 0.1, envMapIntensity: 0.5 })))()); k.name = n; MATS.add(k); o.material = k; o.castShadow = n !== 'Glass'; o.receiveShadow = false; if (n === 'Glass') o.renderOrder = 3; } });
    m.scale.z = 0.9; m.updateMatrixWorld(true);
    straighten(m);
    for (const c of [...m.children]) { const w = /^Wheel(Front|Rear)(L|R)/.exec(c.name); if (!w) continue; const q = { o: c, front: w[1] === 'Front', x: c.position.x, z: c.position.z * 0.9, y0: c.position.y, i: (w[1] === 'Front' ? 0 : 2) + (w[2] === 'L' ? 0 : 1) }; c.rotation.order = 'YXZ'; (/strmen/.test(c.name) ? pads : wheels).push(q); const h = new THREE.Group(); h.scale.z = 0.9; root.add(h); h.add(c); }
    body.add(m); root.add(body); root.rotation.order = 'YZX';
    return { root, body, wheels, pads, brake: M.Brakelight, head: M.Headlight, R: 0.384, L: 4.36, W: 1.98, name: 'Koncept', P: { amax: 9.8, pow: 330, vmax: 62, mu: 1.32 }, setColor: c => M['Paint 1 Carmine'].color.setHex(c) };
  }
  async function makeDacia() {   // Dacia Jogger z 360° prehliadky (praca/84_jogger360.py), namiesto EČV nápis JOGGER; kolesá sú samostatné
    const [b, t] = await Promise.all([fetch('auto/jogger.bin?v=4').then(r => { if (!r.ok) throw new Error('jogger.bin'); return r.arrayBuffer(); }), tex('t0.jpg?v=3', t => { t.flipY = false; t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; })]);
    const dv = new DataView(b), body = new THREE.Group(), root = new THREE.Group(), wheels = [], env = envMap(), Std = o => { const m = new THREE.MeshStandardMaterial(Object.assign({ map: t, envMap: env, side: THREE.DoubleSide }, o)); MATS.add(m); return m; };
    const lak = Std({ roughness: 0.32, metalness: 0.15, envMapIntensity: 0.55 }), guma = Std({ roughness: 0.6, metalness: 0.2, envMapIntensity: 0.5 }), zad = Std({ roughness: 0.3, envMapIntensity: 0.4, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 }), pred = Std({ roughness: 0.2, envMapIntensity: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9 });
    let o = 4;
    for (let k = dv.getInt32(0, true); k--;) {
      const nv = dv.getInt32(o, true), ni = dv.getInt32(o + 4, true), druh = dv.getInt32(o + 8, true), kolo = druh === 1, c = [16, 20, 24].map(q => dv.getFloat32(o + q, true)); o += 28; const g = new THREE.BufferGeometry();
      const F = (T, n, per) => { const a = new T(b, o, n * per); o += a.byteLength; return new THREE.BufferAttribute(a, per, true); };
      g.setAttribute('position', F(Int16Array, nv, 4)); g.setAttribute('normal', F(Int8Array, nv, 4)); g.setAttribute('uv', F(Uint16Array, nv, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o, ni), 1)); o += Math.ceil(ni / 2) * 4;
      g.boundingSphere = new THREE.Sphere(new V3(), 1); const m = new THREE.Mesh(g, [lak, guma, zad, pred][druh]); m.scale.setScalar(4); m.position.set(...c); m.castShadow = true;
      if (kolo) { const w = new THREE.Group(); w.rotation.order = 'YXZ'; m.position.set(0, 0, 0); w.add(m); w.position.set(...c); root.add(w); wheels.push({ o: w, front: c[0] > 0, x: c[0], z: c[2], y0: c[1], i: (c[0] > 0 ? 0 : 2) + (c[2] < 0 ? 0 : 1) }); } else body.add(m);
    }
    root.add(body); root.rotation.order = 'YZX';
    return { root, body, wheels, pads: [], brake: zad, head: pred, R: 0.325, L: 4.55, W: 1.9, name: 'Dacia', P: { amax: 6, pow: 135, vmax: 50, mu: 1.2 }, setColor() { } };
  }
  // žiara svetiel v noci (rovnaká ako v Android Auto, CarLights.kt + carlight.mat): štvorce otočené ku kamere, z opačnej strany miznú; 4 svetlá = 1 kreslenie
  const SVETLA = {}, HALO = { vertexShader: `attribute vec2 roh; attribute vec3 smer; attribute vec4 farba; uniform float uN, uB; varying vec2 vP; varying vec3 vC;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec3 k = normalize(cameraPosition - w.xyz), d = normalize(mat3(modelMatrix) * smer); vec2 v = farba.w > 0.5 ? vec2(0.42) : vec2(0.34, 0.62);
        w.xyz += k * 0.3 + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * roh.x * v.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * roh.y * v.y;
        vP = roh; vC = farba.rgb * uN * smoothstep(-0.1, 0.5, dot(k, d)) * (farba.w > 0.5 ? 1.0 : 1.0 + uB); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: 'varying vec2 vP; varying vec3 vC; void main(){ float r = clamp(1.0 - length(vP), 0.0, 1.0); gl_FragColor = vec4(vC * (r * r * 0.7 + smoothstep(0.62, 0.95, r)), 1.0); }' };
  function stredy(c) {   // stredy svetiel v osiach auta (+x dopredu, +z vpravo): Dacia ako v Android Auto, inak z tvaru skiel
    if (c.name === 'Dacia') return [[2.10, 0.75, -0.62, 1], [2.10, 0.75, 0.62, 1], [-2.08, 1.08, -0.68, -1], [-2.08, 1.08, 0.68, -1]]; if (SVETLA[c.name]) return SVETLA[c.name];
    const o = [], v = new V3(); c.root.updateMatrixWorld(true); const inv = c.root.matrixWorld.clone().invert(); for (const [m, d] of [[c.head, 1], [c.brake, -1]]) { const S = [[0, 0, 0, 0], [0, 0, 0, 0]]; c.root.traverse(q => { if (!q.isMesh || q.material !== m) return; const P = q.geometry.attributes.position, M = inv.clone().multiply(q.matrixWorld); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); if (v.x * d < 0.5 || Math.abs(v.z) < 0.25) continue; const a = S[v.z < 0 ? 0 : 1]; a[0] += v.x; a[1] += v.y; a[2] += v.z; a[3]++; } }); for (const a of S) if (a[3]) o.push([a[0] / a[3], a[1] / a[3], a[2] / a[3], d]); }
    return SVETLA[c.name] = o;
  }
  function ziara(c) {
    const S = stredy(c), n = S.length, g = new THREE.BufferGeometry(), P = [], R = [], D = [], F = [], I = [];
    S.forEach((q, k) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(q[0], q[1], q[2]); R.push(a, b); D.push(q[3], 0, 0); F.push(...(q[3] > 0 ? [1, 0.93, 0.78, 1] : [1, 0.05, 0.03, 0])); } I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); });
    for (const [k, a, z] of [['position', P, 3], ['roh', R, 2], ['smer', D, 3], ['farba', F, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new V3(0, 0.8, 0), 3.2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial(Object.assign({ uniforms: { uN: { value: 0 }, uB: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, HALO))); m.renderOrder = 4; m.visible = false; c.root.add(m); return m;
  }
  // kužeľ svetlometov hráča: 28 m pred auto, kopíruje cestu
  const KU = 7, KV = 11, kuP = new Float32Array(KU * KV * 3), kuG = new THREE.BufferGeometry(); { const uv = [], ix = []; for (let j = 0; j < KV; j++) for (let i = 0; i < KU; i++) { uv.push(i / (KU - 1), j / (KV - 1)); if (i < KU - 1 && j < KV - 1) { const a = j * KU + i; ix.push(a, a + KU, a + 1, a + 1, a + KU, a + KU + 1); } } kuG.setAttribute('position', new THREE.BufferAttribute(kuP, 3)); kuG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); kuG.setIndex(ix); }
  const kuM = new THREE.Mesh(kuG, new THREE.ShaderMaterial({ uniforms: { uN: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uN; varying vec2 vU; void main(){ float p = vU.x * 2.0 - 1.0, s = clamp(1.0 - p * p, 0.0, 1.0), v = vU.y; gl_FragColor = vec4(vec3(0.55, 0.50, 0.40) * s * s * smoothstep(0.0, 0.12, v) * (1.0 - v) * (1.0 - v) * uN, 1.0); }' })); kuM.frustumCulled = false; kuM.renderOrder = 2; kuM.visible = false;
  function kuzel(n) {
    kuM.visible = n > 0.05; if (!kuM.visible) return; kuM.material.uniforms.uN.value = n; const fx = Math.cos(ST.h), fz = -Math.sin(ST.h); let y = ST.y;
    for (let j = 0; j < KV; j++) { const v = j / (KV - 1), al = 2.2 + 28 * v, h = surf(ST.x + fx * al, ST.z + fz * al, y).h; if (h === h && Math.abs(h - y) < 1.5) y = h; for (let i = 0; i < KU; i++) { const sd = (i / (KU - 1) * 2 - 1) * (1.1 + 4.4 * v), q = (j * KU + i) * 3; kuP[q] = ST.x + fx * al - fz * sd; kuP[q + 1] = y + 0.14; kuP[q + 2] = ST.z + fz * al + fx * sd; } }
    kuG.attributes.position.needsUpdate = true;
  }
  function svetla(c, n, brzda) { c.zi.visible = n > 0.05; c.zi.material.uniforms.uN.value = n; c.zi.material.uniforms.uB.value = brzda ? 1.4 : 0; if (c.head) { if (c.h0 === undefined) c.h0 = c.head.emissiveIntensity; c.head.emissiveIntensity = c.h0 + 1.1 * n; } }

  function addShadow(c) {   // mäkký tieň pod autom + svetlomety na ceste
    const g = new THREE.PlaneGeometry(c.L + 1.1, c.W + 0.9); g.rotateX(-Math.PI / 2); c.blob = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: blobT, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); c.blob.position.y = 0.06; c.blob.renderOrder = 1; c.root.add(c.blob);
    const l = new THREE.PlaneGeometry(26, 15); l.rotateX(-Math.PI / 2); l.translate(13 + c.L / 2 - 0.2, 0, 0); c.beam = new THREE.Mesh(l, new THREE.MeshBasicMaterial({ map: beamT, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })); c.beam.position.y = 0.16; c.beam.renderOrder = 2; c.beam.visible = false; c.root.add(c.beam); c.zi = ziara(c); c.root.traverse(o => { if (o.isMesh) { o.userData.rlOwn = true; o.castShadow = false; o.receiveShadow = o !== c.blob && o !== c.beam && !o.material.transparent; } }); return c;
  }
  const night = () => typeof window.__nightOverride === 'number' ? window.__nightOverride : clamp(1 - (X.sun.intensity - 0.05) / 0.9, 0, 1);
  let lastN = -1;
  function lights(list) { const n = night(); if (Math.abs(n - lastN) > 0.01) { lastN = n; MATS.forEach(m => { if (m.userData.e0 === undefined) m.userData.e0 = m.envMapIntensity; m.envMapIntensity = m.userData.e0 * (1 - 0.86 * n); }); } list.forEach(c => { c.beam.visible = false; svetla(c, n, ST.brk); }); kuzel(n); }

  // ============================================================= FYZIKA AUTA HRÁČA
  const ST = Object.assign(CAR, { vx: 0, vz: 0, w: 0, vy: 0, air: false, surfK: 1, slip: 0, thr: 0, brk: false, hb: false, wh: [0, 0, 0, 0], sp: 0, bp: 0, br: 0, bpv: 0, brv: 0, ax: 0, ay: 0, cam: 0, hitT: 0, lock: false });
  const G_ = 9.81, LA = 1.36, LB = 1.44, WB = LA + LB, IM = 1, II = 1 / 1.9;
  function impulse(nx, nz, px, pz, e, mu) {   // náraz do pevnej prekážky v bode p, normála n smerom od prekážky
    const rx = px - ST.x, rz = pz - ST.z, vn = (ST.vx + ST.w * rz) * nx + (ST.vz - ST.w * rx) * nz; if (vn >= 0) return 0;
    const rn = rz * nx - rx * nz, j = -(1 + e) * vn / (IM + rn * rn * II); ST.vx += j * nx; ST.vz += j * nz; ST.w += j * rn * II;
    const tx = -nz, tz = nx, vt = (ST.vx + ST.w * rz) * tx + (ST.vz - ST.w * rx) * tz, rt = rz * tx - rx * tz, jt = clamp(-vt / (IM + rt * rt * II), -mu * j, mu * j); ST.vx += jt * tx; ST.vz += jt * tz; ST.w += jt * rt * II; return -vn;
  }
  function bump(px, pz, r, cx, cz, d, e) {   // kruh auta (cx, cz, r) zasiahol bod p vo vzdialenosti d
    let nx = cx - px, nz = cz - pz; if (d < 1e-4) { nx = -ST.vx; nz = -ST.vz; d = 0; } const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; ST.x += nx * (r - d); ST.z += nz * (r - d); return impulse(nx, nz, px, pz, e, 0.25);
  }
  const fallen = [];   // zrazené značky
  function hitSign(i, g) {
    const v = Math.hypot(ST.vx, ST.vz); if (v < 0.6) return; const p = { g, i, x: g.position.x, y: g.position.y, z: g.position.z, q: g.quaternion.clone(), vx: ST.vx * 1.05 + (Math.random() - 0.5) * 2, vz: ST.vz * 1.05 + (Math.random() - 0.5) * 2, vy: Math.min(5, 1 + v * 0.16), a: 0, wa: 3 + v * 0.35, sp: (Math.random() - 0.5) * 6, ax: new V3(ST.vz, 0, -ST.vx).normalize(), live: true };
    g.userData.down = true; DZ.redraw(); fallen.push(p); ST.vx *= 0.965; ST.vz *= 0.965; ST.hitT = 0.25; snd.clang(v); RACE.signs++;
  }
  function stepSigns(dt) {
    const q = new THREE.Quaternion(), yq = new THREE.Quaternion(), Y = new V3(0, 1, 0);
    for (const p of fallen) {
      if (!p.live) continue; const o = p.g.position; p.vy -= G_ * dt; o.x += p.vx * dt; o.z += p.vz * dt; o.y += p.vy * dt; p.a = Math.min(Math.PI / 2 - 0.03, p.a + p.wa * dt); p.yaw = (p.yaw || 0) + p.sp * dt;
      const h = surf(o.x, o.z, o.y + 0.5).h; if (h === h && o.y < h + 0.06) { o.y = h + 0.06; p.vy = p.vy < -2 ? -p.vy * 0.25 : 0; const f = Math.exp(-dt * 3.2); p.vx *= f; p.vz *= f; p.sp *= f; if (p.vx * p.vx + p.vz * p.vz < 0.05 && p.a > 1.5) p.live = false; }
      p.g.quaternion.copy(q.setFromAxisAngle(p.ax, p.a)).multiply(yq.setFromAxisAngle(Y, p.yaw)).multiply(p.q);
    }
  }
  function restoreSigns() { fallen.forEach(p => { p.g.position.set(p.x, p.y, p.z); p.g.quaternion.copy(p.q); p.g.userData.down = false; }); if (fallen.length) DZ.redraw(); fallen.length = 0; }
  let near = { t: 0, x: 1e9, z: 0, signs: [], pts: [], fen: [] };
  function gather() {   // blízke prekážky sa hľadajú každých pár metrov, nie v každom kroku
    if (Math.hypot(ST.x - near.x, ST.z - near.z) < 4 && ++near.t < 60) return; near = { t: 0, x: ST.x, z: ST.z, signs: [], pts: [], fen: [] }; const R = 9;
    cells(PH, ST.x, ST.z, R, p => { if (on(p.id) && Math.hypot(p.x - ST.x, p.z - ST.z) < R + p.r) { if (p.h === undefined || p.h !== p.h) p.h = heightAt(p.x, p.z); near.pts.push(p); } }); cells(FH, ST.x, ST.z, R, s => { if (on(s[4])) near.fen.push(s); });
    if (DZ.data) DZ.data.forEach((p, i) => { const g = DZ.posts[i]; if (g && !p.lp && Math.abs(p.x - ST.x) < R && Math.abs(-p.y - ST.z) < R) near.signs.push([i, g]); });
  }
  function collide() {
    const c = Math.cos(ST.h), s = -Math.sin(ST.h), M = CAR.m, r = M.W / 2, off = M.L / 2 - r; let hit = 0; gather();
    for (const f of [off, 0, -off]) {
      const cx = () => ST.x + c * f, cz = () => ST.z + s * f; let bd = 1e9, bx = 0, bz = 0;
      for (let it = 0; it < 2; it++) { bd = 1e9; walls(cx(), cz(), r, ST.y + 0.6, (px, pz, d) => { if (d < bd) { bd = d; bx = px; bz = pz; } }); if (bd < r) hit = Math.max(hit, bump(bx, bz, r, cx(), cz(), bd, 0.18)); else break; }
      for (const p of near.pts) { const d = Math.hypot(cx() - p.x, cz() - p.z); if (d < r + p.r && ST.y - p.h < 1.6 && ST.y - p.h > -1.5) { const nx = (cx() - p.x) / (d || 1), nz = (cz() - p.z) / (d || 1); hit = Math.max(hit, bump(p.x + nx * p.r, p.z + nz * p.r, r, cx(), cz(), d - p.r, 0.22)); } }
      for (const q of near.fen) seg(cx(), cz(), r, q[0], q[1], q[2], q[3], (px, pz, d) => { const h = heightAt(px, pz); if (Math.abs(ST.y - h) > 1.3) return; const k = surf(px, pz, h + 0.2).k; if (k === 1 || k === 2) return; hit = Math.max(hit, bump(px, pz, r, cx(), cz(), d, 0.15)); });   // brána cez cestu neblokuje
      for (const [i, g] of near.signs) if (!g.userData.down && g.visible && Math.abs(ST.y - g.position.y) < 1.6 && Math.hypot(cx() - g.position.x, cz() - g.position.z) < r + 0.06) hitSign(i, g);
      if (window.PREMAVKA && PREMAVKA.on) for (const b of PREMAVKA.auta) { if (Math.abs(b.x - cx()) > 6 || Math.abs(b.z - cz()) > 6 || Math.abs(b.y - ST.y) > 2) continue; const w = b.W / 2, q = b.L / 2 - w, C = Math.cos(b.h) * q, S = -Math.sin(b.h) * q; seg(cx(), cz(), r + w, b.x - C, b.z - S, b.x + C, b.z + S, (px, pz, d) => { const nx = (cx() - px) / (d || 1), nz = (cz() - pz) / (d || 1); hit = Math.max(hit, bump(px + nx * w, pz + nz * w, r, cx(), cz(), d - w, 0.2)); }); }
      if (BUS.on) for (const b of BUS.act.values()) { const p = b.position; if (Math.abs(p.x - cx()) > 16 || Math.abs(p.z - cz()) > 16 || Math.abs(p.y - ST.y) > 3) continue; const bx_ = Math.cos(b.rotation.y), bz_ = -Math.sin(b.rotation.y); seg(cx(), cz(), r + 1.27, p.x + bx_ * 1.27, p.z + bz_ * 1.27, p.x + bx_ * 10.7, p.z + bz_ * 10.7, (px, pz, d) => { const nx = (cx() - px) / (d || 1), nz = (cz() - pz) / (d || 1); hit = Math.max(hit, bump(px + nx * 1.27, pz + nz * 1.27, r, cx(), cz(), d - 1.27, 0.2)); }); }
    }
    if (hit > 1.2) { ST.hitT = Math.min(0.5, hit * 0.04); ST.shake = Math.min(1, hit / 14); snd.thud(hit); }
  }
  function input(dt) {
    const k = X.keys(), B = CAR.btn; let gas = 0, brk = 0, st = 0;
    if (k.KeyW || k.ArrowUp || B.gas) gas = 1; if (k.KeyS || k.ArrowDown || B.brake) brk = 1; if (k.KeyA || k.ArrowLeft || B.left) st += 1; if (k.KeyD || k.ArrowRight || B.right) st -= 1; ST.hb = !!(k.Space || B.hand);
    const gp = navigator.getGamepads && [...navigator.getGamepads()].find(g => g && g.connected && g.buttons.length > 7); if (gp) { const a = gp.axes[0]; if (Math.abs(a) > 0.08) st = -Math.sign(a) * Math.pow(Math.abs(a), 1.5); gas = Math.max(gas, gp.buttons[7].value); brk = Math.max(brk, gp.buttons[6].value); if (gp.buttons[0].pressed) ST.hb = true; }
    if (ST.lock) { gas = ST.lock === 'fin' ? 0 : gas; brk = ST.lock === 'fin' ? 0.5 : 0; st = ST.lock === 'fin' ? st : 0; }
    ST.gas = gas; ST.brkIn = brk; const u = Math.abs(ST.v), rate = st === 0 || st * ST.sIn < 0 ? 9 : lerp(6, 3.4, clamp(u / 45, 0, 1)); ST.sIn = (ST.sIn || 0) + clamp(st - (ST.sIn || 0), -rate * dt, rate * dt);
  }
  function phys(dt) {
    const M = CAR.m.P, c = Math.cos(ST.h), s = Math.sin(ST.h); let u = ST.vx * c - ST.vz * s, vr = ST.vx * s + ST.vz * c; const au = Math.abs(u), off = ST.surfK === 0, mu = M.mu * (off ? 0.62 : ST.surfK === 2 ? 0.82 : 1) * (1 - 0.18 * (X.wet ? X.wet() : 0));
    const dmax = Math.min(0.6, WB * mu * G_ / Math.max(1, u * u) + 0.12), dl = ST.sIn * dmax; ST.st = dl; let ax = 0; ST.brk = false;
    if (ST.lock !== 'start') {
      if (ST.gas > 0 && u > -0.5) ax += ST.gas * Math.min(M.amax * (off ? 0.6 : 1), M.pow / Math.max(6, au)); else if (ST.gas > 0) { ax += 10; ST.brk = true; }
      if (ST.brkIn > 0) { if (u > 0.6) { ax -= ST.brkIn * 11 * Math.min(1, mu); ST.brk = true; } else if (!ST.gas && u > -9) ax -= 4.2 * ST.brkIn; }
    } else { ST.vx *= 0.9; ST.vz *= 0.9; ST.brk = true; }
    const roll = 0.12 + 0.012 * au + M.pow / Math.pow(M.vmax, 3) * u * u + (off ? Math.max(0, au - 9) * 0.28 : 0) + (!ST.gas ? 0.5 : 0) + (ST.hb ? 5.5 * Math.min(1, au / 3) : 0);
    ax -= Math.sign(u) * Math.min(roll, au / dt); if (!ST.air) ax -= G_ * Math.sin(ST.pit);
    if (au < 0.35 && !ST.gas && !ST.brkIn && Math.abs(ST.pit) < 0.35) { ax = -u / dt * 0.5; }
    if (!ST.air) {
      const long = clamp(Math.abs(ax) / (mu * G_), 0, 0.95), tyre = (a, m) => -m * G_ * 0.5 * Math.sin(1.42 * Math.atan(13 * a)), mr = mu * 1.1 * Math.sqrt(1 - 0.35 * long * long) * (ST.hb ? 0.42 : 1);
      const af = Math.atan2(vr - ST.w * LA, Math.max(au, 1.5)) + dl * (u < 0 ? -1 : 1), ar = Math.atan2(vr + ST.w * LB, Math.max(au, 1.5)), Ff = tyre(af, mu), Fr = tyre(ar, mr);
      const b = clamp((au - 2) / 5, 0, 1); let w1 = ST.w + (-LA * Ff + LB * Fr) * II * dt, v1 = vr + (Ff + Fr) * dt; w1 -= w1 * (ST.hb ? 0.5 : 1.7) * dt;   // tlmenie stáčania = stabilita
      const wk = u / WB * Math.tan(dl), kk = Math.min(1, dt * 12); ST.w = lerp(ST.w + (wk - ST.w) * kk, w1, b); vr = lerp(vr - vr * kk, v1, b); ST.ay = (Ff + Fr);
      ST.slip = au > 4 ? clamp((Math.max(Math.abs(ar), Math.abs(af) - 0.03) - 0.13) * 5 + (ST.hb ? 0.5 : 0), 0, 1) : 0; if (ST.brk && ST.brkIn > 0.9 && au > 22) ST.slip = Math.max(ST.slip, 0.25);
      u += ax * dt; ST.ax = ax;
    } else { ST.ax = 0; ST.ay = 0; ST.slip = 0; }
    ST.vx = u * c + vr * s; ST.vz = -u * s + vr * c; ST.h += ST.w * dt; ST.x += ST.vx * dt; ST.z += ST.vz * dt; ST.v = u;
    // výška: 4 kolesá na skutočnom povrchu, pruženie, gravitácia
    const f = [LA, LA, -LB, -LB], e = [-0.88, 0.88, -0.88, 0.88], H = ST.wh, c2 = Math.cos(ST.h), s2 = Math.sin(ST.h); let hi = -1e9, bad = false; const kd = [0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { const q = surf(ST.x + c2 * f[i] + s2 * e[i], ST.z - s2 * f[i] + c2 * e[i], ST.y + Math.sin(ST.pit) * f[i]); if (q.h !== q.h) { bad = true; break; } H[i] = q.h; kd[q.k]++; if (q.h > hi) hi = q.h; }
    if (bad) { ST.x -= ST.vx * dt * 2; ST.z -= ST.vz * dt * 2; ST.vx *= -0.3; ST.vz *= -0.3; return; }   // okraj mapy
    if (hi > ST.y - 0.7) for (let i = 0; i < 4; i++) if (H[i] < hi - 1.1) H[i] = Math.max(H[i], ST.y - 0.02);   // škára v moste alebo koleso za okrajom
    ST.surfK = kd[0] >= 3 ? 0 : kd[1] + kd[4] >= 2 ? 1 : kd[2] >= 2 ? 2 : kd[3] ? 3 : 1;
    const g = (H[0] + H[1] + H[2] + H[3]) / 4; let a = clamp((g - ST.y) * 260 - ST.vy * 26 + (ST.gv || 0) * 26, ST.y - g < 0.7 ? -G_ * 3 : -G_ * 1.25, 90);   /* prítlak: malé hrby auto neodlepia */ ST.gv = (ST.gv || 0) * 0.9 + 0.1 * u * clamp((H[0] + H[1] - H[2] - H[3]) / 2 / WB, -0.5, 0.5); /* zvislá rýchlosť podľa sklonu cesty */ ST.vy += a * dt; ST.y += ST.vy * dt;
    if (ST.y < g - 0.1) { if (ST.vy < -5) { snd.thud(-ST.vy * 0.6); ST.shake = 0.5; } ST.y = g - 0.1; ST.vy = Math.max(ST.vy, ST.gv); } ST.air = ST.y > g + 0.38; if (ST.air) ST.w *= 1 - 1.6 * dt;
    if (!ST.air) { const k = Math.min(1, dt * 14); ST.pit += (clamp(Math.atan2((H[0] + H[1] - H[2] - H[3]) / 2, WB), -0.7, 0.7) - ST.pit) * k; ST.rol += (clamp(Math.atan2((H[0] + H[2] - H[1] - H[3]) / 2, 1.76), -0.6, 0.6) - ST.rol) * k; } else ST.pit -= 0.12 * dt;
    collide();
    // náklon karosérie
    const tp = clamp(ST.ax * 0.0042, -0.045, 0.04), tr = clamp(-ST.ay * 0.0055, -0.06, 0.06); ST.bpv += ((tp - ST.bp) * 90 - ST.bpv * 11) * dt; ST.bp += ST.bpv * dt; ST.brv += ((tr - ST.br) * 90 - ST.brv * 11) * dt; ST.br += ST.brv * dt; ST.sp += u / CAR.m.R * dt;
  }
  const _o = [[0, 0], [0, 0]];
  function pose(c, x, y, z, h, pit, rol, st, spin, H, bp, br, brake) {
    c.root.position.set(x, y, z); c.root.rotation.set(rol, h, pit); c.body.rotation.set(br, 0, bp);
    for (const w of c.wheels) { w.o.rotation.set(0, w.front ? st : 0, -spin); if (H) { const pl = y + Math.sin(pit) * w.x - Math.sin(rol) * w.z; w.o.position.y = w.y0 + clamp(H[w.i] - pl, -0.07, 0.09); } }
    for (const w of c.pads) { w.o.rotation.y = w.front ? st : 0; if (H) w.o.position.y = w.y0; } if (c.brake) c.brake.emissiveIntensity = brake ? 2.2 + 1.2 * Math.max(0, lastN) : 0.3 + 0.9 * Math.max(0, lastN);
  }

  // ============================================================= EFEKTY: stopy pneumatík, dym
  const SK = 500, skG = new THREE.BufferGeometry(), skP = new Float32Array(SK * 18), skA = new Float32Array(SK * 6); let skI = 0, skL = null;
  skG.setAttribute('position', new THREE.BufferAttribute(skP, 3)); skG.setAttribute('a', new THREE.BufferAttribute(skA, 1));
  const skM = new THREE.Mesh(skG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, vertexShader: 'attribute float a; varying float v; void main(){ v=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float v; void main(){ gl_FragColor=vec4(.02,.02,.02,v); }' })); skM.frustumCulled = false; skM.renderOrder = 1;
  function skid() {
    if (ST.slip < 0.12 || ST.air) { skL = null; return; } const c = Math.cos(ST.h), s = Math.sin(ST.h), cur = [];
    for (const e of [-0.86, 0.86]) for (const w of [-0.12, 0.12]) { const x = ST.x - c * LB + s * (e + w), z = ST.z + s * LB + c * (e + w); cur.push(x, ST.wh[e < 0 ? 2 : 3] + 0.05, z); }
    if (skL && Math.hypot(cur[0] - skL[0], cur[2] - skL[2]) < 0.35) return;
    if (skL && Math.hypot(cur[0] - skL[0], cur[2] - skL[2]) < 4) for (const k of [0, 6]) { const q = skI * 18, A = i => [skL[k + i * 3], skL[k + i * 3 + 1], skL[k + i * 3 + 2]], B = i => [cur[k + i * 3], cur[k + i * 3 + 1], cur[k + i * 3 + 2]]; skP.set([...A(0), ...A(1), ...B(0), ...A(1), ...B(1), ...B(0)], q); skA.fill(Math.min(0.6, ST.slip * 0.7) * (ST.surfK === 0 ? 0.4 : 1), skI * 6, skI * 6 + 6); skI = (skI + 1) % SK; skG.attributes.position.needsUpdate = skG.attributes.a.needsUpdate = true; }
    skL = cur;
  }
  const smT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(), SMK = []; let smI = 0, smAcc = 0;
  for (let i = 0; i < 28; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smT, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; SMK.push({ s, t: 9 }); }
  function smoke(dt) {
    const dust = ST.surfK === 0 && Math.abs(ST.v) > 9 && !ST.air, on_ = ST.slip > 0.3 || dust; smAcc += dt;
    if (on_ && smAcc > 0.045) { smAcc = 0; const p = SMK[smI++ % SMK.length], e = smI % 2 ? 0.85 : -0.85, c = Math.cos(ST.h), s = Math.sin(ST.h); p.t = 0; p.k = dust ? 0.35 : 0.5 * ST.slip; p.s.position.set(ST.x - c * LB + s * e, ST.y + 0.25, ST.z + s * LB + c * e); p.vx = ST.vx * 0.12; p.vz = ST.vz * 0.12; p.s.material.color.setHex(dust ? 0xa08a66 : 0xe4e6e8).multiplyScalar(1 - 0.75 * lastN); p.s.visible = true; }
    for (const p of SMK) if (p.s.visible) { p.t += dt; if (p.t > 1.1) { p.s.visible = false; continue; } p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += 0.9 * dt; const z = 0.8 + p.t * 3; p.s.scale.set(z, z, 1); p.s.material.opacity = p.k * (1 - p.t / 1.1); }
  }

  // ============================================================= ZVUK (bez súborov, WebAudio)
  const snd = { ctx: null, mute: !!store('hra_ticho'),
    init() { if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const a = this.ctx = new C(), out = this.out = a.createGain(); out.gain.value = 0; out.connect(a.destination);
      const lp = this.lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 1.2; this.eg = a.createGain(); this.eg.gain.value = 0.16; lp.connect(this.eg); this.eg.connect(out);
      this.osc = [['sawtooth', 1, 0.5], ['square', 0.5, 0.32], ['sawtooth', 1.503, 0.18]].map(([t, k, g]) => { const o = a.createOscillator(), v = a.createGain(); o.type = t; v.gain.value = g; o.connect(v); v.connect(lp); o.start(); return { o, k }; });
      const nb = this.nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const loop = (type, f, q) => { const s = a.createBufferSource(), b = a.createBiquadFilter(), g = a.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); return g; }; this.sk = loop('bandpass', 1150, 5); this.wi = loop('lowpass', 520, 0.4); },
    gear(v) { const G = [0, 14, 25, 37, 49, 200], d = CAR.m.name === 'Dacia' ? 0.8 : 1; let g = 1; while (g < 5 && v > G[g] * d) g++; const a = G[g - 1] * d * 0.62, b = g === 5 ? 64 * d : G[g] * d; return { g, r: clamp((v - a) / (b - a), 0, 1) }; },
    tick(dt) { const v = Math.abs(ST.v || 0), gs = ST.gas || 0, sl = ST.slip || 0, e = this.gear(v); this.r = lerp(this.r || 0, Math.max(e.r, ST.lock === 'start' ? gs * 0.7 : 0, ST.air ? gs * 0.9 : 0), Math.min(1, dt * 9)); ST.gear = ST.v < -0.5 ? 'R' : v < 0.4 && !gs ? 'N' : e.g; if (!this.ctx) return; const t = this.ctx.currentTime, f = 48 + this.r * 150; this.osc.forEach(o => o.o.frequency.setTargetAtTime(f * o.k, t, 0.03)); this.lp.frequency.setTargetAtTime(280 + this.r * 1500 + gs * 700, t, 0.05); this.eg.gain.setTargetAtTime(0.07 + 0.1 * gs + 0.04 * this.r, t, 0.06); this.sk.gain.setTargetAtTime(ST.surfK === 0 ? 0 : sl * 0.22, t, 0.04); this.wi.gain.setTargetAtTime(Math.min(0.28, v * v / 9000 + (ST.surfK === 0 ? v * 0.006 : 0)), t, 0.1); this.out.gain.setTargetAtTime(this.mute || document.hidden || !CAR.on || PAUSE ? 0 : 0.8, t, 0.08); },
    burst(f, q, g, d, type) { if (!this.ctx || this.mute) return; const a = this.ctx, s = a.createBufferSource(), b = a.createBiquadFilter(), v = a.createGain(), t = a.currentTime; s.buffer = this.nb; b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(b); b.connect(v); v.connect(this.out); s.start(t, Math.random()); s.stop(t + d); },
    thud(v) { const n = performance.now(); if (n - (this.lt || 0) < 120) return; this.lt = n; this.burst(190, 0.8, clamp(v * 0.09, 0.08, 1.1), 0.3, 'lowpass'); if (v > 6) this.burst(2300, 1, 0.22, 0.22, 'bandpass'); },
    clang(v) { this.beep(690, 0.25, 'triangle', 0.18); this.beep(1130, 0.18, 'triangle', 0.12); this.thud(Math.min(5, v * 0.3)); },
    beep(f, d, type, g) { if (!this.ctx || this.mute) return; const a = this.ctx, o = a.createOscillator(), v = a.createGain(), t = a.currentTime; o.type = type || 'square'; o.frequency.value = f; v.gain.setValueAtTime(g || 0.12, t); v.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(v); v.connect(this.out); o.start(t); o.stop(t + d); },
    off() { if (this.ctx) { this.out.gain.value = 0; this.ctx.suspend(); } } };

  // ============================================================= TRATE, SÚPERI, PRETEKY
  const RACE = { on: false, st: '', signs: 0, T: null, ai: [], t: 0 }; let TRACKS = null, PAUSE = false;
  window.HRA = { preteky: () => RACE.on };      // počas pretekov sa mestská premávka skryje
  const loadTracks = () => TRACKS || (TRACKS = fetch('auto/trate.json?v=' + Date.now()).then(r => r.json()).then(a => a.map(prepT)).catch(e => { TRACKS = null; throw e; }));
  function prepT(t) {
    const n = t.n = t.p.length / 2, P = t.p, at = i => t.loop ? (i + n) % n : clamp(i, 0, n - 1); t.at = at; t.dx = new Float32Array(n); t.dz = new Float32Array(n); t.of = new Float32Array(n); t.R = new Float32Array(n); t.top = new Uint8Array(n); t.Y = new Float32Array(n).fill(NaN);
    for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i + 1), x = P[2 * b] - P[2 * a], z = P[2 * b + 1] - P[2 * a + 1], l = Math.hypot(x, z) || 1; t.dx[i] = x / l; t.dz[i] = z / l; }
    let o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = t.w[i] > 4.2 ? t.w[i] * 0.42 : t.w[i] * 0.15; for (const [a, b, v] of t.o || []) for (let i = a; i <= b; i++) o[i] = v;   // stopa v pravej polovici širokých ciest (v strede bývajú ostrovčeky a lampy)
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -8; k <= 8; k++) s += o[at(i + k)]; t.of[i] = s / 17; }
    t.lx = new Float32Array(n); t.lz = new Float32Array(n); for (let i = 0; i < n; i++) { t.lx[i] = P[2 * i] - t.dz[i] * t.of[i]; t.lz[i] = P[2 * i + 1] + t.dx[i] * t.of[i]; }   // vpravo od smeru jazdy
    for (let i = 0; i < n; i++) { const a = at(i - 3), b = at(i + 3), x1 = t.lx[i] - t.lx[a], z1 = t.lz[i] - t.lz[a], x2 = t.lx[b] - t.lx[i], z2 = t.lz[b] - t.lz[i], l = (Math.hypot(x1, z1) + Math.hypot(x2, z2)) / 2 || 1, an = Math.abs(wrapA(Math.atan2(z2, x2) - Math.atan2(z1, x1))); t.R[i] = l / Math.max(an, 1e-3); }
    for (const [a, b] of t.b) for (let i = a - 14; i <= b + 14; i++) t.top[at(i)] = 1; t.i0 = t.loop ? 0 : 14; t.end = t.loop ? n * t.laps : n - 8 - t.i0; return t;
  }
  const prof = (t, lat, acc, brk, vm) => { const n = t.n, v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = Math.min(vm, Math.sqrt(lat * t.R[i])); for (let k = 0; k < 2; k++) for (let i = n - 1; i >= 0; i--) { const j = t.at(i + 1); v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brk * 3)); } for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const j = t.at(i - 1); if (!t.loop && !i) continue; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * acc * 3)); } return v; };
  const trkY = (t, i, x, z) => { if (PJ.along(t.dx[i], t.dz[i])) { const p = PJ.at(x, z, 33); if (p === p) return p; } const g = heightAt(x, z); return g !== g ? NaN : surf(x, z, g, !!t.top[i]).h; };
  function pt(t, s, l) { s = t.loop ? (s % t.n + t.n) % t.n : clamp(s, 0, t.n - 1.001); const i = Math.floor(s), j = t.at(i + 1), f = s - i, dx = lerp(t.dx[i], t.dx[j], f), dz = lerp(t.dz[i], t.dz[j], f), q = Math.hypot(dx, dz) || 1; return { i, x: lerp(t.lx[i], t.lx[j], f) - dz / q * l, z: lerp(t.lz[i], t.lz[j], f) + dx / q * l, dx: dx / q, dz: dz / q }; }
  const NAMES = ['Hnilec', 'Tatran', 'Kopanec', 'Hornád'], AICOL = [0x0a3fb0, 0xe05a00, 0x0c7a3a, 0xb9bfc4, 0xb00808];
  async function makeAI(k, T, diff) {
    const col = AICOL.filter(c => c !== opt.color)[k], c = addShadow(await makeKoncept(col, true)); scene.add(c.root); const f = [0.86, 0.95, 1.03][diff] * (1 - k * 0.012);
    return { c, name: NAMES[k], col, prof: prof(T, 8.6 * f * f, 5.4 * f, 8, 52 * f), s: 0, l: 0, v: 0, y: NaN, h: 0, sp: 0, pit: 0, base: [-0.5, 0.5, -0.25, 0.25][k], fin: 0, pushV: 0 };
  }
  function stepAI(dt) {
    const T = RACE.T, all = [...RACE.ai, RACE.me];
    for (const a of RACE.ai) {
      const i = T.at(Math.floor(a.s) + 1), half = Math.max(1.2, T.w[i] * (T.w[i] > 4.2 ? 0.5 : 0.75) - 1.1); let tv = RACE.st === 'run' || RACE.st === 'fin' ? a.prof[i] * clamp(1 + (RACE.me.s - a.s) * 3 / 1500, 0.9, 1.12) : 0, tl = clamp(a.base * half, -half, half); if (a.fin) tv = Math.min(tv, 14);
      for (const o of all) { if (o === a) continue; const ds = (o.s - a.s) * 3, dl = o.l - a.l; if (ds > 0 && ds < 7 + a.v * 0.55 && Math.abs(dl) < 2.2) { const side = dl > 0 ? -1 : 1; tl = clamp(o.l + side * 2.6, -half, half); if (Math.abs(tl - o.l) < 1.9) tl = clamp(o.l - side * 2.6, -half, half); if (ds < 6.5) tv = Math.min(tv, Math.max(0, o.v - 1)); } else if (Math.abs(ds) < 5.5 && Math.abs(dl) < 2.7) tl = clamp(o.l - (dl > 0 ? 1 : -1) * 2.8, -half, half); }   // vedľa seba: uhni
      a.v += clamp(tv - a.v, -9 * dt, (a.v < 28 ? 6.5 : 4) * dt); a.l += clamp(tl - a.l, -1, 1) * Math.min(2.4, a.v * 0.2) * dt + a.pushV * dt; a.pushV *= Math.exp(-dt * 3); a.s += a.v * dt / 3; if (!T.loop) a.s = Math.min(a.s, T.n - 2);
      const p = pt(T, a.s, a.l), far = Math.hypot(p.x - ST.x, p.z - ST.z); a.x = p.x; a.z = p.z; const th = Math.atan2(-p.dz, p.dx) - Math.atan2(clamp(tl - a.l, -1, 1) * Math.min(2.4, a.v * 0.2), Math.max(6, a.v)) , dh = wrapA(th - a.h); a.h += far > 600 ? dh : dh * Math.min(1, dt * 9);
      a.c.root.visible = far < 900; if (!a.c.root.visible) { a.y = NaN; continue; }
      const c = Math.cos(a.h), s = -Math.sin(a.h), hy = f => { const x = p.x + c * f, z = p.z + s * f; return a.y === a.y && !T.top[p.i] ? surf(x, z, a.y).h : trkY(T, p.i, x, z); }, h1 = hy(LA), h2 = hy(-LB); if (h1 === h1 && h2 === h2) { const y = (h1 + h2) / 2; a.y = a.y === a.y && Math.abs(y - a.y) < 2 ? lerp(a.y, y, Math.min(1, dt * 16)) : y; a.pit += (clamp(Math.atan2(h1 - h2, WB), -0.5, 0.5) - a.pit) * Math.min(1, dt * 12); }
      a.sp += a.v / a.c.R * dt; pose(a.c, a.x, a.y, a.z, a.h, a.pit, 0, clamp(dh * 2.5, -0.4, 0.4), a.sp, null, 0, 0, tv < a.v - 1); a.c.beam.visible = lastN > 0.15 && far < 250; a.c.beam.material.opacity = 0.35 * lastN; svetla(a.c, far < 400 ? Math.max(0, lastN) : 0, tv < a.v - 1);
      // kontakt so súperom
      if (far < 5.5 && Math.abs(a.y - ST.y) < 2) { const r = 0.98, C = Math.cos(ST.h), S = -Math.sin(ST.h); for (const f of [-1.2, 0, 1.2]) for (const g of [-1.2, 0, 1.2]) { const cx = ST.x + C * f, cz = ST.z + S * f, ox = a.x + c * g, oz = a.z + s * g, d = Math.hypot(cx - ox, cz - oz); if (d >= 2 * r || d < 1e-4) continue; const nx = (cx - ox) / d, nz = (cz - oz) / d, avx = c * a.v, avz = s * a.v; ST.x += nx * (2 * r - d) * 0.6; ST.z += nz * (2 * r - d) * 0.6; ST.vx -= avx; ST.vz -= avz; const w0 = ST.w, hit = impulse(nx, nz, ox + nx * r, oz + nz * r, 0.05, 0.05) * 0.5; ST.w = w0 + clamp(ST.w - w0, -0.12, 0.12); ST.vx += avx; ST.vz += avz; a.pushV += clamp(-(nx * -p.dz + nz * p.dx) * (0.6 + hit * 0.5), -3, 3); a.v = Math.max(0, a.v - hit * 0.35 * (nx * c + nz * s < 0 ? 1 : -0.6)); if (hit > 1) { snd.thud(hit); ST.shake = Math.min(0.5, hit / 14); } } }
    }
  }
  function track() {   // postup hráča po trati
    const T = RACE.T, me = RACE.me; let bi = null, bd = 1e9; const c0 = Math.floor(me.s); for (let k = -14; k <= 34; k++) { const q = c0 + k; if (!T.loop && (q < 0 || q >= T.n)) continue; const i = T.at(q), d = Math.hypot(ST.x - T.p[2 * i], ST.z - T.p[2 * i + 1]) + Math.abs(k) * 0.02; if (d < bd) { bd = d; bi = q; } }
    me.d = bd; if (bi !== null && bd < T.w[T.at(bi)] + 16) { const i = T.at(bi); me.s = bi + clamp(((ST.x - T.p[2 * i]) * T.dx[i] + (ST.z - T.p[2 * i + 1]) * T.dz[i]) / 3, -0.5, 0.5); me.l = (ST.x - T.lx[i]) * -T.dz[i] + (ST.z - T.lz[i]) * T.dx[i]; if (bi > me.max) { me.max = bi; me.y = ST.y; } } me.v = ST.v;
    const i = T.at(Math.floor(me.s)), dir = (Math.cos(ST.h) * T.dx[i] - Math.sin(ST.h) * T.dz[i]) * Math.sign(ST.v || 1); me.wrong = dir < -0.3 && Math.abs(ST.v) > 4 ? (me.wrong || 0) + 1 : 0;
  }
  // čiara na ceste: zelená = plyn, žltá = pozor, červená = brzdi
  const RB = 46, rbG = new THREE.BufferGeometry(), rbP = new Float32Array(RB * 6), rbC = new Float32Array(RB * 6); { const ix = []; for (let i = 0; i < RB - 1; i++) if (i % 2 === 0) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } rbG.setIndex(ix); rbG.setAttribute('position', new THREE.BufferAttribute(rbP, 3)); rbG.setAttribute('color', new THREE.BufferAttribute(rbC, 3)); }
  const rbM = new THREE.Mesh(rbG, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 })); rbM.frustumCulled = false; rbM.renderOrder = 1; let rbS = -1;
  function ribbon() {
    const T = RACE.T, s0 = Math.floor(RACE.me.s / 2) * 2 + 2; if (s0 !== rbS) { rbS = s0; for (let k = 0; k < RB; k++) { const i = T.at(s0 + k), x = T.lx[i], z = T.lz[i], q = k * 6; if (T.Y[i] !== T.Y[i] || k > 30 || k < 3) T.Y[i] = trkY(T, i, x, z); const y = (T.Y[i] === T.Y[i] ? T.Y[i] : 0) + 0.09, w = 0.42; rbP[q] = x - T.dz[i] * w; rbP[q + 1] = y; rbP[q + 2] = z + T.dx[i] * w; rbP[q + 3] = x + T.dz[i] * w; rbP[q + 4] = y; rbP[q + 5] = z - T.dx[i] * w; } rbG.attributes.position.needsUpdate = true; }
    const v = Math.abs(ST.v); for (let k = 0; k < RB; k++) { const lim = T.pv[T.at(s0 + k)], can = Math.sqrt(Math.max(0, v * v - 2 * 8 * k * 3)), d = clamp((can - lim) / 5 + 0.35, 0, 1), q = k * 6, r = d < 0.5 ? d * 2 : 1, g = d < 0.5 ? 0.85 : 0.85 * (1 - (d - 0.5) * 2); for (const o of [0, 3]) { rbC[q + o] = r; rbC[q + o + 1] = g; rbC[q + o + 2] = 0.12; } } rbG.attributes.color.needsUpdate = true;
  }
  const GATES = [];
  function gate(T, i, text) {
    const w = Math.max(4.5, T.w[i] + 1.2), g = new THREE.Group(), c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'), start = !!text; x.fillStyle = start ? '#111' : '#0e2a4d'; x.fillRect(0, 0, 1024, 128); if (start) for (let a = 0; a < 32; a++) for (let b = 0; b < 4; b++) if (a < 6 || a > 25) { x.fillStyle = (a + b) % 2 ? '#fff' : '#111'; x.fillRect(a * 32, b * 32, 32, 32); }
    x.fillStyle = start ? '#fff' : '#ffb347'; x.font = '700 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text || '▲  ▲  ▲  ▲  ▲', 512, 68); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    const pm = new THREE.MeshLambertMaterial({ color: start ? 0xe8e8e8 : 0xff8a1f, emissive: start ? 0x222222 : 0x5a2a00 }), pg = new THREE.CylinderGeometry(0.13, 0.13, 6.4, 10), bm = new THREE.MeshBasicMaterial({ map: t, side: THREE.FrontSide }), bg = new THREE.PlaneGeometry(2 * w, start ? 1.5 : 0.95);
    for (const e of [-1, 1]) { const p = new THREE.Mesh(pg, pm); p.position.set(0, 3.2, e * w); g.add(p); const b = new THREE.Mesh(bg, bm); b.position.set(e * 0.09, 5.6, 0); b.rotation.y = e * Math.PI / 2; g.add(b); } g.rotation.y = Math.atan2(-T.dz[i], T.dx[i]); g.position.set(T.p[2 * i], -999, T.p[2 * i + 1]); g.userData = { i, ok: 0 }; scene.add(g); GATES.push(g);
  }
  let gateT = 0;
  function gates() { if (performance.now() - gateT < 500) return; gateT = performance.now(); for (const g of GATES) { const d = Math.hypot(g.position.x - ST.x, g.position.z - ST.z); if (d > 700) { g.visible = false; g.userData.ok = 0; } else if (g.userData.ok < 6) { const y = trkY(RACE.T, g.userData.i, g.position.x, g.position.z); if (y === y) { g.position.y = y; g.visible = true; g.userData.ok++; } } } }
  const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
  function clearRace() { RACE.on = false; RACE.st = ''; RACE.ai.forEach(a => { scene.remove(a.c.root); a.c.root.traverse(o => { if (o.isMesh && o.material) { MATS.delete(o.material); o.material.dispose(); } }); }); RACE.ai = []; GATES.forEach(g => { scene.remove(g); g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }); GATES.length = 0; scene.remove(rbM); ST.lock = false; hud.race(false); }
  function place(x, z, h, y, top) { Object.assign(ST, { x, z, h, camH: h, vx: 0, vz: 0, w: 0, v: 0, vy: 0, gv: 0, gp: undefined, st: 0, sIn: 0, pit: 0, rol: 0, slip: 0, look: 0, shake: 0, camV: 0 }); near.x = 1e9; skL = null; const g = heightAt(x, z); ST.y = surf(x, z, y === undefined || y !== y ? g : y, top).h; if (ST.y !== ST.y) ST.y = g === g ? g : 0; }
  const waitReady = async (x, z, msg) => { const t0 = performance.now(); for (;;) { const L = [...tiles.values()].filter(t => X.rectDist(t, x, z) < 260), n = L.filter(t => (t.obj !== null && !t.objBusy) && t.heights[0]).length; hud.msg(msg, `${n} / ${L.length}`); if (n === L.length && L.length || performance.now() - t0 > 45000 || !CAR.on) break; await new Promise(r => setTimeout(r, 200)); } syncGrids(true); };
  let runId = 0;
  async function startRace(id) {
    const my = ++runId; hud.menu(false); hud.res(false); snd.init(); const T = (await loadTracks()).find(t => t.id === id); if (my !== runId) return; clearRace(); restoreSigns(); T.Y.fill(NaN); T.pv = prof(T, 11.5, 8, 9.5, 60);
    const nAI = opt.mode === 'cas' ? 0 : 4, slot = k => ({ s: T.i0 - 1.5 - k * 2.4, l: (k % 2 ? 1 : -1) * Math.min(1.5, T.w[T.i0] * 0.3) }), m = slot(nAI), p = pt(T, T.loop ? m.s + T.n : m.s, m.l); PAUSE = false;
    if (!CAR.on && !await enter(p)) return; place(p.x, p.z, Math.atan2(-p.dz, p.dx), undefined, !!T.top[p.i]); CAR.frozen = true; frame(0); await waitReady(p.x, p.z, 'Pripravujem trať…'); if (!CAR.on || my !== runId) { CAR.frozen = false; return; }
    const ai = await Promise.all(Array.from({ length: nAI }, (_, k) => makeAI(k, T, opt.diff))); if (!CAR.on || my !== runId) { ai.forEach(a => scene.remove(a.c.root)); CAR.frozen = false; return; }
    ai.forEach((a, k) => Object.assign(a, slot(k))); ai.forEach(a => { a.h = Math.atan2(-pt(T, a.s, 0).dz, pt(T, a.s, 0).dx); });
    Object.assign(RACE, { on: true, T, ai, t: 0, signs: 0, me: { s: m.s, l: m.l, v: 0, max: m.s, y: ST.y, name: 'Ty', lapT: 0, laps: [] }, st: 'cd', cd: 3.6, order: [], id }); place(p.x, p.z, Math.atan2(-p.dz, p.dx), undefined, !!T.top[p.i]); ST.lock = 'start'; CAR.frozen = false;
    gate(T, T.i0, T.loop ? 'ŠTART · CIEĽ' : 'ŠTART'); if (!T.loop) gate(T, T.n - 8, 'CIEĽ'); const step = Math.round(T.n / Math.round(T.n / 190)); for (let i = T.i0 + step; i < T.n - 60; i += step) gate(T, i); scene.add(rbM); rbS = -1; hud.race(true); hud.msg(T.name, T.loop ? `${T.laps} ${T.laps === 1 ? 'kolo' : 'kolá'} · ${(T.L / 1000).toFixed(1).replace('.', ',')} km` : (T.L / 1000).toFixed(1).replace('.', ',') + ' km'); hud.drawMap(); X.refresh();
  }
  function finish() {
    const T = RACE.T, me = RACE.me; RACE.st = 'fin'; ST.lock = 'fin'; me.fin = RACE.t; const key = 'hra_best_' + T.id, b = store(key), rec = !b || me.fin < b; if (rec) store(key, me.fin);
    const L = [...RACE.ai.map(a => ({ n: a.name, t: a.fin || RACE.t + (T.end + T.i0 - a.s) * 3 / Math.max(14, a.v || 14) })), { n: 'Ty', t: me.fin, me: 1 }].sort((a, b) => a.t - b.t); const pos = L.findIndex(q => q.me) + 1; snd.beep(660, 0.15); setTimeout(() => snd.beep(880, 0.35), 160); hud.msg(RACE.ai.length ? pos + '. miesto' : 'Cieľ!', fmt(me.fin)); setTimeout(() => { if (RACE.st === 'fin') hud.res({ L, pos, rec, best: rec ? me.fin : b, laps: me.laps, signs: RACE.signs, T }); }, 1800);
  }
  function stepRace(dt) {
    const T = RACE.T, me = RACE.me;
    if (RACE.st === 'cd') { const a = Math.ceil(RACE.cd); RACE.cd -= dt; const b = Math.ceil(RACE.cd); if (b !== a && b <= 3) { if (b > 0) { hud.msg(String(b), '', 1); snd.beep(440, 0.16); } else { hud.msg('ŠTART!', '', 1); snd.beep(880, 0.5); ST.lock = false; RACE.st = 'run'; } } }
    else if (RACE.st === 'run') RACE.t += dt;
    track(); stepAI(dt); for (const a of RACE.ai) if (!a.fin && a.s - T.i0 >= T.end) a.fin = RACE.t;
    if (RACE.st === 'run') { const lap = Math.floor((me.max - T.i0) / T.n); if (T.loop && lap > me.laps.length && lap < T.laps) { const l = RACE.t - me.lapT; me.laps.push(l); me.lapT = RACE.t; hud.msg('Posledné kolo', fmt(l)); snd.beep(740, 0.2); } if (me.max - T.i0 >= T.end) { if (T.loop) me.laps.push(RACE.t - me.lapT); finish(); } }
    ribbon(); gates();
  }
  function resetCar() {   // R: späť na cestu
    if (!CAR.on || ST.lock) return; if (RACE.on) { const T = RACE.T, i = T.at(Math.max(0, Math.floor(RACE.me.max))); RACE.me.s = Math.max(T.loop ? -99 : 0, RACE.me.max); place(T.lx[i], T.lz[i], Math.atan2(-T.dz[i], T.dx[i]), T.top[i] ? undefined : RACE.me.y, !!T.top[i]); return; }
    const s = X.snap(ST.x, ST.z, ST.h), g = heightAt(s.x, s.z); place(s.x, s.z, s.h, g, true);
  }

  // ============================================================= HUD A MENU
  const css = document.createElement('style'); css.textContent = `
#hra{position:fixed;inset:0;pointer-events:none;z-index:5;font-family:system-ui,sans-serif;color:#fff;display:none}body.auto #hra{display:block}
#hra .sp{position:absolute;right:18px;bottom:148px;width:170px;height:170px}body.dotyk #hra .sp{width:112px;height:112px;right:auto;left:50%;margin-left:-56px;bottom:14px}
#hra .top{position:absolute;left:50%;top:14px;transform:translateX(-50%);display:none;gap:22px;background:rgba(12,17,15,.72);border-radius:8px;padding:8px 20px;white-space:nowrap}#hra.race .top{display:flex}
#hra .top div{text-align:center;font:700 22px system-ui;font-variant-numeric:tabular-nums}#hra .top small{display:block;font:500 11px system-ui;opacity:.7}
#hra .map{position:absolute;right:16px;top:58px;width:170px;height:170px;background:rgba(12,17,15,.62);border-radius:8px;display:none}#hra.race .map{display:block}
#hra .msg{position:absolute;left:0;right:0;top:24%;text-align:center;font:800 64px system-ui;text-shadow:0 3px 16px rgba(0,0,0,.65);opacity:0;transition:opacity .25s}#hra .msg small{display:block;font:600 24px system-ui}
#hra .warn{position:absolute;left:0;right:0;top:44%;text-align:center;font:700 24px system-ui;color:#ffcf4a;text-shadow:0 2px 10px #000}
#hra .tb{position:absolute;left:14px;top:74px;display:flex;flex-direction:column;gap:8px;pointer-events:auto}#hra .tb button{height:38px;min-width:44px;background:rgba(12,17,15,.72);color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:6px;font:600 13px system-ui;padding:0 12px;cursor:pointer}
#hraM,#hraR{position:fixed;inset:0;z-index:20;background:rgba(6,10,9,.72);display:none;align-items:center;justify-content:center;color:#eef2ef;font-family:system-ui,sans-serif;padding:12px}
.hbox{background:#141b18;border:1px solid #33403a;border-radius:10px;padding:22px 24px;width:min(720px,100%);max-height:94vh;overflow:auto;box-sizing:border-box}.hbox h2{margin:0 0 14px;font:800 26px system-ui;color:#fff;letter-spacing:0;text-transform:none}
.hbox h3{font:600 13px system-ui;margin:16px 0 7px;color:#a9b7b0}.htr{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.hrow{display:flex;flex-wrap:wrap;gap:8px}
.hbox button{background:#1f2925;color:#eef2ef;border:1px solid #3a4841;border-radius:7px;padding:9px 14px;font:600 14px system-ui;cursor:pointer;text-align:left}.hbox button:hover{border-color:#7e9488}.hbox button.sel{border-color:#e07b45;background:#3a261b}.hbox button:focus-visible{outline:2px solid #e07b45}
.htr button{display:block;height:auto}.htr canvas{height:130px;width:130px;display:block;margin:0 auto 8px}.htr span{display:block;font:400 12px/1.35 system-ui;color:#b4c1ba;margin-top:3px}.hbox .col{width:38px;height:34px;padding:0}.hgo{display:flex;gap:10px;margin-top:20px}.hbox .go{background:#e07b45;color:#1a0f08;border-color:#e07b45;font-weight:800;font-size:16px;padding:11px 26px}
.hbox table{width:100%;border-collapse:collapse;font:500 16px system-ui;font-variant-numeric:tabular-nums}.hbox td{padding:7px 6px;border-bottom:1px solid #2a352f}.hbox tr.me{color:#ffb27f;font-weight:700}.hbox td:last-child{text-align:right}
body.auto .panel{display:none}body.auto #badge{z-index:6}
#carUi button[data-c=hand]{width:60px;height:60px;font-size:11px;align-self:flex-end}
@media(max-width:700px){#hra .sp{width:120px;height:120px;right:10px}#hra .top{gap:12px;padding:6px 10px;top:46px}#hra .top div{font-size:15px}#hra .map{width:104px;height:104px;top:106px;right:10px}#hra .msg{font-size:42px}#hra .tb{top:106px}.htr{grid-template-columns:1fr}.htr canvas{display:none}.hbox{padding:16px}#carUi button{width:62px!important;height:62px!important}#carUi button[data-c=gas]{height:84px!important}#carUi>div{gap:8px!important}#carUi>div:first-child{left:8px!important}#carUi>div:last-child{right:8px!important}body.dotyk #hra .sp{bottom:112px;width:104px;height:104px;margin-left:-52px}}
#hra .tb button[data-b=viac]{display:none}body.dotyk #hra .tb button{height:42px}body.dotyk #hra .tb button[data-b=viac]{display:block;width:44px;padding:0;font-size:20px;line-height:1}body.dotyk #hra .tb:not(.on) button:not([data-b=viac]){display:none}
@media(max-height:480px) and (orientation:landscape){body.dotyk #hra .tb{top:8px;left:10px;flex-direction:row}body.dotyk #hra .sp{left:62px;top:4px;bottom:auto;margin:0;width:84px;height:84px}body.dotyk #hra:has(.tb.on) .sp{top:54px}#hra .msg{font-size:34px;top:30%}#hra .msg small{font-size:18px}#hra .warn{font-size:18px;top:52%}
#hra .top{top:8px;gap:14px;padding:5px 12px}#hra .top div{font-size:16px}#hra .map{width:96px;height:96px;top:44px;right:12px}#carUi>div{bottom:12px!important;gap:10px!important}#carUi button{width:64px!important;height:64px!important;opacity:.8}#carUi button[data-c=hand]{width:52px!important;height:52px!important;font-size:10px}#carUi button[data-c=gas]{height:88px!important}}`; document.head.appendChild(css);
  document.body.insertAdjacentHTML('beforeend', `<div id="hra"><div class="top"><div><small>Poradie</small><b data-h="pos"></b></div><div><small data-h="lapn">Kolo</small><b data-h="lap"></b></div><div><small>Čas</small><b data-h="time"></b></div><div><small>Rekord</small><b data-h="best"></b></div></div><canvas class="map" width="340" height="340"></canvas><canvas class="sp" width="380" height="380"></canvas><div class="msg"><span></span><small></small></div><div class="warn"></div>
<div class="tb"><button data-b="viac" aria-label="Možnosti jazdy" aria-expanded="false">☰</button><button data-b="menu">Preteky</button><button data-b="cam" title="Kláves C">Kamera</button><button data-b="reset" title="Kláves R">Na cestu</button><button data-b="cesty" title="Kláves T">Prejdené</button><button data-b="snd" title="Kláves M"></button></div></div><div id="hraM"></div><div id="hraR"></div>`);
  const H = document.getElementById('hra'), q = s => H.querySelector(s), spC = q('.sp').getContext('2d'), mpC = q('.map').getContext('2d'); let msgT = 0;
  const opt = Object.assign({ car: 'dacia', color: COLORS.Červená, mode: 'preteky', diff: 1, track: 'mosty', cam: 0 }, store('hra_opt') || {});
  function trackPic(T, x, S, pad) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < T.n; i++) { a = Math.min(a, T.lx[i]); c = Math.max(c, T.lx[i]); b = Math.min(b, T.lz[i]); d = Math.max(d, T.lz[i]); } const k = (S - 2 * pad) / Math.max(c - a, d - b), ox = (S - (c - a) * k) / 2 - a * k, oy = (S - (d - b) * k) / 2 - b * k; T.pic = [k, ox, oy]; x.lineJoin = 'round'; for (const [w, col] of [[S / 34, 'rgba(0,0,0,.8)'], [S / 60, '#fff']]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); for (let i = 0; i < T.n; i += 3) x.lineTo(T.lx[i] * k + ox, T.lz[i] * k + oy); if (T.loop) x.closePath(); x.stroke(); } }
  const hud = {
    set(k, v) { const e = this['_' + k] || (this['_' + k] = q(`[data-h=${k}]`)); if (e.textContent !== v) e.textContent = v; },
    msg(a, b, t) { q('.msg span').textContent = a; q('.msg small').textContent = b || ''; q('.msg').style.opacity = 1; msgT = performance.now() + (t || 2) * 1000; },
    race(on) { H.classList.toggle('race', on); if (!on) q('.warn').textContent = ''; },
    drawMap() { const c = document.createElement('canvas'); c.width = c.height = 340; trackPic(RACE.T, c.getContext('2d'), 340, 26); this.bg = c; },
    tick() {
      const v = Math.abs(ST.v) * 3.6, x = spC, C = 190; x.clearRect(0, 0, 380, 380); x.fillStyle = 'rgba(12,17,15,.66)'; x.beginPath(); x.arc(C, C, 184, 0, 7); x.fill(); const a0 = Math.PI * 0.75, sw = Math.PI * 1.5, mx = CAR.m.name === 'Dacia' ? 200 : 260; x.lineWidth = 16; x.strokeStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.arc(C, C, 160, a0, a0 + sw); x.stroke();
      x.strokeStyle = snd.r > 0.9 ? '#ff4b2b' : '#f0874d'; x.beginPath(); x.arc(C, C, 160, a0, a0 + sw * clamp(v / mx, 0.001, 1)); x.stroke(); x.fillStyle = 'rgba(255,255,255,.75)'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '600 20px system-ui'; for (let k = 0; k <= mx; k += 40) { const a = a0 + sw * k / mx; x.fillText(k, C + Math.cos(a) * 128, C + Math.sin(a) * 128); }
      x.fillStyle = '#fff'; x.font = '800 92px system-ui'; x.fillText(Math.round(v), C, C - 2); x.font = '600 24px system-ui'; x.fillText('km/h', C, C + 56); x.font = '800 40px system-ui'; x.fillStyle = '#ffb27f'; x.fillText(ST.gear || 'N', C, C + 118); if (msgT && performance.now() > msgT) { q('.msg').style.opacity = 0; msgT = 0; }
      if (!RACE.on) return; const T = RACE.T, me = RACE.me, pos = 1 + RACE.ai.filter(a => a.s > me.s).length; this.set('pos', RACE.ai.length ? `${pos} / ${RACE.ai.length + 1}` : '–'); this.set('lapn', T.loop ? 'Kolo' : 'Zostáva'); this.set('lap', T.loop ? `${clamp(Math.floor((me.max - T.i0) / T.n) + 1, 1, T.laps)} / ${T.laps}` : `${Math.max(0, (T.end + T.i0 - me.s) * 3 / 1000).toFixed(1).replace('.', ',')} km`); this.set('time', fmt(me.fin || RACE.t)); const b = store('hra_best_' + T.id); this.set('best', b ? fmt(b) : '–');
      const w = me.wrong > 25 ? 'Ideš opačným smerom' : me.d > T.w[T.at(Math.floor(me.s))] + 16 ? (X.touch() ? 'Mimo trate – ťukni na „Na cestu“' : 'Mimo trate – stlač R') : ''; if (q('.warn').textContent !== w) q('.warn').textContent = w;
      const [k, ox, oy] = T.pic, m = mpC; m.clearRect(0, 0, 340, 340); m.drawImage(this.bg, 0, 0); const dot = (x_, z_, c, r) => { m.fillStyle = c; m.strokeStyle = '#000'; m.lineWidth = 3; m.beginPath(); m.arc(x_ * k + ox, z_ * k + oy, r, 0, 7); m.fill(); m.stroke(); }; RACE.ai.forEach(a => dot(a.x || 0, a.z || 0, '#' + a.col.toString(16).padStart(6, '0'), 9)); dot(ST.x, ST.z, '#ffb27f', 12);
    },
    snd() { H.querySelector('[data-b=snd]').textContent = snd.mute ? 'Zvuk: vyp.' : 'Zvuk: zap.'; },
    async menu(open) {
      const M = document.getElementById('hraM'); if (!open) { M.style.display = 'none'; PAUSE = false; return; } PAUSE = true; let T; try { T = await loadTracks(); } catch (e) { console.error(e); PAUSE = false; return; } M.style.display = 'flex'; const sel = (a, b) => a === b ? ' class="sel"' : '';
      M.innerHTML = `<div class="hbox"><h2>Ulicami Novej</h2><div class="htr">${T.map(t => { const b = store('hra_best_' + t.id); return `<button data-track="${t.id}"${sel(opt.track, t.id)}><canvas width="200" height="200"></canvas>${t.name}<span>${t.desc}</span><span>${t.loop ? t.laps + '× ' : ''}${(t.L / 1000).toFixed(1).replace('.', ',')} km${b ? ' · rekord ' + fmt(b) : ''}</span></button>`; }).join('')}</div>
<h3>Režim</h3><div class="hrow"><button data-mode="preteky"${sel(opt.mode, 'preteky')}>So súpermi</button><button data-mode="cas"${sel(opt.mode, 'cas')}>Na čas</button></div><h3>Súperi</h3><div class="hrow">${['Ľahkí', 'Strední', 'Ťažkí'].map((n, i) => `<button data-diff="${i}"${sel(opt.diff, i)}>${n}</button>`).join('')}</div>
<h3>Auto</h3><div class="hrow"><button data-car="koncept"${sel(opt.car, 'koncept')}>Športový koncept</button><button data-car="dacia"${sel(opt.car, 'dacia')}>Dacia Jogger</button>${Object.entries(COLORS).map(([n, c]) => `<button class="col${opt.color === c ? ' sel' : ''}" data-color="${c}" title="${n}" aria-label="${n}" style="background:#${c.toString(16).padStart(6, '0')};${opt.color === c ? 'outline:3px solid #fff' : ''}"></button>`).join('')}</div>
<div class="hgo"><button class="go" data-go="race">Štart</button><button data-go="free">Voľná jazda</button><button data-go="close">Zavrieť</button></div></div>`; M.querySelectorAll('.htr canvas').forEach((c, i) => trackPic(T[i], c.getContext('2d'), 200, 18));
    },
    res(d) { const R = document.getElementById('hraR'); if (!d) { R.style.display = 'none'; return; } R.style.display = 'flex'; R.innerHTML = `<div class="hbox"><h2>${d.L.length > 1 ? d.pos + '. miesto' : 'Cieľ'} · ${d.T.name}</h2><table>${d.L.map((l, i) => `<tr${l.me ? ' class="me"' : ''}><td>${i + 1}.</td><td>${l.n}</td><td>${fmt(l.t)}</td></tr>`).join('')}</table><p>${d.rec ? 'Nový rekord trate!' : 'Rekord trate: ' + fmt(d.best)}${d.laps.length > 1 ? ' · najlepšie kolo ' + fmt(Math.min(...d.laps)) : ''} · zrazené značky: ${d.signs}</p><div class="hgo"><button class="go" data-go="again">Znova</button><button data-go="menu">Iná trať</button><button data-go="free">Voľná jazda</button></div></div>`; }
  };
  hud.snd();
  document.getElementById('hraM').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) { if (e.target.id === 'hraM') hud.menu(false); return; } const d = b.dataset; if (d.track) opt.track = d.track; if (d.mode) opt.mode = d.mode; if (d.diff) opt.diff = +d.diff; if (d.car) opt.car = d.car; if (d.color) { opt.color = +d.color; opt.car = 'koncept'; } store('hra_opt', opt);
    if (d.go === 'close') return hud.menu(false); if (d.go) { hud.menu(false); try { if (d.go === 'race') await swapCar(), await startRace(opt.track); else await free(); } catch (x) { fail(x); } } else hud.menu(true);
  });
  document.getElementById('hraR').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; hud.res(false); const g = b.dataset.go; if (g === 'again') startRace(RACE.id).catch(fail); else if (g === 'menu') hud.menu(true); else free().catch(fail); });
  const act = { cesty: () => KON && KON.mapa(), menu: () => hud.menu(true), cam: () => { opt.cam = (opt.cam + 1) % 3; store('hra_opt', opt); }, reset: resetCar, snd: () => { snd.mute = !snd.mute; store('hra_ticho', snd.mute); hud.snd(); } };
  H.querySelector('.tb').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { const tb = b.parentNode, on = b.dataset.b === 'viac' ? !tb.classList.contains('on') : b.dataset.b === 'snd' && tb.classList.contains('on'); tb.classList.toggle('on', on); tb.firstChild.setAttribute('aria-expanded', on); } if (b && b.dataset.b !== 'viac') { b.blur(); act[b.dataset.b](); } });
  addEventListener('keydown', e => { if (!CAR.on || e.repeat || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (e.code === 'KeyC') act.cam(); if (e.code === 'KeyR') act.reset(); if (e.code === 'KeyM') act.snd(); if (e.code === 'KeyP') hud.menu(document.getElementById('hraM').style.display !== 'flex'); });

  // ============================================================= KAMERA
  const _t = new V3();
  function cam(dt) {
    const v = Math.abs(ST.v), back = X.keys().KeyB, mode = opt.cam, vh = v > 4 && ST.v > 0 ? Math.atan2(-ST.vz, ST.vx) : ST.h, tgt = ST.h + clamp(wrapA(vh - ST.h), -0.5, 0.5) * 0.55; ST.camH += wrapA(tgt - ST.camH) * (1 - Math.exp(-dt * (4.2 + v * 0.06)));
    if (X.drag()) ST.look = 1.5; else if ((ST.look -= dt) < 0 && v > 1) X.view.yaw = wrapA(X.view.yaw) * Math.exp(-dt * 2.5); ST.shake = (ST.shake || 0) * Math.exp(-dt * 6);
    const fov = 58 + clamp(v / 60, 0, 1) * 16; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
    const sh = ST.shake * 0.16, jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh; camera.rotation.order = 'YXZ'; const cy = Math.cos(ST.h), sy = -Math.sin(ST.h);
    if (mode === 2) { const y = ST.y + 1.18; camera.position.set(ST.x + cy * 0.95, y + Math.sin(ST.pit) * 0.95 + jy, ST.z + sy * 0.95); camera.rotation.set(ST.pit * 0.9 - 0.05, ST.h - Math.PI / 2 + X.view.yaw + (back ? Math.PI : 0), -ST.rol * 0.6 + jx * 0.2); CAR.m.root.visible = false; return; } CAR.m.root.visible = true;
    const a = ST.camH - Math.PI / 2 + X.view.yaw + (back ? Math.PI : 0), el = clamp(-X.view.pitch, 0.05, 1.3), D0 = (mode ? 9.5 : 6.4) + v * 0.028, ty = ST.y + 1.05; let D = D0; const sx = Math.sin(a), sz = Math.cos(a);
    for (let d = 2.6; d < D0; d += 0.5) { let w = false; walls(ST.x + sx * Math.cos(el) * d, ST.z + sz * Math.cos(el) * d, 0.35, ty + Math.sin(el) * d, () => { w = true; }); if (w) { D = Math.max(2.4, d - 0.6); break; } } ST.camD = ST.camD === undefined || D < ST.camD ? D : ST.camD + (D - ST.camD) * Math.min(1, dt * 3); D = ST.camD;
    const cx = ST.x + sx * Math.cos(el) * D, cz = ST.z + sz * Math.cos(el) * D; ST.camY = ST.camY === undefined || Math.abs(ST.camY - ty) > 3 ? ty : ST.camY + (ty - ST.camY) * Math.min(1, dt * 11); const g = surf(cx, cz, ST.y + 0.3).h; let y = ST.camY + Math.sin(el) * D; if (g === g && g < ST.y + 3 && y < g + 0.55) y = g + 0.55;
    camera.position.set(cx + jx, y + jy, cz); camera.rotation.set(-Math.atan2(y - ST.camY - 0.25, Math.cos(el) * D), a, 0);
  }

  // ============================================================= RIADENIE
  let cars = {}, busy = false, acc = 0, slowT = 0, slowN = 0, saved = null;
  const fail = e => { console.error(e); $('btnCar').textContent = 'Auto sa nenačítalo – skús znova'; if (CAR.on) hud.msg('Nenačítalo sa', 'skús to znova', 4); };
  async function getCar() { const id = opt.car; if (!cars[id]) { const c = addShadow(id === 'dacia' ? await makeDacia() : await makeKoncept(opt.color, false)); cars[id] = c; } cars[id].setColor(opt.color); return cars[id]; }
  async function swapCar() { const c = await getCar(); if (CAR.on && CAR.m !== c) { scene.remove(CAR.m.root); scene.add(c.root); } CAR.m = c; lastN = -1; return c; }
  async function enter(at) {
    if (busy) return false; busy = true; $('btnCar').textContent = 'Načítavam auto…'; try { await Promise.all([swapCar(), loadObst()]); } finally { busy = false; $('btnCar').textContent = 'Jazdiť autom'; }
    if (!X.enterWalk(at.x, at.z)) return false; CAR.on = true; X.view.yaw = 0; X.view.pitch = -0.2; X.clearKeys(); CAR.btn = {}; document.body.classList.add('auto'); document.body.classList.toggle('dotyk', X.touch()); $('badge').textContent = X.touch() ? '✕ koniec jazdy' : 'Esc = koniec jazdy'; scene.add(CAR.m.root, skM, kuM); SMK.forEach(p => scene.add(p.s)); saved = { fov: camera.fov, ratio: renderer.getPixelRatio(), detail: X.detail() }; if (document.activeElement) document.activeElement.blur(); near.x = 1e9; skA.fill(0); skG.attributes.a.needsUpdate = true; slowT = slowN = 0; $('btnCar').textContent = 'Vystúpiť z auta'; return true;
  }
  async function free(at) {
    ++runId; hud.res(false); hud.menu(false); snd.init(); if (CAR.on && !at) { clearRace(); await swapCar(); CAR.frozen = false; return; } clearRace(); if (CAR.on) await swapCar();
    const p = at || X.where(), s = p.presne ? p : X.snap(p.x, p.z, p.h); if (!CAR.on && !await enter(s)) return; place(s.x, s.z, s.h, heightAt(s.x, s.z), true); CAR.frozen = true; frame(0); X.refresh(); await waitReady(s.x, s.z, 'Načítavam okolie…'); if (!CAR.on) return; place(s.x, s.z, s.h, heightAt(s.x, s.z), true); CAR.frozen = false; hud.msg('', '', 0.01);
  }
  CAR.exit = () => { if (!CAR.on) return; if (KON) KON.koniec(); ++runId; CAR.on = false; clearRace(); restoreSigns(); hud.menu(false); hud.res(false); CAR.btn = {}; document.body.classList.remove('auto'); for (const b of $('carUi').querySelectorAll('button')) b.classList.remove('on'); scene.remove(CAR.m.root, skM, kuM); SMK.forEach(p => { p.s.visible = false; scene.remove(p.s); }); GR.clear(); snd.off(); renderer.shadowMap.autoUpdate = true; sh.x = 1e9; if (saved) { camera.fov = saved.fov; camera.updateProjectionMatrix(); renderer.setPixelRatio(saved.ratio); X.setDetail(saved.detail); saved = null; X.resize(); } camera.rotation.order = 'XYZ'; $('btnCar').textContent = 'Jazdiť autom'; };
  function frame(dt) {
    pose(CAR.m, ST.x, ST.y, ST.z, ST.h, ST.pit, ST.rol, ST.st, ST.sp, ST.wh[0] ? ST.wh : null, ST.bp, ST.br, ST.brk); CAR.m.blob.visible = !ST.air; cam(Math.max(dt, 1e-3)); lights([CAR.m]);
  }
  const sh = { x: 1e9, z: 0, t: 0 };
  function shadows() {   // mapa tieňov (najdrahšia časť kreslenia) sa obnoví po 40 m alebo 6 s, nie v každej snímke; auto má vlastný tieň
    const M = renderer.shadowMap; if (!M.enabled) return; M.autoUpdate = false; const n = performance.now();
    if (Math.hypot(ST.x - sh.x, ST.z - sh.z) > 40 || n - sh.t > 6000) { sh.x = ST.x; sh.z = ST.z; sh.t = n; X.target.set(ST.x + ST.vx * 1.5, ST.y, ST.z + ST.vz * 1.5); M.needsUpdate = true; }
  }
  CAR.step = dtR => { shadows(); CAR.rychlo = Math.abs(ST.v) > 6 || RACE.st === 'cd' ? 2.5 : Math.max(0, (CAR.rychlo || 0) - Math.min(dtR, 0.1));
    if (PAUSE || CAR.frozen) { frame(dtR); hud.tick(); snd.tick(dtR); return; } if (gridsT++ % 3 === 0) syncGrids(false);
    const dt = Math.min(dtR, 0.25); if (dt > 0) { const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n; for (let i = 0; i < n; i++) { input(h); phys(h); } if (RACE.on) stepRace(dt); stepSigns(dt); skid(); smoke(dt); }
    if (!(ST.x === ST.x && ST.y === ST.y && ST.vx === ST.vx)) resetCar(); frame(dt); hud.tick(); snd.tick(dt); if (KON) KON.krok();
    if (RACE.on && RACE.st === 'cd') slowT = slowN = 0; slowT += dtR; slowN++; if (slowT > 3) { const ms = slowT / slowN * 1000; slowT = slowN = 0; const d0 = ms > 42 ? 0.45 : 0.6; if (ms > 23 && X.detail() > d0) X.setDetail(Math.max(d0, X.detail() * 0.85)); else if (ms > 36 && renderer.getPixelRatio() > 0.8) { renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.85)); X.resize(); } }   // pomalý počítač: menší dosah detailov
  };
  $('btnCar').addEventListener('click', () => { if (CAR.on) X.exitWalk(); else free().catch(fail); });
  $('btnRace').addEventListener('click', () => hud.menu(true));
  window.__hra = { walkY, ST, RACE, GR, surf, walls, opt, startRace, free, resetCar, place, syncGrids, loadTracks, near: () => near, fallen, phys, trkY, pt, hud, swapCar, pauza: v => { PAUSE = v; } };
  const KON = window.__kontrolaInit ? window.__kontrola = window.__kontrolaInit(X, window.__hra) : null;   // prejdené cesty a hlásenia (kontrola.js)
};
