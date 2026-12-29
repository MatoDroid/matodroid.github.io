(function () {
  const $ = id => document.getElementById(id);
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fbad0);
  scene.fog = new THREE.Fog(0x9fbad0, 1500, 9000);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 30000);
  const hemi = new THREE.HemisphereLight(0xdfeaff, 0x6b6b55, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dd, 0.95);
  sun.position.set(-3000, 5000, 2000);
  scene.add(sun);
  // nočný režim: podľa výšky slnka nad SNV (ako v Android Auto), alebo vynútený v paneli
  const SKY_D = new THREE.Color(0x9fbad0), SKY_N = new THREE.Color(0x0a1426);
  let NIGHT = 0, nightPref = localStorage.getItem('nocny') || 'auto', nightTgt = 0, nightChk = 0;
  function sunElev(ms) {       // výška stredu slnka (°), zjednodušený NOAA algoritmus; zhodné s Sun.kt
    const r = Math.PI / 180, d = ms / 86400000 + 2440587.5 - 2451545.0;
    const g = ((357.529 + 0.98560028 * d) % 360) * r, q = (280.459 + 0.98564736 * d) % 360;
    const l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * r, e = (23.439 - 0.00000036 * d) * r;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
    const ha = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + 20.566) * r - ra, la = 48.944 * r;
    return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) / r;
  }
  const EMI = new Set();          // materiály, ktoré v noci svietia (okná, lampy)
  let GLOWM = null, GLOWF = null, GLOW_BUILD = false, emiE = -1;
  function buildGlow() {          // teplé svetlo pod každou pouličnou lampou (jeden Points objekt)
    GLOW_BUILD = true;
    fetch('lampy_body.json?v=' + GLB_VER).then(r => r.json()).then(a => {
      const L = a.filter(b => !b.off), pos = new Float32Array(L.length * 3);
      L.forEach((b, i) => {   // svetlo dopadá na zem pod svietidlom na konci výložníka (nie pod stĺpom)
        const e = (b.e || 0) * Math.PI / 180, r = b.l >= 0.3 ? b.l * Math.cos(e) : 0;
        const fx = b.x + Math.cos(b.a) * r, fy = b.y + Math.sin(b.a) * r;
        const h = heightAt(fx, -fy); pos[i * 3] = fx; pos[i * 3 + 1] = (h === h ? h : 0) + 0.4; pos[i * 3 + 2] = -fy;
      });
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,205,130,1)'); gr.addColorStop(0.4, 'rgba(255,170,80,0.4)'); gr.addColorStop(1, 'rgba(255,150,60,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
      const R = 9, dg = new THREE.PlaneGeometry(2 * R, 2 * R); dg.rotateX(-Math.PI / 2);   // svetlo na zemi: ploché kruhy (nezmenia tvar pri otáčaní pohľadu)
      GLOWM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const disc = new THREE.InstancedMesh(dg, GLOWM, L.length), m4 = new THREE.Matrix4();
      for (let i = 0; i < L.length; i++) { m4.makeTranslation(pos[i * 3], pos[i * 3 + 1] - 0.1, pos[i * 3 + 2]); disc.setMatrixAt(i, m4); }
      disc.instanceMatrix.needsUpdate = true; disc.frustumCulled = false; scene.add(disc); window.__glowDisc = disc;
      const fp = new Float32Array(L.length * 3);   // samotné svietidlo na konci výložníka
      L.forEach((b, i) => {
        const e = (b.e || 0) * Math.PI / 180, arm = b.l >= 0.3 ? b.l : 0, r = arm * Math.cos(e);
        const fx = b.x + Math.cos(b.a) * r, fy = b.y + Math.sin(b.a) * r;
        const hg = heightAt(b.x, -b.y), H = Math.min(Math.max(b.h || 6, 3), 16);
        fp[i * 3] = fx; fp[i * 3 + 1] = (hg === hg ? hg : 0) + H + (arm ? arm * Math.sin(e) : 0.1) - 0.1; fp[i * 3 + 2] = -fy;
      });
      const gf = new THREE.BufferGeometry(); gf.setAttribute('position', new THREE.BufferAttribute(fp, 3));
      GLOWF = new THREE.PointsMaterial({ size: 9, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const pf = new THREE.Points(gf, GLOWF); pf.frustumCulled = false; scene.add(pf);
    }).catch(() => { });
  }
  let POLES_BUILD = false;   // stĺpy elektrického vedenia bez svietidla (stlpy.json, stav X v pasporte)
  function buildPoles() {
    POLES_BUILD = true;
    fetch('stlpy.json?v=' + GLB_VER).then(r => r.json()).then(a => {
      const geo = new THREE.CylinderGeometry(0.12, 0.12, 8, 6); geo.translate(0, 4, 0);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x3a3a3a }), a.length), m4 = new THREE.Matrix4();
      a.forEach((p, i) => { const h = heightAt(p.x, -p.y); m4.makeTranslation(p.x, h === h ? h : 0, -p.y); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.visible = false; scene.add(im);   // stĺpy skryté v mape (v editore ?lampy ostávajú)
    }).catch(() => { });
  }
  // elektrické vedenia z OSM (praca/44_osm_vedenia_ploty.py -> vedenia_osm.json): stĺpy OSM + drôty s previsom medzi nimi
  let showVed = true, VED_BUILD = false; const VED_VER = '20261220b';
  function buildVed() {
    VED_BUILD = true;
    fetch('vedenia_osm.json?v=' + VED_VER).then(r => r.json()).then(lines => {
      const wire = [], poles = [];
      for (const L of lines) {
        const g = L.v.map(([x, y]) => { const h = heightAt(x, -y); return [x, -y, h === h ? h : 0]; });
        const P = new Set(L.p);
        g.forEach((q, i) => { if (P.has(i)) poles.push(q); });
        for (let i = 0; i + 1 < g.length; i++) {
          const a = g[i], b = g[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const n = Math.max(2, Math.ceil(len / 8)), sag = Math.min(2.5, 0.025 * len), top = 8.2;   // drôt ~8 m nad terénom, previs do 2,5 m
          let prev = null;
          for (let s = 0; s <= n; s++) {
            const t = s / n, X = a[0] + (b[0] - a[0]) * t, Z = a[1] + (b[1] - a[1]) * t;
            const h = heightAt(X, Z), Y = (h === h ? h : a[2]) + top - sag * 4 * t * (1 - t);
            const cur = [X, Y, Z]; if (prev) wire.push(...prev, ...cur); prev = cur;
          }
        }
      }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
      const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1c1c1c })); wl.frustumCulled = false; wl.visible = showVed; scene.add(wl);
      const pg = new THREE.CylinderGeometry(0.14, 0.2, 9, 6); pg.translate(0, 4.5, 0);
      const pm = new THREE.InstancedMesh(pg, new THREE.MeshLambertMaterial({ color: 0x4a4a4a }), poles.length), m4 = new THREE.Matrix4();
      poles.forEach((q, i) => { m4.makeTranslation(q[0], q[2], q[1]); pm.setMatrixAt(i, m4); });
      pm.instanceMatrix.needsUpdate = true; pm.frustumCulled = false; pm.visible = showVed; scene.add(pm);
      VED = [wl, pm];
    }).catch(() => { });
  }
  // ploty z OSM (ploty_osm.json): plot 1,2 m, múr 2,2 m, živý plot 1,6 m; panel sa drží terénu (vzorky každé 3 m)
  let showPlot = true, PLOT = null, PLOT_BUILD = false;
  function buildPlot() {
    PLOT_BUILD = true;
    fetch('ploty_osm.json?v=' + VED_VER).then(r => r.json()).then(fences => {
      const H = { fence: 1.2, wall: 2.2, hedge: 1.6 }, C = { fence: 0x5e6266, wall: 0xb8b0a0, hedge: 0x3d6b2a };
      const groups = {};
      for (const f of fences) {
        const k = f.id, arr = groups[k] || (groups[k] = []), h = H[k] || 1.2;
        for (let i = 0; i + 1 < f.v.length; i++) {
          const a = f.v[i], b = f.v[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 3));
          let prev = null;
          for (let s = 0; s <= n; s++) {
            const t = s / n, X = a[0] + (b[0] - a[0]) * t, Z = -(a[1] + (b[1] - a[1]) * t);
            const g = heightAt(X, Z), y0 = g === g ? g : 0; const cur = [X, y0, Z];
            if (prev) arr.push(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], cur[0], cur[1] + h, cur[2], prev[0], prev[1], prev[2], cur[0], cur[1] + h, cur[2], prev[0], prev[1] + h, prev[2]);
            prev = [cur[0], cur[1], cur[2]];
          }
        }
      }
      PLOT = [];
      for (const k in groups) {
        const pos = groups[k]; if (!pos.length) continue;
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: C[k] || 0x666666, side: THREE.DoubleSide }));
        m.frustumCulled = false; m.visible = showPlot; scene.add(m); PLOT.push(m);
      }
    }).catch(() => { });
  }
  let VED = null;
  function updateNight(dt) {
    if (!PLOT_BUILD && typeof IDX !== 'undefined' && IDX) buildPlot();
    if (!POLES_BUILD && typeof IDX !== 'undefined' && IDX) buildPoles();
    if (!VED_BUILD && typeof IDX !== 'undefined' && IDX) buildVed();
    const now = Date.now();
    if (now - nightChk > 20000 || !nightChk) { nightChk = now; nightTgt = nightPref === 'on' ? 1 : nightPref === 'off' ? 0 : Math.min(1, Math.max(0, (2 - sunElev(now)) / 8)); }
    if (window.__nightOverride != null) nightTgt = window.__nightOverride;   // režim ?realita: čas a počasie určuje realita.js
    NIGHT = Math.abs(nightTgt - NIGHT) < 0.01 ? nightTgt : NIGHT + (nightTgt - NIGHT) * Math.min(1, dt * 1.5);
    const c = SKY_D.clone().lerp(SKY_N, NIGHT);
    scene.background.copy(c); scene.fog.color.copy(c);
    hemi.intensity = 0.9 - 0.65 * NIGHT; sun.intensity = 0.95 - 0.9 * NIGHT;
    if (Math.abs(NIGHT - emiE) > 0.002) { emiE = NIGHT; EMI.forEach(m => m.emissive.setRGB(1, 0.78, 0.5).multiplyScalar(0.85 * NIGHT)); }
    if (NIGHT > 0.02 && !GLOW_BUILD && typeof IDX !== 'undefined' && IDX) buildGlow();
    if (GLOWM) { GLOWM.opacity = 0.9 * NIGHT; GLOWM.visible = NIGHT > 0.02; }
    if (GLOWF) { GLOWF.opacity = Math.min(1, 1.2 * NIGHT); GLOWF.visible = NIGHT > 0.02; }
  }
  const controls = new THREE.OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.495; controls.maxDistance = 16000; controls.minDistance = 3;
  function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();

  let IDX, HX, HY, ZR, T = 1000;
  const tiles = new Map();           // name -> stav dlaždice
  const LODD = [450, 1800, 5000, 1e9];
  let detail = 1, walk = false, yaw = 0, pitch = 0, keys = {}, drag = null;
  const EYE = 1.7;
  let TOUCH = matchMedia('(pointer: coarse)').matches;       // hlavné ukazovadlo je prst (mobil, tablet); PC s myšou = nie
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !TOUCH) { TOUCH = true; if (walk) $('joy').style.display = 'block'; } }, true);
  const GLB_VER = '20261226e';
  let showBld = true, showRoad = true, showTree = true, showLamp = true, showStop = true; const STOP = new Set(); fetch('zastavky.json?v=' + Date.now()).then(r => r.json()).then(a => a.forEach(n => STOP.add(n))).catch(() => {}); const LAMP = new Set(); fetch('lampy.json?v=' + Date.now()).then(r => r.json()).then(a => a.forEach(n => LAMP.add(n))).catch(() => {});
  const RY = window.RYCHLOST, novaSnimka = RY.zorad(renderer, camera);
  const texCache = new Map();
  const TL = new THREE.TextureLoader();
  const maxA = 8;
  function tex(url, srgb) {
    return new Promise((res, rej) => RY.textura(url, t => { t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding; t.anisotropy = maxA; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; res(t); }, () => rej(new Error(url))));
  }

  // ------------------------------------------------------------- terén
  async function loadHeights(t, k) {
    if (t.heights[k]) return t.heights[k];
    t.heights[k] = await RY.vysky(`tiles/${t.name}/h${k}.png?v=${GLB_VER}`, ZR, t.lods[k].stride);   // {H, N, w, h}, počíta sa mimo hlavného vlákna
    return t.heights[k];
  }
  function disposeMesh(m) { if (!m) return; scene.remove(m); RY.zrus(m); if (m.material.map) m.material.map.dispose(); m.material.dispose(); }

  async function setLOD(t, k) {
    if (t.busy || t.lod === k) return;
    t.busy = true;
    try {
      const hd = await loadHeights(t, k);
      // ostrá textúra ostáva aj po zmene detailu (UV sú rovnaké); jpg sa načíta len kým ostrá nie je
      const sharp = () => { const q = t.mesh && t.mesh.material.map; return q && q.isCanvasTexture ? q : null; };
      const jpg = sharp() ? null : await tex(`tiles/${t.name}/${k === 0 ? 'tex.jpg' : 'tex_lo.jpg'}`, true);
      const x0 = t.c0 - HX, z0 = t.r0 - HY, mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0.8, 0.8, 0.8) });
      terrainDetail(mat, PJ.near(x0 + 500, z0 + 500, 750), zemPri(x0, z0), k <= 1 ? zemDl(t, x0, z0) : null); SV.pridaj(mat, SV.dlazdica(t, x0, z0, GLB_VER), 0.75);
      const m = await RY.teren(hd, k, t.lods[k].stride, x0, z0, mat, camera.position);
      const texture = sharp() || jpg || await tex(`tiles/${t.name}/tex_lo.jpg`, true); if (jpg && jpg !== texture) jpg.dispose();
      mat.map = texture;
      if (sharp() === texture && t.mesh) t.mesh.material.map = null;   // nech ju disposeMesh nezruší
      scene.add(m);
      disposeMesh(t.mesh); t.mesh = m; t.lod = k;
      if (t.roofU) t.roofU.ortho.value = texture;   // strechy z ortofota sledujú aktuálnu textúru terénu
      sharpTile(t, k);
      // uvoľni pamäť výšok vyšších detailov, ktoré už nepotrebujeme
      for (let q = 0; q < t.heights.length; q++) if (q !== k && q !== 3 && t.heights[q] && Math.abs(q - k) > 1) t.heights[q] = null;
    } catch (e) { console.warn('terén', t.name, e.message); }
    t.busy = false;
  }

  // ------------------------------------------------------------- ostré ortofoto
  // Základ: štátna ortofotomozaika (WMS ZBGIS, © GKÚ, NLC) - celé územie. Navrch: mestské 10 cm ortofoto, kde existuje (inde sú dlaždice priehľadné).
  // 1) každá dlaždica terénu dostane ostrejšiu textúru podľa vzdialenosti, 2) okolo stredu pohľadu sa kreslí ešte detailná vrstva (~10 cm).
  const ZWMS = 'https://zbgisws.skgeodesy.sk/zbgis_ortofoto_wms/service.svc/get?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=1&STYLES=&CRS=EPSG:3857&FORMAT=image/jpeg';
  const RES20 = 40075016.685578488 / (256 * 1048576), MERC0 = 20037508.342789244;   // m na pixel pri zoome 20, počiatok Web Mercator
  const net = { run: 0, wait: [] };
  async function getImg(url, urgent) {       // najviac 12 sťahovaní naraz; detail okolo kamery predbieha
    if (net.run >= 12) await new Promise(r => urgent ? net.wait.unshift(r) : net.wait.push(r)); else net.run++;
    try {
      for (let pokus = 0; pokus < 2; pokus++) {      // pri výpadku siete ešte jeden pokus (404 sa neopakuje)
        try { const r = await fetch(url); if (!r.ok) return null; const b = await r.blob(); return b.size < 900 ? null : await createImageBitmap(b); }   // < 900 B = prázdna priehľadná dlaždica
        catch (e) { await new Promise(r => setTimeout(r, 1500)); }
      }
      return null;
    } finally { const n = net.wait.shift(); if (n) n(); else net.run--; }
  }
  // štvorec terénu [bx0, bx0+size] x [bz0, bz0+size] (svetové x, z) -> plátno W x W
  async function sharpCanvas(bx0, bz0, size, W, z, base, alive, urgent, mesto) {
    const [cv, x] = cvs(W, W); if (base && base.image && base.image.width) { if (base.preklop) { x.setTransform(1, 0, 0, -1, 0, W); x.drawImage(base.image, 0, 0, W, W); x.setTransform(1, 0, 0, 1, 0, 0); } else x.drawImage(base.image, 0, 0, W, W); }
    const ox = bx0 + size / 2, oy = -(bz0 + size / 2), m0 = merc(ox, oy), mx = merc(ox + 100, oy), my = merc(ox, oy + 100);
    const a = (mx[0] - m0[0]) / 100, b = (my[0] - m0[0]) / 100, c = (mx[1] - m0[1]) / 100, d = (my[1] - m0[1]) / 100, det = a * d - b * c;   // na 1 km je prevod prakticky afinný
    const i11 = d / det, i12 = -b / det, i21 = -c / det, i22 = a / det, k = W / size;
    const place = (img, px, py, pw, ph) => {          // obrázok, ktorý v pixeloch zoomu 20 zaberá [px, px+pw] x [py, py+ph]
      const sx = pw / img.width, sy = ph / img.height, dx = px - m0[0], dy = py - m0[1];
      const e = (ox + i11 * dx + i12 * dy - bx0) * k, f = (-(oy + i21 * dx + i22 * dy) - bz0) * k;
      x.setTransform(k * i11 * sx, -k * i21 * sx, k * i12 * sy, -k * i22 * sy, e, f);
      x.drawImage(img, -0.4, -0.4, img.width + 0.8, img.height + 0.8);     // presah proti škáram medzi dlaždicami
    };
    const cs = [[0, 0], [size, 0], [0, size], [size, size]].map(([u, v]) => merc(bx0 + u, -(bz0 + v)));
    const x0 = Math.min(...cs.map(q => q[0])), x1 = Math.max(...cs.map(q => q[0])), y0 = Math.min(...cs.map(q => q[1])), y1 = Math.max(...cs.map(q => q[1]));
    const ww = Math.min(2560, Math.round(W * (x1 - x0) / (size / (RES20 * 0.657)))) || W, wh = Math.min(2560, Math.round(ww * (y1 - y0) / (x1 - x0)));
    const wms = await getImg(`${ZWMS}&BBOX=${x0 * RES20 - MERC0},${MERC0 - y1 * RES20},${x1 * RES20 - MERC0},${MERC0 - y0 * RES20}&WIDTH=${ww}&HEIGHT=${wh}`, urgent);
    if (!alive()) return null;
    let got = 0; if (wms) { place(wms, x0, y0, x1 - x0, y1 - y0); got++; }
    const f = 256 * (1 << (20 - z)), city = [];
    if (mesto) for (let ty = Math.floor(y0 / f); ty <= Math.floor(y1 / f); ty++) for (let tx = Math.floor(x0 / f); tx <= Math.floor(x1 / f); tx++)
      city.push(getImg(OURL + z + '/' + ty + '/' + tx, urgent).then(img => img && [img, tx * f, ty * f]));
    for (const q of await Promise.all(city)) if (q) { place(q[0], q[1], q[2], f, f); got++; q[0].close(); }
    if (wms) wms.close();
    return got && alive() ? cv : null;
  }
  const sharpTex = (cv, enc) => { const t = new THREE.CanvasTexture(cv); t.encoding = enc; t.anisotropy = maxA; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  // textúry dlaždíc: poradie podľa vzdialenosti od kamery, dve naraz
  const SHQ = []; let shRun = 0, shCaka = 0;
  const vJazde = () => CAR.on && CAR.rychlo > 0;   // počas rýchlej jazdy sa ostré ortofoto neskladá ani nenahráva (každé nahratie = zaseknutie 100–200 ms)
  function sharpTile(t, k) { SHQ.push({ t, k, m: t.mesh }); pumpSharp(); }
  async function pumpSharp() {
    if (shRun >= 2 || !SHQ.length) return; if (vJazde()) { if (!shCaka) shCaka = setTimeout(() => { shCaka = 0; pumpSharp(); pumpSharp(); }, 1000); return; } shRun++;
    const dist = j => rectDist(j.t, camera.position.x, camera.position.z) + j.k * 100;
    SHQ.sort((p, q) => dist(p) - dist(q)); const { t, k, m } = SHQ.shift(), alive = () => t.mesh === m;
    try {
      if (alive()) {
        const W = (TOUCH ? [1536, 768, 512, 384] : [2560, 1024, 640, 512])[k];
        const cv = await sharpCanvas(t.c0 - HX - 0.5, t.r0 - HY - 0.5, 1001, W, [18, 17, 16, 15][k], m.material.map, alive, false, !ORTHO_ROOF.size || ORTHO_ROOF.has(t.name));
        while (cv && vJazde() && alive()) await new Promise(r => setTimeout(r, 500));
        if (cv && alive()) { const tx = sharpTex(cv, THREE.sRGBEncoding); m.material.map.dispose(); m.material.map = tx; if (t.roofU) t.roofU.ortho.value = tx; }
      }
    } catch (e) { console.warn('ortofoto', t.name, e.message); }
    shRun--; pumpSharp();
  }
  // detailná vrstva: spoločná pre všetky dlaždice terénu, mieša sa v shaderi (cesty a budovy ostávajú nad ňou)
  const DET = { u: { dTex: { value: null }, dBox: { value: new THREE.Vector3(0, 0, 0) } }, key: '', c: null, gen: 0 };
  const PJ = window.PODJAZD;   // cestný podjazd pod stanicou
  // jemná textúra trávy a dlažby zblízka (praca/83_zem_namestie.py): farbu dáva ortofoto, štruktúru detail.jpg (R tráva, G dlažba), triedu maska.png
  const ZEM = { u: { zMask: { value: null }, zDet: { value: null }, zBox: { value: new THREE.Vector4(0, 0, 0, 0) } }, B: [858, -1795, 738, 460] };
  const ZEM_ON = !/[?&]zem=0/.test(location.search);
  function zemPri(x, z) {
    const [a, b, w, h] = ZEM.B; if (!ZEM_ON || x > a + w || x + 1001 < a || z > b + h || z + 1001 < b) return false;
    if (!ZEM.u.zMask.value) {
      let n = 0; const ok = () => { if (++n === 2) ZEM.u.zBox.value.set(a, b, 1 / w, 1 / h); };
      const m = ZEM.u.zMask.value = TL.load('zem/maska.png', ok); m.format = THREE.LuminanceAlphaFormat; m.generateMipmaps = false; m.minFilter = THREE.LinearFilter;
      const d = ZEM.u.zDet.value = TL.load('zem/detail.jpg?v=2', ok); d.wrapS = d.wrapT = THREE.RepeatWrapping; d.anisotropy = maxA;
    }
    return true;
  }
  // ostatok mesta: trieda zeme po dlaždiciach (praca/109_zem_mesto.py; R tráva, G spevnená plocha, B pôda), len pre blízke dlaždice
  const NIC = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); NIC.needsUpdate = true;
  function zemDl(t, x0, z0) {
    if (!ZEM_ON || !(t.name in DETAILY.zem)) return null;
    if (!ZEM.u.zDet.value) { const d = ZEM.u.zDet.value = TL.load('zem/detail.jpg?v=2'); d.wrapS = d.wrapT = THREE.RepeatWrapping; d.anisotropy = maxA; }
    if (!t.zemU) { t.zemU = { cMask: { value: NIC }, cBox: { value: new THREE.Vector2(x0 - 0.5, z0 - 0.5) } }; TL.load(`tiles/${t.name}/zem.jpg?v=${DETAILY.zem[t.name]}`, m => { t.zemU.cMask.value = m; }); }
    return t.zemU;
  }
  const ZEM_TEX = !/[?&]zem=foto/.test(location.search);   // ?zem=foto = pôvodné ortofoto; zblízka textúra namiesto ortofota, z fotky ostane len farebný odtieň okolia (bez zapečených tieňov a áut)
  const ZEMC_GLSL = `
{
  vec2 cu = (vDXZ - cBox) / 1001.0; vec4 cm = texture2D(cMask, vec2(cu.x, 1.0 - cu.y));
  float cf = 1.0 - smoothstep(30.0, 85.0, vZD), nam = 1.0;
#ifdef ZEM_NAM
  vec2 nu = (vDXZ - zBox.xy) * zBox.zw; if (zBox.z > 0.0 && nu.x > 0.0 && nu.y > 0.0 && nu.x < 1.0 && nu.y < 1.0) nam = 1.0 - texture2D(zMask, vec2(nu.x, 1.0 - nu.y)).a; cf *= nam;   // námestie má vlastnú, jemnejšiu masku
#endif
  if (${ZEM_TEX ? 'vZD < 170.0 && nam > 0.0' : 'cf > 0.0'}) {
    vec3 c1 = texture2D(zDet, vDXZ / 2.6).rgb, c2 = texture2D(zDet, vec2(vDXZ.y * 0.8 + vDXZ.x * 0.6, vDXZ.x * 0.8 - vDXZ.y * 0.6) / 7.1).rgb;
    float ct = clamp(cm.r + (c1.r - 0.5) * 1.6 * (1.0 - abs(cm.r * 2.0 - 1.0)), 0.0, 1.0), ch = cm.g * (1.0 - ct), cp = max(1.0 - ct - ch, 0.0) * step(0.02, cm.r + cm.g + cm.b);
${ZEM_TEX ? `
    float tf = nam * (1.0 - smoothstep(70.0, 170.0, vZD)) * step(0.02, cm.r + cm.g + cm.b); vec3 lo = mapTexelToLinear(texture2D(map, vUv, 5.0)).rgb * diffuse; float ll = dot(lo, vec3(0.3, 0.6, 0.1));
    vec3 tg = mix(vec3(0.10, 0.145, 0.040), vec3(0.17, 0.185, 0.065), clamp((c2.r - 0.5) * 3.0 + 0.45, 0.0, 1.0)), th = mix(vec3(0.27, 0.265, 0.25), vec3(ll), 0.45), tp = mix(vec3(0.20, 0.165, 0.115), lo, 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(tg, lo, 0.18) * ct + th * ch + tp * cp, 0.92 * tf);` : ''}
    float ck = 1.0 + ct * clamp((c1.r - 0.5) * 4.2 + (c2.r - 0.5) * 2.2, -0.75, 1.2) + ch * ((c1.b - 0.5) * 0.9 + (c2.b - 0.5) * 0.5) + cp * ((c1.b - 0.5) * 1.5 + (c2.r - 0.5) * 2.2);
    float cl = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); vec3 cg = mix(vec3(0.085, 0.13, 0.034), vec3(0.15, 0.165, 0.055), clamp((c2.r - 0.5) * 3.0 + 0.4, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(cg, diffuseColor.rgb, clamp(cl * 3.0, 0.0, 0.6)), 0.6 * ct * cf) * mix(1.0, clamp(ck, 0.25, 2.2), cf);
  }
}`;
  const ZEM_GLSL = `
vec2 zuv = (vDXZ - zBox.xy) * zBox.zw;
vec3 zg1 = texture2D(zDet, vDXZ / 2.6).rgb;
vec3 zg2 = texture2D(zDet, vec2(vDXZ.y * 0.8 + vDXZ.x * 0.6, vDXZ.x * 0.8 - vDXZ.y * 0.6) / 7.1).rgb;
float zp = texture2D(zDet, vDXZ / 2.0).g;
vec4 zm = texture2D(zMask, vec2(zuv.x, 1.0 - zuv.y));
if (zBox.z > 0.0 && zuv.x > 0.0 && zuv.y > 0.0 && zuv.x < 1.0 && zuv.y < 1.0) {
  float zt = clamp(zm.r + (zg1.r - 0.5) * 1.6 * (1.0 - abs(zm.r * 2.0 - 1.0)), 0.0, 1.0);   // okraj trávnika nie je hladký
  float zk = mix(1.0 + (zp - 0.5) * 1.7, clamp(1.0 + (zg1.r - 0.5) * 4.6 + (zg2.r - 0.5) * 2.4, 0.2, 2.4), zt);
  float zf = zm.a * (1.0 - smoothstep(35.0, 90.0, vZD));
  vec3 zg = mix(vec3(0.085, 0.135, 0.032), vec3(0.15, 0.17, 0.05), clamp((zg2.r - 0.5) * 3.0 + 0.4, 0.0, 1.0));   // tráva: tiene zapečené v snímke zblízka zosvetliť
  diffuseColor.rgb = mix(diffuseColor.rgb, zg, 0.5 * zt * zf) * mix(1.0, zk, zf);
}`;
  function terrainDetail(m, cut, zem, dl) {
    m.onBeforeCompile = s => {   // cameraPosition Lambert v r128 nedostáva, vzdialenosť ide z vertex shadera
      s.uniforms.dTex = DET.u.dTex; s.uniforms.dBox = DET.u.dBox; if (zem || dl) Object.assign(s.uniforms, ZEM.u, dl || {});
      s.vertexShader = 'varying vec2 vDXZ;\nvarying float vDY;\n' + (zem || dl ? 'varying float vZD;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 vDW = modelMatrix * vec4(transformed, 1.0); vDXZ = vDW.xz; vDY = vDW.y;' + (zem || dl ? '\nvZD = length((viewMatrix * vDW).xyz);' : ''));
      s.fragmentShader = 'varying vec2 vDXZ;\nvarying float vDY;\nuniform sampler2D dTex;\nuniform vec3 dBox;\n' + (zem ? '#define ZEM_NAM\n' : '') + (zem || dl ? 'varying float vZD;\nuniform sampler2D zMask;\nuniform sampler2D zDet;\nuniform vec4 zBox;\n' : '') + (dl ? 'uniform sampler2D cMask;\nuniform vec2 cBox;\n' : '') + s.fragmentShader.replace('#include <map_fragment>', `${cut ? PJ.glsl : ''}#include <map_fragment>
vec2 duv = (vDXZ - dBox.xy) * dBox.z;
if (dBox.z > 0.0 && duv.x > 0.0 && duv.y > 0.0 && duv.x < 1.0 && duv.y < 1.0) {
  vec4 dc = texture2D(dTex, vec2(duv.x, 1.0 - duv.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, sRGBToLinear(dc).rgb * diffuse, dc.a);
}${dl ? ZEMC_GLSL : ''}${zem ? ZEM_GLSL : ''}`);
    };
    m.customProgramCacheKey = () => (cut ? 'terrainDetailPJ' : 'terrainDetail') + (zem ? 'Z' : '') + (dl ? ZEM_TEX ? 'CT' : 'C' : '');
  }
  function detailUpdate() {
    if (vJazde()) { DET.gen++; DET.key = ''; return; }   // za jazdy ostáva posledná; po zastavení sa načíta nová
    const cx = walk ? camera.position.x : controls.target.x, cz = walk ? camera.position.z : controls.target.z, d = walk ? 0 : camera.position.distanceTo(controls.target);
    const L = d < 170 ? [20, 110] : d < 420 ? [19, 220] : null;
    if (!L) { DET.u.dBox.value.z = 0; DET.key = ''; DET.c = null; DET.gen++; return; }
    const [z, R] = L;
    if (DET.key === z + '' && Math.hypot(cx - DET.c[0], cz - DET.c[1]) < R * 0.3) return;
    DET.key = z + ''; DET.c = [cx, cz]; const gen = ++DET.gen, bx = cx - R, bz = cz - R;
    const mesto = !ORTHO_ROOF.size || [...tiles.values()].some(t => ORTHO_ROOF.has(t.name) && rectDist(t, cx, cz) < R);
    sharpCanvas(bx, bz, 2 * R, TOUCH ? 1536 : 2048, z, null, () => gen === DET.gen, true, mesto).then(cv => {
      if (!cv) return; const old = DET.u.dTex.value; DET.u.dTex.value = sharpTex(cv, THREE.LinearEncoding); DET.u.dBox.value.set(bx, bz, 1 / (2 * R)); if (old) old.dispose();
    });
  }

  // ------------------------------------------------------------- objekty (GLB)
  const dl = new THREE.DRACOLoader(); dl.setDecoderPath('lib/draco/'); dl.setDecoderConfig({ type: 'wasm' });
  const gl = new THREE.GLTFLoader(); gl.setDRACOLoader(dl);
  let glRad = Promise.resolve();   // obrázky z GLB (modely ich majú aj 240) sa rozbaľujú po častiach, nie všetky v jednej snímke
  gl.register(p => ({ name: 'postupne', loadTexture: i => { const o = glRad.then(() => RY.dych(5)).then(() => ({ q: p.loadTextureImage(i, p.json.images[p.json.textures[i].source], p.textureLoader) })); glRad = o.catch(() => { }); return o.then(r => r.q); } }));
  const DEFS = { Budova_Strecha: ['RoofNeutral', true, [1, 1, 1]], Budova_Stena: ['PaintedPlaster017', true, [1, 1, 1]], Budova_Panel: ['Panel', true, [1, 1, 1]], Budova_Hala: ['Hala', true, [1, 1, 1]], Budova_Skridla: ['Skridla', true, [1, 1, 1]], Budova_Drevo: ['Drevo', true, [1, 1, 1]], Cesta_Asfalt: ['Asphalt031', true, [.5, .5, .52]], Cesta_Makadam: ['Ground081', true, [1, 1, 1]], Chodnik: ['Zamkova', true, [1, 1, 1]], Beton: ['Concrete034', true, [1, 1, 1]], Trat: ['Trat', false, [.9, .9, .9]] };
  const ROUGH = new Set(['Asphalt031', 'Concrete034', 'Ground081', 'PaintedPlaster017', 'PavingStones138', 'RoofingTiles014A']);   // 2K ambientCG aj s mapou drsnosti
  const SPR = { OknoPas: 'okno_pas.png', OknoKostol: 'okno_kostol.png', Vyklad: 'vyklad.png', Brana: 'brana.png', DvereDrevo: 'dvere_drevo.png', OknoDom: 'okno_dom.png', OknoOkenice: 'okno_okenice.png', Lodzia: 'lodzia.png', Okno: 'okno.png', Dvere: 'dvere.png' };   // OknoDom/Okenice musia byť pred Okno (porovnáva sa začiatok názvu)
  const mtex = new Map();
  function mt(f, srgb) { if (!mtex.has(f)) { const t = RY.textura('tex/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxA; if (srgb) t.encoding = THREE.sRGBEncoding; mtex.set(f, t); } return mtex.get(f); }
  // strechy farbené z ortofota terénu: len dlaždice s mestským ortofotom (omask.json), v rámci dlaždice podľa masky pokrytia
  let ORTHO_ROOF = new Set();
  const NOMASK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  const ALLMASK = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); ALLMASK.needsUpdate = true;
  const ROOF_ALL = !/[?&]strechy=farba/.test(location.search);   // strechy LoD2.2 (roofer): ortofoto na strechách celého mesta (ZBGIS, kde nie je mestské 10 cm)
  let DETAILY = { ao: {}, dom: {}, auta: {}, zem: {} };      // hotové dlaždice s tieňovaním, detailmi domov a autami (praca/105_cele_mesto.py -> detaily.json: dlaždica -> verzia)
  const CISTE_SKRIDLY = { has: n => n in DETAILY.dom };
  function orthoRoof(m, t) {
    if (!t.roofU) {
      t.roofU = { ortho: { value: t.mesh ? t.mesh.material.map : NOMASK }, omask: { value: ROOF_ALL ? ALLMASK : NOMASK }, oBox: { value: new THREE.Vector2(t.c0 - HX - 0.5, t.r0 - HY - 0.5) } };
      if (!ROOF_ALL) TL.load(`tiles/${t.name}/omask.png?v=${GLB_VER}`, tx => { t.roofU.omask.value = tx; });
    }
    const u = t.roofU, cista = m.name === 'Budova_Skridla' && CISTE_SKRIDLY.has(t.name);   // čistá škridla namiesto rozmazanej fotky (praca/99_detaily.py)
    if (m.normalMap) m.normalScale.set(cista ? 1 : .35, cista ? 1 : .35);
    m.onBeforeCompile = s => {
      s.uniforms.uSv = SV.uSv; s.uniforms.ortho = u.ortho; s.uniforms.omask = u.omask; s.uniforms.oBox = u.oBox; s.uniforms.dTex = DET.u.dTex; s.uniforms.dBox = DET.u.dBox;
      s.vertexShader = 'varying vec2 vOXZ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      s.fragmentShader = (cista ? '#define CISTA 0.0\n' : '#define CISTA 1.0\n') + 'uniform float uSv;\nvarying vec2 vOXZ;\nuniform sampler2D ortho;\nuniform sampler2D omask;\nuniform vec2 oBox;\nuniform sampler2D dTex;\nuniform vec3 dBox;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 ouv = clamp((vOXZ - oBox) / 1001.0, 0.001, 0.999);
vec2 ouvf = vec2(ouv.x, 1.0 - ouv.y);
float om = texture2D(omask, ouvf).r * CISTA;
vec3 oc = sRGBToLinear(texture2D(ortho, ouvf)).rgb;
vec2 duv = (vOXZ - dBox.xy) * dBox.z;   // zblízka aj na strechách detailná vrstva
if (dBox.z > 0.0 && duv.x > 0.0 && duv.y > 0.0 && duv.x < 1.0 && duv.y < 1.0) { vec4 dc = texture2D(dTex, vec2(duv.x, 1.0 - duv.y)); oc = mix(oc, sRGBToLinear(dc).rgb, dc.a); }
float ol = dot(oc, vec3(0.2126, 0.7152, 0.0722)); oc = mix(vec3(ol), oc, 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, oc * mix(0.75, 0.56, uSv), om);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += oc * mix(0.35, 0.10, uSv) * om;');
    };
    m.customProgramCacheKey = () => 'orthoRoof' + cista;
    m.needsUpdate = true;
  }
  function styleMaterials(root, t) {
    root.traverse(o => {
      if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach(m => {
        if (/Kolajnice/i.test(m.name)) m.side = THREE.DoubleSide;
        if (/^Znacenie/i.test(m.name)) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -3; m.side = THREE.DoubleSide; }
        m.metalness = 0; m.roughness = Math.max(m.roughness ?? 1, .7); if (/Voda/i.test(m.name)) VODA.pridaj(m);
        const sk = Object.keys(SPR).find(k => m.name.startsWith(k));
        if (sk && !/^(Dvere|Brana)/.test(sk)) EMI.add(m);   // okná (ploché okenné sprity) v noci svietia
        if (sk && !m.userData.s) { m.userData.s = 1; m.map = mt(SPR[sk], true); m.alphaTest = .5; m.color.setRGB(1, 1, 1); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.needsUpdate = true; }
        const k = Object.keys(DEFS).find(k => m.name.startsWith(k));
        if (k && !m.userData.s) { m.userData.s = 1; const [id, nrm, c] = DEFS[k]; m.map = mt(id + '_Color.jpg', true); if (nrm) { m.normalMap = mt(id + '_NormalGL.jpg', false); m.normalScale.set(.8, .8); } if (ROUGH.has(id) && m.isMeshStandardMaterial) { m.roughnessMap = mt(id + '_Roughness.jpg', false); m.roughness = 1; } m.color.setRGB(c[0], c[1], c[2]); m.needsUpdate = true; }
        if ((k === 'Budova_Strecha' || k === 'Budova_Skridla') && t && (ROOF_ALL || ORTHO_ROOF.has(t.name)) && !m.userData.o) { m.userData.o = 1; orthoRoof(m, t); }
      });
    });
  }
  // v objekty.glb sú budovy (Budovy_*, Okna_Dvere_*) a zvyšok = cesty, mosty, voda, koľaje, značenie
  const showParts = s => { if (window.__pj) window.__pj.visible = showRoad && !ORT_HIDE_ROADS; s.children.forEach(c => { c.visible = /^(Budovy|Okna_Dvere)/.test(c.name) ? showBld : showRoad && !ORT_HIDE_ROADS; }); };
  let ORT_HIDE_ROADS = false;   // v editore v režime ÚGKK sú cesty skryté, nech je vidno štátne ortofoto
  function fixColors(root) {   // Blender exportuje farby do COLOR_1 (COLOR_0 je biele) -> pouzi COLOR_1
    root.traverse(o => { if (o.isMesh && o.geometry.attributes.color_1) { o.geometry.setAttribute('color', o.geometry.attributes.color_1); o.geometry.deleteAttribute('color_1'); } });
  }
  async function loadGLB(url) {
    const dl = /tiles\/(\w+)\/objekty/.exec(url), r = await fetch(url + '?v=' + GLB_VER + (dl && DETAILY.dom[dl[1]] || '')); if (!r.ok) return null; const buf = await r.arrayBuffer();
    return new Promise((res, rej) => gl.parse(buf, '', g => { fixColors(g.scene); res(g.scene); }, rej));
  }

  // ------------------------------------------------------------- editor zarovnania importovanych modelov
  const MINFO = {}, MOBJ = {}, ADJ = {};   // info z modely_info.json, uzly modelov, korekcie {ang (° proti smeru hod. ručičiek), dx (m východ), dy (m sever), dz (m hore)}
  let ADJ_SAVED = {};
  try { ADJ_SAVED = JSON.parse(localStorage.getItem('modelAdj') || 'null') || {}; } catch (e) { }
  function applyAdj(n) {
    const o = MOBJ[n], a = ADJ[n] || { ang: 0, dx: 0, dy: 0, dz: 0, s: 1 }, i = MINFO[n]; if (!o || !i) return;
    const k = a.s || 1;
    o.pos.position.set(i.c0[0] + a.dx, a.dz + (1 - k) * (i.zbase || 0), -i.c0[1] - a.dy); o.pos.rotation.y = a.ang * Math.PI / 180; o.pos.scale.setScalar(k);   // mierka okolo stredu pôdorysu a úrovne zeme
  }
  function wrapModels(root) {
    for (const ch of [...root.children]) {
      if (!/^M_/.test(ch.name || '')) continue; const n = ch.name.replace(/^M_/, ''); const i = MINFO[n]; if (!i) continue;
      const g = new THREE.Group(); g.name = 'W_' + n; root.add(g); g.add(ch); ch.position.set(-i.c0[0], 0, i.c0[1]);
      MOBJ[n] = { pos: g, node: ch }; applyAdj(n);
    }
  }
  const zeroAdj = () => ({ ang: 0, dx: 0, dy: 0, dz: 0, s: 1 });
  let BASEADJ = {};   // trvalé korekcie z modely_korekcie.json = východiskový stav modelov
  const adjSet = (n, k, v) => { (ADJ[n] = ADJ[n] || zeroAdj())[k] = v; applyAdj(n); try { localStorage.setItem('modelAdj', JSON.stringify(ADJ)); } catch (e) { } };
  let outLine = null;
  function showOutline(n) {
    if (outLine) { scene.remove(outLine); outLine.geometry.dispose(); outLine = null; }
    const i = MINFO[n]; if (!i || !i.outline.length || !$('edit').style.display.includes('block') || !$('edOut').checked) return;
    const g = new THREE.BufferGeometry().setFromPoints(i.outline.map(p => new THREE.Vector3(p[0], (i.zbase || 0) + 0.5, -p[1])));
    outLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff2020, depthTest: false })); outLine.renderOrder = 999; scene.add(outLine);
  }
  function edRefresh() {
    const n = $('edSel').value, a = ADJ[n] || zeroAdj(), i = MINFO[n]; if (!i) return;
    $('edVal').textContent = `natočenie ${((((i.ang || 0) + a.ang) % 360 + 360) % 360).toFixed(2)}° (korekcia ${a.ang >= 0 ? '+' : ''}${a.ang.toFixed(2)}°) · posun východ ${a.dx.toFixed(2)} m, sever ${a.dy.toFixed(2)} m, výška ${a.dz.toFixed(2)} m · mierka ${(a.s * 100).toFixed(1)} %`;
    $('edScale').value = (a.s * 100).toFixed(1);
    showOutline(n);
  }
  function edStep(k, sgn) {
    const n = $('edSel').value, st = parseFloat($('edStep').value), a = ADJ[n] || zeroAdj();
    if (k === 's') adjSet(n, 's', Math.max(0.2, a.s * (1 + sgn * st / 100)));
    else if (k === 'ang') adjSet(n, 'ang', a.ang + sgn * st);
    else if (k === 'z') adjSet(n, 'dz', a.dz + sgn * st);
    else {   // posun voci smeru pohladu kamery: f = dopredu, r = doprava
      const d = new THREE.Vector3().subVectors(controls.target, camera.position); d.y = 0; if (d.lengthSq() < 1e-6) d.set(0, 0, -1); d.normalize();
      const v = k === 'f' ? [d.x, -d.z] : [-d.z, -d.x];   // (východ, sever)
      adjSet(n, 'dx', a.dx + sgn * st * v[0]); adjSet(n, 'dy', ADJ[n].dy + sgn * st * v[1]);
    }
    edRefresh();
  }
  async function edInit() {
    try { const r = await fetch('modely_info.json?v=' + GLB_VER); Object.assign(MINFO, await r.json()); } catch (e) { return; }
    let base = {}; try { const r = await fetch('modely_korekcie.json?v=' + GLB_VER); if (r.ok) base = await r.json(); } catch (e) { }
    BASEADJ = base;
    for (const n in MINFO) { ADJ[n] = Object.assign(zeroAdj(), base[n] || {}, ADJ_SAVED[n] || {}); applyAdj(n); }
    const sel = $('edSel'); sel.innerHTML = Object.keys(MINFO).map(n => `<option>${n}</option>`).join('');
    sel.onchange = edRefresh; $('edOut').onchange = edRefresh;
    $('edGo').onclick = () => {
      const i = MINFO[sel.value]; if (window.__gps && window.__gps.look) window.__gps.look(i.c0[0], i.c0[1]); const y = (typeof heightAt === 'function' ? heightAt(i.c0[0], -i.c0[1]) : 0) || i.zbase || 0;
      controls.target.set(i.c0[0], y, -i.c0[1]); camera.position.set(i.c0[0] - 30, y + 70, -i.c0[1] + 70); controls.update(); edRefresh();
    };
    document.querySelectorAll('#edit [data-k]').forEach(b => {   // pri držaní tlačidla sa opakuje
      let tm = null; const fire = () => edStep(b.dataset.k, +b.dataset.s);
      const stop = () => { clearInterval(tm); tm = null; };
      b.addEventListener('pointerdown', e => { e.preventDefault(); fire(); tm = setInterval(fire, 120); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
    });
    $('edScale').onchange = () => { const v = parseFloat($('edScale').value); if (v >= 20 && v <= 500) { adjSet(sel.value, 's', v / 100); edRefresh(); } };
    $('edReset').onclick = () => { const n = sel.value; const b = Object.assign(zeroAdj(), BASEADJ[n] || {}); ADJ[n] = b; adjSet(n, 'ang', b.ang); edRefresh(); };
    $('edCopy').onclick = async () => {
      const o = {}; for (const n in ADJ) { const a = ADJ[n]; if (a.ang || a.dx || a.dy || a.dz || a.s !== 1) o[n] = { ang: +a.ang.toFixed(3), dx: +a.dx.toFixed(3), dy: +a.dy.toFixed(3), dz: +a.dz.toFixed(3), s: +a.s.toFixed(4) }; }
      const txt = JSON.stringify(o); $('edTxt').value = txt; $('edTxt').style.display = 'block'; $('edTxt').select();
      try { await navigator.clipboard.writeText(txt); $('edCopy').textContent = 'Skopírované ✓'; setTimeout(() => $('edCopy').textContent = 'Kopírovať hodnoty', 2000); } catch (e) { }
    };
    $('btnEdit').onclick = () => { const e = $('edit'); e.style.display = e.style.display === 'block' ? 'none' : 'block'; edRefresh(); };
    if (/budov/i.test(location.search)) $('btnEdit').style.display = 'block';   // tlačidlo len s ?budovy v adrese
    $('edit').classList.add('edpanel');
    window.__edGps = { nearest: p => {   // najbližší importovaný model k polohe
      let best = null, bd = Infinity; for (const n in MINFO) { const c = MINFO[n].c0, d = Math.hypot(c[0] - p.x, c[1] - p.y); if (d < bd) { bd = d; best = n; } }
      if (!best) return; sel.value = best; $('edit').style.display = 'block'; edRefresh(); window.__gps.say(`${best} · ${Math.round(bd)} m`); } };
    if (window.__app) window.__app.edGps = window.__edGps;
  }
  edInit();
  async function setObjects(t, want) {
    if (t.objBusy) return; t.objBusy = true;
    try {
      if (want && t.name === '03_06' && !t.pj) { t.pj = PJ.build(styleMaterials); t.pj.visible = showRoad && !ORT_HIDE_ROADS; scene.add(t.pj); window.__pj = t.pj; }
      if (want && t.obj === null) { const s = await loadGLB(`tiles/${t.name}/objekty.glb`); if (s) { styleMaterials(s, t); SV.strom(s, SV.dlazdica(t, t.c0 - HX, t.r0 - HY, GLB_VER)); await RY.dych(); await RY.rozdel(s); showParts(s); RY.postupne(s); t.bridge = []; s.traverse(c => { if (c.isMesh && /^Mosty/i.test(c.name || (c.parent && c.parent.name) || '')) t.bridge.push(c); }); t.obj = s; scene.add(s); } else t.obj = false; }
      else if (!want && t.obj) { disposeTree(t.obj); t.obj = null; }
    } catch (e) { console.warn('objekty', t.name, e.message); t.obj = false; }
    t.objBusy = false;
  }
  // importované 3D modely: každý samostatne (modely/<nazov>.glb), načítava sa podľa vzdialenosti kamery
  const MLOAD = {};   // nazov -> null | 'busy' | Object3D | false
  let mBusy = false;
  async function setModel(n, want) {
    const st = MLOAD[n];
    if (want && st === undefined) {
      if (mBusy) return; mBusy = true; MLOAD[n] = 'busy';   // po jednom, najbližší prvý (pozri updateModels), aby sa mapa nesekala
      try { const m = await loadGLB(`modely/${n}.glb`); if (m) { styleMaterials(m); await RY.dych(); for (const c of [...m.children]) { RY.spoj(c, null, EMI, renderer.capabilities.isWebGL2); await RY.dych(); } wrapModels(m); { const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()); for (const t of tiles.values()) if (rectDist(t, c.x, c.z) <= 0) { SV.strom(m, SV.dlazdica(t, t.c0 - HX, t.r0 - HY, GLB_VER)); break; } } m.visible = showBld; scene.add(m); MLOAD[n] = m; } else MLOAD[n] = false; }
      catch (e) { console.warn('model', n, e.message); MLOAD[n] = false; }
      mBusy = false;
    } else if (!want && st && st !== 'busy') { disposeTree(st); delete MOBJ[n]; delete MLOAD[n]; }
  }
  function updateModels(cx, cz) {
    const L = []; for (const n in MINFO) { const c = MINFO[n].c0; L.push([n, Math.hypot(c[0] - cx, -c[1] - cz)]); } L.sort((a, b) => a[1] - b[1]);
    for (const [n, d] of L) { setModel(n, d < 900 * detail || (MLOAD[n] && d < 1300 * detail)); }
  }
  async function setStops(t, want) {
    if (t.stBusy) return; t.stBusy = true;
    try {
      if (want && t.st === null) { const s = await loadGLB(`tiles/${t.name}/zastavky.glb`); if (s) { s.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (/Sklo/i.test(m.name)) { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; } }); } }); s.visible = showStop; t.st = s; scene.add(s); } else t.st = false; }
      else if (!want && t.st) { disposeTree(t.st); t.st = null; }
    } catch (e) { t.st = false; }
    t.stBusy = false;
  }
  async function setLamps(t, want) {
    if (t.lmBusy) return; t.lmBusy = true;
    try {
      if (want && t.lm === null) { const s = await loadGLB(`tiles/${t.name}/lampy.glb`); if (s) { await RY.rozdel(s); s.visible = showLamp; RY.postupne(s); t.lm = s; scene.add(s); s.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && m.emissive) EMI.add(m); }); }); } else t.lm = false; }
      else if (!want && t.lm) { disposeTree(t.lm); t.lm = null; }
    } catch (e) { t.lm = false; }
    t.lmBusy = false;
  }
  async function setTrees(t, want) {
    if (t.trBusy) return; t.trBusy = true;
    try {
      if (want && t.tr === null) { const s = await loadGLB(`tiles/${t.name}/stromy.glb`); if (s) { await RY.rozdel(s); s.visible = showTree; RY.postupne(s); t.tr = s; scene.add(s); } else t.tr = false; }
      else if (!want && t.tr) { disposeTree(t.tr); t.tr = null; }
    } catch (e) { t.tr = false; }
    t.trBusy = false;
  }
  function disposeTree(o) {   // aj vlastné textúry modelu (spoločné z mtex ostávajú); materiály nie, aby sa neprekladali znova shadery
    const spol = new Set(mtex.values()); scene.remove(o);
    o.traverse(c => { if (!c.isMesh) return; c.geometry.dispose(); (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { EMI.delete(m); ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach(k => { if (m[k] && !spol.has(m[k])) m[k].dispose(); }); }); });
  }

  // ------------------------------------------------------------- výška terénu (pre chôdzu)
  function tileAt(x, z) { const col = Math.floor(x + HX), row = Math.floor(z + HY); return tiles.get(String(Math.floor(row / T)).padStart(2, '0') + '_' + String(Math.floor(col / T)).padStart(2, '0')); }
  function heightAt(x, z) {
    const t = tileAt(x, z); if (!t) return NaN;
    for (let k = 0; k < 4; k++) {
      const hd = t.heights[k]; if (!hd) continue;
      const s = t.lods[k].stride, fx = (x - (t.c0 - HX)) / s, fz = (z - (t.r0 - HY)) / s;
      if (fx < 0 || fz < 0 || fx >= hd.w - 1 || fz >= hd.h - 1) continue;
      const j = fx | 0, i = fz | 0, a = fx - j, b = fz - i, q = i * hd.w + j, H = hd.H;
      const v = [H[q], H[q + 1], H[q + hd.w], H[q + hd.w + 1]]; if (v.some(e => e !== e)) return NaN;
      return v[0] * (1 - a) * (1 - b) + v[1] * a * (1 - b) + v[2] * (1 - a) * b + v[3] * a * b;
    }
    return NaN;
  }
  // výška dosky mosta pod bodom (lúč zhora); berie len dosku do `up` m nad nohami, aby sa pod mostom nechodilo po moste
  const _brRay = new THREE.Raycaster(), _down = new THREE.Vector3(0, -1, 0), _brO = new THREE.Vector3();
  function bridgeAt(x, z, feetY, up) {
    const t = tileAt(x, z); if (!t || !t.bridge || !t.bridge.length) return NaN;
    _brO.set(x, feetY + up, z); _brRay.set(_brO, _down); _brRay.far = up + 3;
    const hit = _brRay.intersectObjects(t.bridge, false);
    for (const h of hit) { if (h.face && h.face.normal.y > 0.5 || h.face && h.object.matrixWorld && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.5) return h.point.y; }
    return NaN;
  }
  function groundAt(x, z, feetY) {
    const g = heightAt(x, z); if (g !== g) return g; const pf = feetY === undefined ? NaN : PJ.at(x, z, feetY); if (pf === pf) return pf; const pt = PJ.top(x, z, feetY === undefined ? 99 : feetY); if (pt === pt && pt > g) return pt;
    const b = bridgeAt(x, z, feetY === undefined ? g : feetY, 0.7);
    return b === b && b > g - 0.05 ? b : g;
  }
  function pick(ev) {
    const r = canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera); const o = rc.ray.origin, d = rc.ray.direction; let t = 0, prev = 0;
    let bd = Infinity, bp = null; tiles.forEach(tt => { if (tt.bridge && tt.bridge.length && tt.obj && showRoad) { const hh = rc.intersectObjects(tt.bridge, false); if (hh.length && hh[0].distance < bd && hh[0].face && hh[0].face.normal.clone().transformDirection(hh[0].object.matrixWorld).y > 0.5) { bd = hh[0].distance; bp = hh[0].point; } } });
    for (let i = 0; i < 6000; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, h = heightAt(x, z);
      if (bp && t >= bd) return { x: bp.x, z: bp.z, y: bp.y };
      if (h === h && y < h) { let a = prev, b = t; for (let k = 0; k < 20; k++) { const m = (a + b) / 2, hh = heightAt(o.x + d.x * m, o.z + d.z * m); if (hh === hh && o.y + d.y * m < hh) b = m; else a = m; } return { x: o.x + d.x * b, z: o.z + d.z * b }; }
      prev = t; t += Math.max(1.5, t * 0.004); if (t > 20000) break;
    }
    return null;
  }

  // ------------------------------------------------------------- režimy
  function enterWalk(x, z, yw, yy) {
    const y = yy !== undefined ? yy : heightAt(x, z); if (y !== y) return false;
    walk = true; controls.enabled = false; camera.position.set(x, y + EYE, z); yaw = yw === undefined ? yaw : yw; pitch = -0.05; applyLook();
    $('badge').textContent = TOUCH ? 'PEŠO · ✕ späť do mapy' : 'PEŠO · Esc = späť'; $('badge').style.display = 'block'; $('rb').style.display = 'none'; if (TOUCH) $('joy').style.display = 'block'; $('btnWalk').textContent = 'Naspäť do mapy'; scene.fog.near = 400; scene.fog.far = 3000; return true;
  }
  function exitWalk() {
    if (!walk) return; walk = false; controls.enabled = true; const p = CAR.on ? new THREE.Vector3(CAR.x, CAR.y + EYE, CAR.z) : camera.position.clone(); CAR.exit();
    camera.position.set(p.x - 150, p.y + 120, p.z + 200); controls.target.set(p.x, p.y - EYE, p.z); controls.update(); $('badge').style.display = 'none'; $('joy').style.display = 'none'; $('rb').style.display = 'flex'; $('btnWalk').textContent = 'Prejsť pešo'; scene.fog.near = 1500; scene.fog.far = 9000;
  }
  function applyLook() { if (CAR.on) return; camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, 0); }
  function flyTo(x, z, dist) {
    if (walk) exitWalk();
    const y = heightAt(x, z); const gy = y === y ? y : 400;
    controls.target.set(x, gy, z); camera.position.set(x - dist * 0.6, gy + dist * 0.8, z + dist * 0.9); controls.update();
  }
  canvas.addEventListener('dblclick', ev => { if (walk) return; const p = pick(ev); if (p) enterWalk(p.x, p.z, undefined, p.y); });
  // ---------- dotykové ovládanie mapy (podľa relief.sk): bod pod prstom drží, 2 prsty = štipnutie + otočenie + posun naraz, 2 prsty hore/dole = náklon
  const MIN_D = 3, MAX_D = 16000, MAX_POL = Math.PI * 0.495, MIN_POL = 0.02;
  const _rc = new THREE.Raycaster(), _v2 = new THREE.Vector2();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  function camState() { const o = camera.position.clone().sub(controls.target), d = o.length(); return { d, pol: Math.acos(clamp(o.y / d, -1, 1)), az: Math.atan2(o.x, o.z) }; }
  function setCam(s) { const sp = Math.sin(s.pol), t = controls.target; camera.position.set(t.x + s.d * sp * Math.sin(s.az), t.y + s.d * Math.cos(s.pol), t.z + s.d * sp * Math.cos(s.az)); camera.lookAt(t); camera.updateMatrixWorld(); }
  function rayAt(x, y) { const r = canvas.getBoundingClientRect(); _v2.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); _rc.setFromCamera(_v2, camera); return _rc.ray; }
  function onPlane(x, y, py) { const ry = rayAt(x, y); if (Math.abs(ry.direction.y) < 1e-4) return null; const t = (py - ry.origin.y) / ry.direction.y; return t < 0 ? null : ry.origin.clone().addScaledVector(ry.direction, t); }
  function groundPoint(x, y) { const p = pick({ clientX: x, clientY: y }); if (p) { const h = p.y !== undefined ? p.y : heightAt(p.x, p.z); return new THREE.Vector3(p.x, h === h ? h : controls.target.y, p.z); } return onPlane(x, y, controls.target.y) || controls.target.clone(); }
  function anchorTo(A, x, y) { camera.updateMatrixWorld(); const P = onPlane(x, y, A.y); if (!P) return; const dx = A.x - P.x, dz = A.z - P.z; controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; camera.updateMatrixWorld(); }
  function keepAboveGround() { const h = heightAt(camera.position.x, camera.position.z); if (h === h && camera.position.y < h + 2) { const dy = h + 2 - camera.position.y; camera.position.y += dy; controls.target.y += dy; camera.updateMatrixWorld(); } }
  const fingers = new Map(); let G = null, lastTapT = null, press = null, inertia = null, anim = null, samples = [];
  const stopMotion = () => { inertia = null; anim = null; };
  function zoomAt(x, y, f) {   // plynulé priblíženie/oddialenie k bodu pod prstom (f < 1 = bližšie)
    const q = groundPoint(x, y), s = camState(), d1 = clamp(s.d * f, MIN_D, MAX_D), ff = d1 / s.d, t = controls.target;
    anim = { t0: performance.now(), dur: 260, s, d1, az1: s.az, pol1: s.pol, from: t.clone(), to: new THREE.Vector3(q.x + (t.x - q.x) * ff, q.y + (t.y - q.y) * ff, q.z + (t.z - q.z) * ff) };
  }
  function stepAnim(now) {
    if (!anim) return; const k = clamp((now - anim.t0) / anim.dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
    controls.target.lerpVectors(anim.from, anim.to, e); setCam({ d: anim.s.d + (anim.d1 - anim.s.d) * e, pol: anim.s.pol + (anim.pol1 - anim.s.pol) * e, az: anim.s.az + wrapA(anim.az1 - anim.s.az) * e }); keepAboveGround(); if (k >= 1) anim = null;
  }
  function rotateTo(az1, pol1) { const s = camState(), t = controls.target; anim = { t0: performance.now(), dur: 450, s, d1: s.d, az1, pol1: clamp(pol1, MIN_POL, MAX_POL), from: t.clone(), to: t.clone() }; }
  function stepInertia(dt) {
    if (!inertia) return; const k = Math.exp(-dt * 4), dx = inertia.vx * dt, dz = inertia.vz * dt;
    controls.target.x += dx; controls.target.z += dz; camera.position.x += dx; camera.position.z += dz; camera.updateMatrixWorld(); keepAboveGround();
    inertia.vx *= k; inertia.vz *= k; if (Math.hypot(inertia.vx, inertia.vz) < 2) inertia = null;
  }
  // ovládacie prvky vpravo: kompas (sever hore), 2D/3D, posuvník náklonu, priblíž/oddiaľ
  let prevPol = 0.9, hudT = 0;
  $('bComp').addEventListener('click', () => rotateTo(0, camState().pol));
  $('b2d').addEventListener('click', () => { const s = camState(); if (s.pol > 0.12) { prevPol = s.pol; rotateTo(0, MIN_POL); } else rotateTo(s.az, prevPol); });
  $('bZin').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 0.5));
  $('bZout').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 2));
  $('tilt').addEventListener('input', e => { stopMotion(); const s = camState(); setCam({ d: s.d, az: s.az, pol: clamp(+e.target.value / 100 * MAX_POL, MIN_POL, MAX_POL) }); keepAboveGround(); });
  function updateHud(now) {
    if (now - hudT < 100) return; hudT = now; const s = camState(), t = controls.target;
    const a = t.clone().project(camera), b = t.clone().add(new THREE.Vector3(0, 0, -50)).project(camera);
    $('needle').style.transform = `rotate(${Math.atan2((b.x - a.x) * innerWidth, (b.y - a.y) * innerHeight) * 180 / Math.PI}deg)`;
    if (document.activeElement !== $('tilt')) $('tilt').value = Math.round(s.pol / MAX_POL * 100); $('b2d').textContent = s.pol > 0.12 ? '2D' : '3D';
  }
  function startPan(f) { G = { mode: 'pan', id: f.id, A: null, started: false }; samples = []; }
  function startTwo() {
    const [a, b] = [...fingers.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    G = { mode: 'two', sub: null, ids: [a.id, b.id], d0: Math.hypot(b.x - a.x, b.y - a.y), uh0: Math.atan2(b.y - a.y, b.x - a.x), uhRef: null, my0: my, mx0: mx,
      a0: { x: a.x, y: a.y }, b0: { x: b.x, y: b.y }, A: null, s0: camState(), t0: performance.now(), tapOK: a.maxR <= 10 && b.maxR <= 10 };
    G.A = groundPoint(mx, my);
  }
  window.addEventListener('pointerdown', ev => {
    if (ev.target !== canvas) return;
    if (walk) { if (!drag) { drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY }; try { canvas.setPointerCapture(ev.pointerId); } catch (e) { } } return; }
    if (ev.pointerType !== 'touch') return;
    stopMotion(); fingers.set(ev.pointerId, { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t0: performance.now(), maxR: 0 });
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { }
    if (fingers.size === 1) {
      startPan(fingers.get(ev.pointerId));
      press = setTimeout(() => { const f = fingers.get(ev.pointerId); if (f && f.maxR < 8 && fingers.size === 1 && G && G.mode === 'pan' && !window.__grab) { const p = pick({ clientX: f.x, clientY: f.y }); if (p) { navigator.vibrate && navigator.vibrate(30); fingers.clear(); G = null; enterWalk(p.x, p.z, undefined, p.y); } } }, 650);
    } else if (fingers.size === 2) { clearTimeout(press); startTwo(); } else { clearTimeout(press); }
  }, true);
  window.addEventListener('pointermove', ev => {
    if (walk) { if (drag && drag.id === ev.pointerId) { const k = ev.pointerType === 'touch' ? 0.005 : 0.004; yaw -= (ev.clientX - drag.x) * k; pitch = clamp(pitch - (ev.clientY - drag.y) * k, -1.3, 1.3); drag.x = ev.clientX; drag.y = ev.clientY; applyLook(); } return; }
    const f = fingers.get(ev.pointerId); if (!f || !G) return;
    if (window.__grab) return;   // prst ťahá položku v editore, mapa stojí
    f.x = ev.clientX; f.y = ev.clientY; f.maxR = Math.max(f.maxR, Math.hypot(f.x - f.x0, f.y - f.y0));
    if (G.mode === 'pan') {
      if (f.id !== G.id || f.maxR <= 10 && !G.started) return;
      if (!G.started) { G.started = true; clearTimeout(press); G.A = groundPoint(f.x0, f.y0); }
      anchorTo(G.A, f.x, f.y); keepAboveGround();
      const now = performance.now(); samples.push({ t: now, x: controls.target.x, z: controls.target.z }); while (samples.length > 2 && now - samples[0].t > 120) samples.shift();
    } else if (G.mode === 'two') {
      const a = fingers.get(G.ids[0]), b = fingers.get(G.ids[1]); if (!a || !b) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!G.sub) {
        const dax = a.x - G.a0.x, day = a.y - G.a0.y, dbx = b.x - G.b0.x, dby = b.y - G.b0.y, ra = Math.hypot(dax, day), rb = Math.hypot(dbx, dby);
        if (ra <= 10 && rb <= 10) return; if (Math.min(ra, rb) < 6 && Math.max(ra, rb) < 20) return;
        const tilt = day * dby > 0 && Math.abs(day) > 6 && Math.abs(dby) > 6 && Math.abs(day) > Math.abs(dax) && Math.abs(dby) > Math.abs(dbx) && Math.abs(d - G.d0) < Math.max(20, 0.2 * G.d0) && Math.abs(Math.sin(G.uh0)) < 0.9;
        G.sub = tilt ? 'tilt' : 'pinch'; G.tapOK = false;
      }
      if (G.sub === 'tilt') { setCam({ d: G.s0.d, az: G.s0.az, pol: clamp(G.s0.pol - ((my - G.my0) / innerHeight) * 2.1, MIN_POL, MAX_POL) }); keepAboveGround(); }
      else {
        const uh = Math.atan2(b.y - a.y, b.x - a.x), da = wrapA(uh - G.uh0) * 180 / Math.PI;
        if (G.uhRef === null && Math.abs(da) >= 12) G.uhRef = uh;       // do 12° sa mapa neotáča (bez skoku)
        const az = G.uhRef === null ? G.s0.az : G.s0.az + wrapA(uh - G.uhRef) * TWIST;
        setCam({ d: clamp(G.s0.d * G.d0 / Math.max(1, d), MIN_D, MAX_D), pol: G.s0.pol, az }); anchorTo(G.A, mx, my); keepAboveGround();
      }
    }
  }, true);
  const TWIST = 1;   // smer otáčania: mapa sa točí spolu s prstami
  function endTouch(ev, cancel) {
    if (drag && drag.id === ev.pointerId) drag = null;
    const f = fingers.get(ev.pointerId); if (!f) return;
    clearTimeout(press); const now = performance.now(); fingers.delete(ev.pointerId);
    if (G && G.mode === 'two') {
      const wasTap = !cancel && G.tapOK && f.maxR <= 10 && now - G.t0 < 300;
      if (wasTap) { const a = G.a0, b = G.b0; zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, 2); lastTapT = null; G = null; fingers.clear(); return; }
      if (fingers.size === 1) { const r = [...fingers.values()][0]; r.x0 = r.x; r.y0 = r.y; r.maxR = 20; G = { mode: 'pan', id: r.id, A: null, started: false }; G.started = false; r.maxR = 0; G.rest = true; samples = []; return; }
      if (fingers.size === 0) { G = null; return; }
      return;
    }
    if (G && G.mode === 'pan' && fingers.size === 0) {
      const wasTap = !cancel && !G.started && f.maxR <= 10 && now - f.t0 < 500;
      if (wasTap) {
        if (lastTapT && now - lastTapT.t < 300 && Math.hypot(f.x0 - lastTapT.x, f.y0 - lastTapT.y) < 30) { lastTapT = null; zoomAt(f.x0, f.y0, 0.5); }
        else lastTapT = { x: f.x0, y: f.y0, t: now };
      } else if (G.started && !cancel && samples.length > 1) {   // zotrvačnosť po potiahnutí
        const s0 = samples[0], s1 = samples[samples.length - 1], dt = (s1.t - s0.t) / 1000;
        if (dt > 0.01 && now - s1.t < 80) { const vx = (s1.x - s0.x) / dt, vz = (s1.z - s0.z) / dt; if (Math.hypot(vx, vz) > 5) inertia = { vx, vz }; }
      }
      G = null;
    }
  }
  window.addEventListener('pointerup', ev => endTouch(ev, false), true); window.addEventListener('pointercancel', ev => endTouch(ev, true), true);
  // OrbitControls nesmie dostať dotyky (mapu ovláda vlastná obsluha vyššie)
  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(t => window.addEventListener(t, ev => { if (ev.target === canvas && !walk) ev.stopImmediatePropagation(); }, { capture: true, passive: false }));
  // joystick pre chôdzu na dotykových zariadeniach
  const joy = $('joy'), knob = $('knob'); let jv = { x: 0, y: 0 }, jid = null;
  function joyMove(ev) { const r = joy.getBoundingClientRect(), R = r.width / 2; let dx = ev.clientX - r.left - R, dy = ev.clientY - r.top - R; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; } jv = { x: dx / R, y: dy / R }; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  function joyEnd(ev) { if (ev.pointerId !== jid) return; jid = null; jv = { x: 0, y: 0 }; knob.style.transform = ''; }
  joy.addEventListener('pointerdown', ev => { ev.preventDefault(); jid = ev.pointerId; try { joy.setPointerCapture(jid); } catch (e) { } joyMove(ev); });
  joy.addEventListener('pointermove', ev => { if (ev.pointerId === jid) joyMove(ev); });
  ['pointerup', 'pointercancel'].forEach(e => joy.addEventListener(e, joyEnd));
  $('badge').addEventListener('click', exitWalk);
  if (TOUCH) { $('badge').textContent = 'PEŠO · ✕ späť do mapy'; if (innerWidth < 700) { $('panel').classList.add('min'); $('btnMin').textContent = '☰'; } }
  addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Escape') exitWalk(); });
  addEventListener('keyup', e => { keys[e.code] = false; });
  $('btnWalk').addEventListener('click', () => {
    if (walk) { exitWalk(); return; }
    const p = pick({ clientX: innerWidth / 2, clientY: innerHeight / 2 }) || { x: controls.target.x, z: controls.target.z };
    const dir = new THREE.Vector3().subVectors(controls.target, camera.position); const yw = Math.atan2(-dir.x, -dir.z);
    enterWalk(p.x, p.z, yw);
  });
  $('btnHome').addEventListener('click', () => { if (walk) exitWalk(); camera.position.set(-1500, 6500, 8500); controls.target.set(600, 500, -1200); controls.update(); });
  $('btnMin').addEventListener('click', () => { const p = $('panel'); p.classList.toggle('min'); $('btnMin').textContent = p.classList.contains('min') ? '☰' : '–'; });
  $('lBld').addEventListener('change', e => { showBld = e.target.checked; tiles.forEach(t => { if (t.obj) showParts(t.obj); }); for (const n in MLOAD) if (MLOAD[n] && MLOAD[n].isObject3D) MLOAD[n].visible = showBld; });
  $('lRoad').addEventListener('change', e => { showRoad = e.target.checked; tiles.forEach(t => { if (t.obj) showParts(t.obj); }); });
  // klávesové skratky vrstiev 1-7 (nie počas písania do políčka)
  const LKEYS = ['lBld', 'lRoad', 'lTree', 'lLamp', 'lStop', 'lDz', 'lBus', 'lVed', 'lPlot'];
  addEventListener('keydown', e => {
    const el = e.target; if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'INPUT' && !/checkbox|radio|range/.test(el.type)) return;
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (n) { e.preventDefault(); $(LKEYS[n[1] - 1]).click(); }
  });
  $('lStop').addEventListener('change', e => { showStop = e.target.checked; tiles.forEach(t => { if (t.st) t.st.visible = showStop; }); });
  $('lLamp').addEventListener('change', e => { showLamp = e.target.checked; tiles.forEach(t => { if (t.lm) t.lm.visible = showLamp; }); });
  $('lTree').addEventListener('change', e => { showTree = e.target.checked; tiles.forEach(t => { if (t.tr) t.tr.visible = showTree; }); });
  $('lVed').addEventListener('change', e => { showVed = e.target.checked; if (VED) VED.forEach(o => o.visible = showVed); });
  $('lPlot').addEventListener('change', e => { showPlot = e.target.checked; if (PLOT) PLOT.forEach(o => o.visible = showPlot); });
  $('nightSel').value = nightPref;
  $('nightSel').addEventListener('change', e => { nightPref = e.target.value; localStorage.setItem('nocny', nightPref); nightChk = 0; });
  $('rng').addEventListener('input', e => { detail = parseFloat(e.target.value); $('rngv').textContent = detail.toFixed(1) + '×'; });
  const ov = $('ov');
  ov.addEventListener('click', ev => {
    const r = ov.getBoundingClientRect(), fx = (ev.clientX - r.left) / r.width, fy = (ev.clientY - r.top) / r.height;
    const col = fx * ov.naturalWidth * 6, row = fy * ov.naturalHeight * 6; flyTo(col - HX, row - HY, 700);
  });

  // ------------------------------------------------------------- jazda autom a preteky: všetko je v hra.js, tu je len stav a napojenie na mapu
  // Beží v režime „walk“ (rovnaké vrstvy a dlaždice ako pešo), yaw = pohľad do strany oproti autu, pitch = sklon kamery.
  const CAR = { on: false, btn: {}, x: 0, z: 0, y: 0, h: 0, v: 0, step() { }, exit() { } };
  function carSnap(x, z, h) {   // najbližšia ulica s trasou MHD do 150 m, pravý pruh; inak presne zvolené miesto
    let bd = 150, best = null;
    for (const id in BUS.routes) {
      const P = BUS.routes[id].P;
      for (let i = 2; i < P.length; i += 2) {
        const ax = P[i - 2], az = P[i - 1], dx = P[i] - ax, dz = P[i + 1] - az, L = Math.hypot(dx, dz); if (L < 0.5) continue;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < bd) { bd = d; best = { x: ax + dx * t - dz / L * 1.8, z: az + dz * t + dx / L * 1.8, h: Math.atan2(-dz, dx) }; }
      }
    }
    return best || { x, z, h };
  }
  for (const b of $('carUi').querySelectorAll('button')) {   // tlačidlá na obrazovke, fungujú naraz (viac prstov)
    const set = v => { CAR.btn[b.dataset.c] = v; b.classList.toggle('on', v); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { } set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  addEventListener('keydown', e => { if (CAR.on && /^(Arrow|Space)/.test(e.code) && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });

  // ------------------------------------------------------------- aktualizácia dlaždíc
  function rectDist(t, cx, cz) {
    const x0 = t.c0 - HX, z0 = t.r0 - HY, x1 = x0 + T, z1 = z0 + T;
    return Math.hypot(Math.max(x0 - cx, 0, cx - x1), Math.max(z0 - cz, 0, cz - z1));
  }
  let lastUpd = 0;
  function update(now) {
    if (now - lastUpd < 400) return; lastUpd = now;
    const cx = camera.position.x, cz = camera.position.z, gy = camera.position.y; let nT = 0, nO = 0, nTr = 0, nL0 = 0;
    const gh = heightAt(cx, cz), vert = Math.max(0, gy - (Number.isFinite(gh) ? gh : 0));   // výška kamery nad terénom
    tiles.forEach(t => {
      const d = rectDist(t, cx, cz);
      const D = LODD.map(v => v * detail);
      const d3 = Math.hypot(d, vert);   // pri lete vysoko netreba detail 1 m (šetrí pamäť grafiky)
      const k = d3 < D[0] ? 0 : d3 < D[1] ? 1 : d3 < D[2] ? 2 : 3;
      setLOD(t, k);
      setObjects(t, d < 900 * detail || (t.obj && d < 1300 * detail));
      setTrees(t, d < 480 * detail || (t.tr && d < 700 * detail));
      setStops(t, STOP.has(t.name) && (d < 300 * detail || (t.st && d < 450 * detail)));
      setLamps(t, LAMP.has(t.name) && (d < 350 * detail || (t.lm && d < 520 * detail)));
      if (t.mesh) nT++; if (t.obj) nO++; if (t.tr) nTr++; if (t.lod === 0) nL0++;
    });
    updateModels(cx, cz);
    detailUpdate();
    $('stat').textContent = `dlaždice: ${nT}/${tiles.size} (detail 1 m: ${nL0}) · budovy: ${nO} · stromy: ${nTr}\nkamera: ${(camera.position.x).toFixed(0)}, ${(camera.position.y).toFixed(0)}, ${(camera.position.z).toFixed(0)}`;
    const dot = $('dot'), r = ov.getBoundingClientRect(); dot.style.left = ((camera.position.x + HX) / 6 / ov.naturalWidth * 100) + '%'; dot.style.top = ((camera.position.z + HY) / 6 / ov.naturalHeight * 100) + '%';
  }
  // ------------------------------------------------------------- autobusy MHD podľa cestovného poriadku (mhd.json z PDF eurobus + trasy OSM)
  const BUS = { data: null, on: true, act: new Map(), free: {}, routes: {}, speed: 1, t0: Date.now(), p0: performance.now() };
  // premáva spoj v daný deň? (deň v týždni, sviatky, poznámky z CP)
  function premava(tr, now) {
    const d = BUS.data, dow = now.getDay(), y = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate(), code = (dow === 0 || (d.hol && d.hol.includes(y))) ? 'N' : dow === 6 ? 'S' : 'P', inR = rr => rr && rr.some(r => y >= r[0] && y <= r[1]);
    return !(tr.d && !tr.d.includes(code)) && !(tr.x && ((tr.x['+'] && !inR(tr.x['+'])) || inR(tr.x['-'])));
  }
  const LCOL = { 1: 0xd62828, 2: 0x1f6fd1, 3: 0x2a9d3a, 4: 0xe08a00, 5: 0x7b3fb0, 7: 0x0097a7, 8: 0xc2185b, 9: 0x5d4037, 10: 0x455a64, 11: 0x9e9d24, 12: 0x3949ab, 14: 0xf4511e, 15: 0x00897b };
  fetch('mhd.json?v=20261224').then(r => r.ok ? r.json() : null).then(d => {
    if (!d) return; BUS.data = d;
    for (const id in d.routes) {   // trasa: body (x, z) + kumulatívna dĺžka
      const c = d.routes[id], n = c.length / 2, P = new Float32Array(n * 2), S = new Float32Array(n);
      for (let i = 0; i < n; i++) { P[2 * i] = c[2 * i]; P[2 * i + 1] = -c[2 * i + 1]; if (i) S[i] = S[i - 1] + Math.hypot(P[2 * i] - P[2 * i - 2], P[2 * i + 1] - P[2 * i - 1]); }
      BUS.routes[id] = { P, S };
    }
  }).catch(() => { });
  function busClock() { return new Date(BUS.t0 + (performance.now() - BUS.p0) * BUS.speed); }
  // model SOR NB 12 (12 m, nízkopodlažný, 3 dvere) vo farbách eurobus CITY.
  // Karoséria = bočný profil s vyrezanými podbehmi, vytiahnutý do šírky so zaoblenými hranami; boky, čelo a zadok = textúry kreslené na plátne.
  const BUS_GAP = 2.0;   // odstup čela od zadku spoja pred ním pri kolóne (m)
  const BUSL = 12.0, BUSW = 2.55, BUSH = 3.2, BUSZ = 0.32, FAX = 2.7, RAX = 8.65, BEV = 0.07;   // dĺžka, šírka, výška, svetlá výška, nápravy od čela
  const BUSTEX = {};
  function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
  function ledText(x, txt, cx, cy, w, h, sz) {   // čierny displej s oranžovým textom
    x.fillStyle = '#0d0d0d'; x.fillRect(cx, cy, w, h);
    x.fillStyle = '#ffb01e'; let fs = Math.round(h * (sz || 0.78)); x.font = `bold ${fs}px sans-serif`;
    while (x.measureText(txt).width > w * 0.94 && fs > 6) { fs--; x.font = `bold ${fs}px sans-serif`; }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, cx + w / 2, cy + h / 2 + 1);
  }
  function logo(x, cx, cy, s, city) {   // eurobus (CITY)
    x.save(); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.strokeStyle = '#2b3a8f'; x.lineWidth = s * 0.07; x.beginPath(); x.arc(cx + s * 0.32, cy - s * 0.3, s * 0.3, 0, 7); x.stroke();
    x.fillStyle = '#d0234d'; x.font = `bold ${s * 0.36}px sans-serif`; x.fillText('E3', cx + s * 0.1, cy - s * 0.17);
    x.font = `bold ${s * 0.72}px sans-serif`; x.fillStyle = '#2b3a8f'; x.fillText('euro', cx + s * 0.72, cy); const w = x.measureText('euro').width;
    x.fillStyle = '#d0234d'; x.fillText('bus', cx + s * 0.72 + w, cy);
    if (city) { x.font = `bold ${s * 0.36}px sans-serif`; x.fillText('CITY', cx + s * 0.72 + w * 1.05, cy + s * 0.42); }
    x.restore();
  }
  function busProfile(mirror) {   // bočný obrys (x: 0 = zadok, BUSL = čelo; y: výška nad zemou) s podbehmi
    const X = v => mirror ? BUSL - v : v, sh = new THREE.Shape(), r = 0.32, rr = 0.62, ay = 0.5;
    const pts = [];
    const arch = cx => { pts.push([cx - rr, BUSZ], [cx - rr, ay]); for (let i = 1; i < 12; i++) { const a = Math.PI - i * Math.PI / 12; pts.push([cx + rr * Math.cos(a), ay + rr * Math.sin(a)]); } pts.push([cx + rr, ay], [cx + rr, BUSZ]); };
    pts.push([0.05, BUSZ]); arch(BUSL - RAX); arch(BUSL - FAX); pts.push([BUSL - 0.05, BUSZ]);
    pts.push([BUSL, BUSZ + 0.1], [BUSL, BUSH - r]);
    for (let i = 1; i <= 6; i++) { const a = i * Math.PI / 12; pts.push([BUSL - r + r * Math.cos(a), BUSH - r + r * Math.sin(a)]); }
    pts.push([r, BUSH]);
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 + i * Math.PI / 12; pts.push([r + r * Math.cos(a), BUSH - r + r * Math.sin(a)]); }
    pts.push([0, BUSZ + 0.1]);
    const P = mirror ? pts.map(p => [X(p[0]), p[1]]).reverse() : pts;
    sh.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) sh.lineTo(P[i][0], P[i][1]);
    return sh;
  }
  function busSide(line, right) {   // bok: u = x / BUSL, v = y / BUSH; pravý bok má čelo vpravo, ľavý vľavo
    const W = 2048, H = 546, k = W / BUSL, [c, x] = cvs(W, H);
    const Y = m => H - m * H / BUSH, fx = m => right ? (BUSL - m) * k : m * k;   // m = vzdialenosť od čela
    const rect = (a, b, y0, y1) => { const p = fx(a), q = fx(b); x.fillRect(Math.min(p, q), Y(y1), Math.abs(q - p), Y(y0) - Y(y1)); };
    x.fillStyle = '#f5f5f3'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#e4e4e1'; rect(0, BUSL, 2.95, 3.2);           // strecha (zaoblenie)
    x.fillStyle = '#d5d6d3'; rect(0, BUSL, BUSZ, 0.45);           // spodná lišta
    // vlna ružová a modrá (od zadu dole dopredu)
    const wave = (col, o, th) => {
      x.fillStyle = col; x.beginPath(); x.moveTo(fx(BUSL), Y(1.6 + o));
      x.bezierCurveTo(fx(8.6), Y(1.6 + o), fx(5.6), Y(0.62 + o), fx(0.3), Y(0.8 + o)); x.lineTo(fx(0.3), Y(0.8 + o - th));
      x.bezierCurveTo(fx(5.6), Y(0.62 + o - th), fx(8.6), Y(1.6 + o - th), fx(BUSL), Y(1.6 + o - th)); x.fill();
    };
    wave('#d7263d', 0.0, 0.16); wave('#203f9a', -0.22, 0.16);
    // pás okien, stĺpiky
    x.fillStyle = '#161d22'; rect(0.12, 11.85, 1.12, 2.88);
    x.fillStyle = '#2f3a42'; for (let m = 1.55; m < 11.7; m += 1.5) rect(m - 0.05, m + 0.05, 1.12, 2.88);
    x.fillStyle = 'rgba(120,150,170,0.18)'; rect(0.12, 11.85, 2.3, 2.88);   // odlesk
    x.font = `bold ${Math.round(0.17 * H / BUSH)}px sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'left';   // pás nad oknami
    for (let m = 0.4; m < 11.5; m += 3.1) {
      let px = right ? fx(m + 2.9) : fx(m); const yy = Y(3.0);
      for (const [t, c] of [['euro', '#203f9a'], ['bus', '#d7263d'], [' CITY ', '#d7263d'], ['MHD novej kvality ', '#203f9a'], ['▪', '#d7263d']]) { x.fillStyle = c; x.fillText(t, px, yy); px += x.measureText(t).width; }
    }
    ledText(x, line, fx(2.4), Y(2.84), Math.abs(fx(1.0) - fx(2.4)), Y(2.58) - Y(2.84));
    if (right) for (const [a, b] of [[0.3, 1.55], [5.1, 6.35], [9.55, 10.8]]) {   // dvere
      x.fillStyle = '#8f989d'; rect(a, b, BUSZ, 2.9);
      x.fillStyle = '#1e272e'; rect(a + 0.06, (a + b) / 2 - 0.02, 0.4, 2.84); rect((a + b) / 2 + 0.02, b - 0.06, 0.4, 2.84);
      x.fillStyle = '#9aa3a8'; rect(a + 0.06, b - 0.06, 1.05, 1.1);
    }
    logo(x, Math.min(fx(11.7), fx(9.6)), Y(1.05), 0.5 * k, false);
    return c;
  }
  function roundMask(x, w, h, r) { x.globalCompositeOperation = 'destination-in'; x.beginPath(); x.moveTo(0, h); x.lineTo(0, r); x.quadraticCurveTo(0, 0, r, 0); x.lineTo(w - r, 0); x.quadraticCurveTo(w, 0, w, r); x.lineTo(w, h); x.fill(); x.globalCompositeOperation = 'source-over'; }
  function busFront(line, dest) {   // čelo 2,55 × (3,2 - 0,32) m: čierna maska s logom, biely nárazník
    const W = 384, H = 434, Y = m => H - (m - BUSZ) * H / (BUSH - BUSZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f5f5f3'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#101418'; x.beginPath(); x.moveTo(6, Y(0.78)); x.lineTo(W - 6, Y(0.78)); x.lineTo(W - 6, Y(3.08)); x.lineTo(6, Y(3.08)); x.fill();   // maska
    x.fillStyle = '#1a252d'; x.fillRect(16, Y(2.72), W - 32, Y(1.2) - Y(2.72));   // čelné sklo
    x.fillStyle = 'rgba(150,180,200,0.2)'; x.beginPath(); x.moveTo(30, Y(1.3)); x.lineTo(150, Y(1.3)); x.lineTo(240, Y(2.6)); x.lineTo(70, Y(2.6)); x.fill();
    ledText(x, `${line}  ${dest || ''}`.trim(), 26, Y(3.02), W - 52, Y(2.76) - Y(3.02), 0.7);
    x.strokeStyle = '#3a3f44'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2 - 70, Y(1.25)); x.lineTo(W / 2 + 70, Y(1.6)); x.stroke();   // stierač
    logo(x, W / 2 - 100, Y(0.98), 36, true);
    x.fillStyle = '#dfe5e8'; x.fillRect(14, Y(0.72), 64, Y(0.55) - Y(0.72)); x.fillRect(W - 78, Y(0.72), 64, Y(0.55) - Y(0.72));   // svetlá
    x.fillStyle = '#9aa1a5'; x.fillRect(18, Y(0.69), 26, Y(0.58) - Y(0.69)); x.fillRect(W - 44, Y(0.69), 26, Y(0.58) - Y(0.69));
    x.fillStyle = '#d9dcdc'; x.fillRect(0, Y(0.42), W, Y(BUSZ) - Y(0.42));
    roundMask(x, W, H, 40); return c;
  }
  function busRear(line) {   // zadok podľa fotiek eurobus SOR NB: veľké okno, lamely, kryt motora, zvislé svetlá, www.eurobus.sk
    const W = 384, H = 434, Y = m => H - (m - BUSZ) * H / (BUSH - BUSZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f5f5f3'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#12181d'; x.fillRect(16, Y(2.95), W - 32, Y(2.05) - Y(2.95));   // zadné okno
    x.fillStyle = '#262e35'; x.fillRect(16, Y(2.95), 70, Y(2.05) - Y(2.95)); x.fillStyle = '#3c454d'; for (let i = 0; i < 7; i++) x.fillRect(30 + i * 7, Y(2.85), 3, Y(2.15) - Y(2.85));
    ledText(x, line, W / 2 - 10, Y(2.85), 90, Y(2.55) - Y(2.85), 0.85);
    x.fillStyle = '#bfc3c5'; for (let i = 0; i < 3; i++) x.fillRect(16, Y(1.98) + i * 9, W - 32, 4);   // lamely
    x.strokeStyle = '#c9cccb'; x.lineWidth = 2; x.strokeRect(54, Y(1.72), W - 108, Y(0.78) - Y(1.72));   // kryt motora
    x.fillStyle = '#8a8f92'; x.font = 'bold 13px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText('SOR CITY NB12', W / 2 + 70, Y(1.55));
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = '#c62828'; x.beginPath(); x.arc(46, Y(1.5), 9, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(46, Y(1.5), 6.5, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = 'bold 8px sans-serif'; x.fillText('80', 46, Y(1.5) + 3);
    for (const lx of [10, W - 32]) {   // zvislé svetlá
      x.fillStyle = '#e8e8e8'; x.fillRect(lx, Y(1.5), 22, Y(0.68) - Y(1.5));
      x.fillStyle = '#c62828'; x.fillRect(lx + 2, Y(1.46), 18, 22); x.fillStyle = '#f4f4f4'; x.fillRect(lx + 2, Y(1.46) + 25, 18, 14); x.fillStyle = '#c62828'; x.fillRect(lx + 2, Y(1.46) + 42, 18, 24);
    }
    x.fillStyle = '#ececea'; x.fillRect(0, Y(0.6), W, Y(BUSZ) - Y(0.6));   // nárazník
    x.fillStyle = '#d7263d'; x.font = 'bold 22px sans-serif'; x.fillText('www.eurobus.sk', W / 2, Y(0.38));
    roundMask(x, W, H, 40); return c;
  }
  const busTex = c => { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = maxA; return t; };
  function sideMat(line, right) {
    const key = line + (right ? 'R' : 'L');
    if (!BUSTEX[key]) { const t = busTex(busSide(line, right)); t.repeat.set(1 / BUSL, 1 / BUSH); BUSTEX[key] = new THREE.MeshLambertMaterial({ map: t }); }
    return BUSTEX[key];
  }
  function endMat(key, mk) { if (!BUSTEX[key]) BUSTEX[key] = new THREE.MeshLambertMaterial({ map: busTex(mk()), alphaTest: 0.5 }); return BUSTEX[key]; }
  let BUSGEO = null;
  // EČV podľa mhd_snv_ecv.csv (tr.e = {dátum: EČV}); pre dátum mimo zoznamu posledný deň rovnakého typu (P/S/N), inak bez tabuľky
  const ymd = c => `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}`;
  const dcode = s => { const w = new Date(s + 'T12:00').getDay(); return w === 0 ? 'N' : w === 6 ? 'S' : 'P'; };
  function tripEcv(tr, now) {
    const e = tr.e; if (!e) return '';
    const day = ymd(now); if (tr._ed === day) return tr._ev; tr._ed = day;
    if (e[day]) return (tr._ev = e[day]);
    const ks = Object.keys(e).sort(), code = dcode(day), same = ks.filter(k => dcode(k) === code);
    if (same.length) return (tr._ev = e[same.pop()]);
    const c = {}; let best = '', n = 0;   // žiadny záznam pre tento typ dňa: najčastejšie EČV tohto spoja z ostatných dní
    for (const k of ks) c[e[k]] = (c[e[k]] || 0) + 1;
    for (const v in c) if (c[v] > n) { n = c[v]; best = v; }
    return (tr._ev = best);
  }
  // spoj bez vozidla na daný deň (iba ak nemá záznam ani pre ten typ dňa): model aj ŠPZ podľa najčastejšieho vozidla z ostatných dní
  function tripTypeGuess(tr, typy, now) {
    const code = dcode(ymd(now)), key = '_tg' + code; if (tr[key]) return tr[key];
    const ks = Object.keys(tr.e || {}), same = ks.filter(k => dcode(k) === code), use = same.length ? same : ks;   // najprv dni rovnakého typu (P/S/N), inak všetky
    const c = {}; let best = 'sor', n = 0;
    for (const k of use) { const t = typy && typy[tr.e[k]]; if (t) c[t] = (c[t] || 0) + 1; }
    for (const t in c) if (c[t] > n) { n = c[t]; best = t; }
    return (tr[key] = best);
  }
  const PLATE = {};
  function plateMat(ecv) {   // slovenská tabuľka 520 × 110 mm: modrý pruh EÚ + SK, čierny text
    if (!PLATE[ecv]) {
      const [c, x] = cvs(416, 88);
      x.fillStyle = '#fff'; x.fillRect(0, 0, 416, 88); x.strokeStyle = '#111'; x.lineWidth = 4; x.strokeRect(2, 2, 412, 84);
      x.fillStyle = '#0b3c9c'; x.fillRect(4, 4, 42, 80);
      x.fillStyle = '#ffcc00'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.beginPath(); x.arc(25 + 11 * Math.cos(a), 28 + 11 * Math.sin(a), 1.8, 0, 7); x.fill(); }
      x.fillStyle = '#fff'; x.font = 'bold 20px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SK', 25, 66);
      x.fillStyle = '#111'; let fs = 62; x.font = `bold ${fs}px sans-serif`; while (x.measureText(ecv).width > 355 && fs > 20) { fs--; x.font = `bold ${fs}px sans-serif`; }
      x.fillText(ecv || '', 232, 47);
      const t = busTex(c); PLATE[ecv] = new THREE.MeshLambertMaterial({ map: t });
    }
    return PLATE[ecv];
  }
  function setPlate(g, ecv) {
    if (g.userData.ecv === ecv) return; g.userData.ecv = ecv;
    for (const p of g.userData.plates) { p.visible = !!ecv; if (ecv) p.material = plateMat(ecv); }
  }
  function makeBus(line, dest) {
    if (!BUSGEO) {
      const body = new THREE.ExtrudeGeometry(busProfile(false), { depth: BUSW - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: 0.02, bevelSegments: 3, curveSegments: 4 });
      body.translate(0, 0, -(BUSW - 2 * BEV) / 2);
      const sR = new THREE.ShapeGeometry(busProfile(false)); sR.translate(0, 0, BUSW / 2 + 0.004);
      const sL = new THREE.ShapeGeometry(busProfile(true)); sL.rotateY(Math.PI); sL.translate(BUSL, 0, -BUSW / 2 - 0.004);
      const end = new THREE.PlaneGeometry(BUSW - 0.02, BUSH - BUSZ - 0.02);
      BUSGEO = {
        body, sR, sL, end,
        ac: new THREE.BoxGeometry(2.6, 0.32, 1.75), pod: new THREE.BoxGeometry(1.6, 0.25, 1.3),
        wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.3, 18), hub: new THREE.CylinderGeometry(0.3, 0.3, 0.32, 10), well: new THREE.BoxGeometry(1.2, 0.7, BUSW - 0.7),
        white: new THREE.MeshLambertMaterial({ color: 0xf0f0ee }), acM: new THREE.MeshLambertMaterial({ color: 0xdedfdc }),
        tyre: new THREE.MeshLambertMaterial({ color: 0x1b1b1b }), hubM: new THREE.MeshLambertMaterial({ color: 0x6d7275 }), dark: new THREE.MeshLambertMaterial({ color: 0x151515 }),
        mirror: new THREE.BoxGeometry(0.1, 0.4, 0.08), arm: new THREE.BoxGeometry(0.06, 0.06, 0.32)
      };
    }
    const G = BUSGEO, g = new THREE.Group(), body = new THREE.Group(); body.position.x = -BUSL / 2; g.add(body);
    body.add(new THREE.Mesh(G.body, G.white));
    body.add(new THREE.Mesh(G.sR, sideMat(line, true)), new THREE.Mesh(G.sL, sideMat(line, false)));
    const fr = new THREE.Mesh(G.end, endMat('F' + line + '|' + dest, () => busFront(line, dest))); fr.rotation.y = Math.PI / 2; fr.position.set(BUSL + 0.03, (BUSH + BUSZ) / 2, 0); body.add(fr);
    const rr = new THREE.Mesh(G.end, endMat('R' + line, () => busRear(line))); rr.rotation.y = -Math.PI / 2; rr.position.set(-0.03, (BUSH + BUSZ) / 2, 0); body.add(rr);
    if (!G.plate) G.plate = new THREE.PlaneGeometry(0.52, 0.11);
    const pf = new THREE.Mesh(G.plate, G.white); pf.rotation.y = Math.PI / 2; pf.position.set(BUSL + 0.045, 0.6, 0); body.add(pf);
    const pr = new THREE.Mesh(G.plate, G.white); pr.rotation.y = -Math.PI / 2; pr.position.set(-0.045, 1.09, 0); body.add(pr);
    g.userData.plates = [pf, pr]; pf.visible = pr.visible = false;
    const ac = new THREE.Mesh(G.ac, G.acM); ac.position.set(BUSL - 3.2, BUSH + 0.15, 0); body.add(ac);
    const pod = new THREE.Mesh(G.pod, G.acM); pod.position.set(1.4, BUSH + 0.12, 0); body.add(pod);
    for (const ax of [FAX, RAX]) {
      const wl = new THREE.Mesh(G.well, G.dark); wl.position.set(BUSL - ax, 0.85, 0); body.add(wl);
      for (const s of [1, -1]) {
        const w = new THREE.Mesh(G.wheel, G.tyre); w.rotation.x = Math.PI / 2; w.position.set(BUSL - ax, 0.5, s * (BUSW / 2 - 0.2)); body.add(w);
        const h = new THREE.Mesh(G.hub, G.hubM); h.rotation.x = Math.PI / 2; h.position.copy(w.position); body.add(h);
      }
    }
    for (const s of [1, -1]) {
      const a = new THREE.Mesh(G.arm, G.dark); a.position.set(BUSL + 0.12, 2.75, s * (BUSW / 2 + 0.12)); body.add(a);
      const m = new THREE.Mesh(G.mirror, G.dark); m.position.set(BUSL + 0.12, 2.5, s * (BUSW / 2 + 0.28)); body.add(m);
    }
    // číslo linky nad autobusom (len pri pohľade zďaleka)
    const [cv, cx] = cvs(128, 64), col = LCOL[line] || 0x1f6fd1;
    cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillRect(0, 0, 128, 64); cx.fillStyle = '#fff'; cx.font = 'bold 48px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(line, 64, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv) })); sp.scale.set(8, 4, 1); sp.position.y = 7; g.add(sp);
    g.userData.line = line; g.userData.dest = dest; g.userData.sp = sp; return g;
  }
  // ======== Iveco Urbanway 12M (eurobus CITY, 10 vozidiel AA-xxxBL) — rozmery a vzhľad podľa fotiek z evidencia-dopravcov.eu
  // 12,0 × 2,55 m, karoséria 2,76 m + klimatizácia na streche; nápravy 2,8 a 9,0 m od čela; dvere (od čela): 0,36–1,98, 6,09–7,51, 9,74–11,22 m
  const UL = 12.0, UW = 2.55, UH = 2.76, UZ = 0.30, UFAX = 2.8, URAX = 9.0, UDOOR = [[0.36, 1.98], [6.09, 7.51], [9.74, 11.22]];
  const UTEX = {};
  function busProfileU(mirror) {
    const X = v => mirror ? UL - v : v, sh = new THREE.Shape(), r = 0.22, rr = 0.56, ay = 0.46, pts = [];
    const arch = cx => { pts.push([cx - rr, UZ], [cx - rr, ay]); for (let i = 1; i < 12; i++) { const a = Math.PI - i * Math.PI / 12; pts.push([cx + rr * Math.cos(a), ay + rr * Math.sin(a)]); } pts.push([cx + rr, ay], [cx + rr, UZ]); };
    pts.push([0.05, UZ]); arch(UL - URAX); arch(UL - UFAX); pts.push([UL - 0.05, UZ]);
    pts.push([UL, UZ + 0.1], [UL, UH - r]);
    for (let i = 1; i <= 6; i++) { const a = i * Math.PI / 12; pts.push([UL - r + r * Math.cos(a), UH - r + r * Math.sin(a)]); }
    pts.push([r, UH]);
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 + i * Math.PI / 12; pts.push([r + r * Math.cos(a), UH - r + r * Math.sin(a)]); }
    pts.push([0, UZ + 0.1]);
    const P = mirror ? pts.map(p => [X(p[0]), p[1]]).reverse() : pts;
    sh.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) sh.lineTo(P[i][0], P[i][1]);
    return sh;
  }
  function busSideU(line, right, dest) {   // bok podľa fotiek: tmavý pás pod strechou, veľké okná, biela spodná časť, logo eurobus CITY
    const W = 2048, H = Math.round(W * UH / UL), k = W / UL, [c, x] = cvs(W, H);
    const Y = m => H - m * H / UH, fx = m => right ? (UL - m) * k : m * k;
    const rect = (a, b, y0, y1) => { const p = fx(a), q = fx(b); x.fillRect(Math.min(p, q), Y(y1), Math.abs(q - p), Y(y0) - Y(y1)); };
    x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#d9dad8'; rect(0, UL, UZ, 0.42);                       // spodná lišta
    x.fillStyle = '#1b2025'; rect(0.05, UL - 0.05, 2.42, UH);             // tmavý pás pod strechou
    x.fillStyle = '#1b252b'; rect(0.15, UL - 0.2, 1.18, 2.42);            // pás okien
    x.fillStyle = 'rgba(120,150,170,0.16)'; rect(0.15, UL - 0.2, 1.9, 2.42);
    const pil = right ? [1.0, 2.5, 4.0, 5.5, 8.0, 8.9] : [1.84, 3.39, 4.9, 6.5, 8.0, 9.5, 11.0];   // stĺpiky podľa fotiek (ľavý bok: okná po 1,5 m)
    x.fillStyle = '#2f3a42'; for (const m of pil) rect(m - 0.04, m + 0.04, 1.18, 2.42);
    x.fillStyle = '#7f898f'; const hs = right ? [[2.0, 2.46], [2.54, 3.96], [4.04, 5.46], [7.56, 7.96], [8.04, 8.86], [8.94, 9.7]] : [[1.88, 3.35], [3.43, 4.86], [4.94, 6.46], [6.54, 7.96], [8.04, 9.46], [9.54, 10.96]];
    for (const [a, b] of hs) rect(a, b, 2.2, 2.32);                       // výklopné okienka na vrchu okien
    x.fillStyle = '#c9cac7'; rect(0.15, UL - 0.2, 1.14, 1.18);            // parapet
    x.fillStyle = '#34393d'; rect(0.1, UL - 0.1, 0.5, 0.52);              // tenká tmavá lišta v dolnej tretine
    if (right) {
      for (const [a, b] of UDOOR) {                                        // dvere: tmavé krídla s rámom
        x.fillStyle = '#9aa1a5'; rect(a - 0.04, b + 0.04, UZ + 0.02, 2.46);
        x.fillStyle = '#151b20'; rect(a + 0.05, (a + b) / 2 - 0.02, UZ + 0.12, 2.4); rect((a + b) / 2 + 0.02, b - 0.05, UZ + 0.12, 2.4);
        x.strokeStyle = '#2d78d6'; x.lineWidth = 3; x.beginPath();         // modré oblúky na dverách
        for (const q of [a + 0.4, b - 0.4]) { x.moveTo(fx(q - 0.25), Y(1.45)); x.quadraticCurveTo(fx(q), Y(1.1), fx(q + 0.25), Y(1.3)); }
        x.stroke();
        x.fillStyle = '#e8f2ee'; x.font = `bold ${Math.round(0.12 * H / UH)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';   // popisy na sklách dverí
        const lab = a < 1 ? 'NÁSTUP' : 'VÝSTUP';
        x.fillText(lab, fx(a + (b - a) * 0.27), Y(2.22)); x.fillText(lab, fx(a + (b - a) * 0.73), Y(2.22));
        x.fillStyle = '#2f9e5a'; rect(a + (b - a) * 0.27 - 0.06, a + (b - a) * 0.27 + 0.06, 2.3, 2.34); rect(a + (b - a) * 0.73 - 0.06, a + (b - a) * 0.73 + 0.06, 2.3, 2.34);
      }
      x.strokeStyle = '#e8f2ee'; x.lineWidth = 3; x.beginPath(); { const px = fx(6.45), py = Y(1.75), q = 0.18 * k; x.arc(px, py, q * 0.45, 0, 7); x.moveTo(fx(7.05) + q * 0.45, Y(1.75)); x.arc(fx(7.05), Y(1.75), q * 0.45, 0, 7); } x.stroke();   // pictogramy: kočík a invalid na strednych dverách
      ledText(x, `${line}  ${dest || ''}`.trim(), fx(3.6), Y(2.34), 1.3 * k, Y(2.06) - Y(2.34), 0.7);       // veľký bočný displej (linka + názov) hneď za predným dverami, iba na strane dverí
      x.fillStyle = '#14191d'; rect(11.25, UL - 0.04, 0.45, 2.42); x.fillStyle = '#2b3338';                // čierny kryt motora vzadu
      for (let y = 0.9; y < 2.0; y += 0.1) rect(11.45, 11.9, y, y + 0.04);
    } else {
      x.fillStyle = '#14191d'; rect(11.05, UL - 0.04, 0.45, 2.42);                                         // čierny zadný panel ľavého boku
      x.fillStyle = '#d9dbdc'; x.beginPath(); const ex = fx(11.5), ey = Y(2.18), er = 0.17 * k;       // erb mesta
      x.moveTo(ex - er * 0.6, ey - er * 0.7); x.lineTo(ex + er * 0.6, ey - er * 0.7); x.lineTo(ex + er * 0.6, ey + er * 0.2); x.quadraticCurveTo(ex, ey + er * 1.0, ex - er * 0.6, ey + er * 0.2); x.fill();
    }
    // logo eurobus CITY (pravý bok m 3,7–5,2; ľavý bok m 5,5–7,0)
    const lm = right ? 3.7 : 4.9; logo(x, Math.min(fx(lm), fx(lm + 1.6)), Y(0.82), 0.62 * k, true);
    x.fillStyle = '#323a40'; x.font = `${Math.round(0.07 * H / UH)}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('URBANWAY', right ? fx(8.8) : fx(3.0), Y(2.5));
    return c;
  }
  function busFrontU(line, dest) {   // čelo 2,55 × (2,76 − 0,30) m
    const W = 384, H = Math.round(384 * (UH - UZ) / UW), Y = m => H - (m - UZ) * H / (UH - UZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f6f6f4'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1c242a'; x.fillRect(8, Y(2.72), W - 16, Y(1.2) - Y(2.72));                      // veľké čelné sklo
    x.fillStyle = 'rgba(150,180,200,0.22)'; x.beginPath(); x.moveTo(24, Y(1.3)); x.lineTo(150, Y(1.3)); x.lineTo(250, Y(2.6)); x.lineTo(80, Y(2.6)); x.fill();
    ledText(x, `${line}  ${dest || ''}`.trim(), 30, Y(2.66), W - 60, Y(2.36) - Y(2.66), 0.62);
    x.strokeStyle = '#2c3237'; x.lineWidth = 3; x.beginPath(); x.moveTo(W * 0.3, Y(1.28)); x.lineTo(W * 0.6, Y(1.6)); x.moveTo(W * 0.62, Y(1.28)); x.lineTo(W * 0.98, Y(1.6)); x.stroke();   // stierače
    x.fillStyle = '#b9bdc0'; x.beginPath(); x.moveTo(60, Y(1.14)); x.lineTo(W - 60, Y(1.14)); x.lineTo(W - 90, Y(0.94)); x.lineTo(90, Y(0.94)); x.fill();   // strieborný IVECO pás
    x.fillStyle = '#3b4146'; x.font = 'bold 18px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('I V E C O', W / 2, Y(1.04));
    logo(x, 40, Y(0.62), 34, false);                                                                 // eurobus na nárazníku
    for (const sx of [0, 1]) { const hx = sx ? W - 118 : 10; x.fillStyle = '#d7dadc'; x.fillRect(hx, Y(0.92), 108, Y(0.62) - Y(0.92)); x.fillStyle = '#7d8489'; x.fillRect(hx + 14, Y(0.86), 30, 14); x.fillRect(hx + 60, Y(0.86), 30, 14); }   // svetlomety
    x.fillStyle = '#23282c'; x.fillRect(50, Y(0.52), W - 100, Y(UZ) - Y(0.52));                      // tmavý spodný nárazník
    roundMask(x, W, H, 30); return c;
  }
  function busRearU(line) {   // zadok: tmavý panel, červené zvislé svetlá, IVECO pás, logo eurobus CITY, mriežka motora
    const W = 384, H = Math.round(384 * (UH - UZ) / UW), Y = m => H - (m - UZ) * H / (UH - UZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f2f2f0'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#26282b'; x.beginPath(); x.moveTo(36, Y(0.78)); x.lineTo(W - 36, Y(0.78)); x.lineTo(W - 28, Y(2.55)); x.lineTo(28, Y(2.55)); x.fill();   // tmavý panel
    x.fillStyle = '#17191b'; x.fillRect(56, Y(2.5), W - 112, Y(2.18) - Y(2.5));                       // horná tmavá časť
    ledText(x, line, W - 130, Y(2.46), 90, Y(2.22) - Y(2.46), 0.8);
    x.fillStyle = '#b8bbbd'; x.beginPath(); x.moveTo(52, Y(2.14)); x.lineTo(W - 52, Y(2.14)); x.lineTo(W - 68, Y(1.82)); x.lineTo(68, Y(1.82)); x.fill();   // strieborný pás
    x.fillStyle = '#505659'; x.font = 'bold 14px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('IVECO', W / 2, Y(1.98));
    x.fillStyle = '#eee'; logo(x, 66, Y(1.45), 40, true);
    x.fillStyle = '#c0273a'; for (const lx of [10, W - 30]) { x.fillRect(lx, Y(2.5), 20, Y(0.74) - Y(2.5)); }   // červené svetlá
    x.fillStyle = '#e9e9e9'; for (const lx of [12, W - 28]) x.fillRect(lx, Y(1.1), 16, Y(0.92) - Y(1.1));
    x.fillStyle = '#34383b'; x.fillRect(W - 120, Y(1.8), 60, Y(0.98) - Y(1.8));                       // mriežka motora
    x.fillStyle = '#1a1c1e'; for (let yy = 1.78; yy > 1.0; yy -= 0.07) x.fillRect(W - 116, Y(yy), 52, 2);
    x.fillStyle = '#c62828'; x.beginPath(); x.arc(52, Y(1.9), 11, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(52, Y(1.9), 8, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = 'bold 10px sans-serif'; x.fillText('95', 52, Y(1.9) + 1);
    x.fillStyle = '#d8d9d7'; x.fillRect(0, Y(0.5), W, Y(UZ) - Y(0.5));
    roundMask(x, W, H, 30); return c;
  }
  function sideMatU(line, right, dest) {
    const key = 'U' + line + (right ? 'R' + dest : 'L');
    if (!UTEX[key]) { const t = busTex(busSideU(line, right, dest)); t.repeat.set(1 / UL, 1 / UH); UTEX[key] = new THREE.MeshLambertMaterial({ map: t }); }
    return UTEX[key];
  }
  function endMatU(key, mk) { if (!UTEX[key]) UTEX[key] = new THREE.MeshLambertMaterial({ map: busTex(mk()), alphaTest: 0.5 }); return UTEX[key]; }
  let UGEO = null;
  function makeBusU(line, dest) {
    if (!UGEO) {
      const body = new THREE.ExtrudeGeometry(busProfileU(false), { depth: UW - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: 0.02, bevelSegments: 3, curveSegments: 4 });
      body.translate(0, 0, -(UW - 2 * BEV) / 2);
      const sR = new THREE.ShapeGeometry(busProfileU(false)); sR.translate(0, 0, UW / 2 + 0.004);
      const sL = new THREE.ShapeGeometry(busProfileU(true)); sL.rotateY(Math.PI); sL.translate(UL, 0, -UW / 2 - 0.004);
      UGEO = {
        body, sR, sL, end: new THREE.PlaneGeometry(UW - 0.02, UH - UZ - 0.02), plate: new THREE.PlaneGeometry(0.52, 0.11),
        ac: new THREE.BoxGeometry(2.4, 0.26, 1.7), vent: new THREE.BoxGeometry(1.3, 0.12, 1.3),
        wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.3, 20), hub: new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12), well: new THREE.BoxGeometry(1.15, 0.7, UW - 0.7),
        mirror: new THREE.BoxGeometry(0.1, 0.5, 0.1), arm: new THREE.BoxGeometry(0.06, 0.06, 0.4),
        white: new THREE.MeshLambertMaterial({ color: 0xf2f2f0 }), tyre: new THREE.MeshLambertMaterial({ color: 0x1b1b1b }),
        hubM: new THREE.MeshLambertMaterial({ color: 0xe6e7e8 }), dark: new THREE.MeshLambertMaterial({ color: 0x151515 })
      };
    }
    const G = UGEO, g = new THREE.Group(), body = new THREE.Group(); body.position.x = -UL / 2; g.add(body);
    body.add(new THREE.Mesh(G.body, G.white));
    body.add(new THREE.Mesh(G.sR, sideMatU(line, true, dest)), new THREE.Mesh(G.sL, sideMatU(line, false, dest)));
    const fr = new THREE.Mesh(G.end, endMatU('UF' + line + '|' + dest, () => busFrontU(line, dest))); fr.rotation.y = Math.PI / 2; fr.position.set(UL + 0.03, (UH + UZ) / 2, 0); body.add(fr);
    const rr = new THREE.Mesh(G.end, endMatU('UR' + line, () => busRearU(line))); rr.rotation.y = -Math.PI / 2; rr.position.set(-0.03, (UH + UZ) / 2, 0); body.add(rr);
    const pf = new THREE.Mesh(G.plate, G.white); pf.rotation.y = Math.PI / 2; pf.position.set(UL + 0.045, 0.56, 0); body.add(pf);
    const pr = new THREE.Mesh(G.plate, G.white); pr.rotation.y = -Math.PI / 2; pr.position.set(-0.045, 0.62, -0.35); body.add(pr);
    g.userData.plates = [pf, pr]; pf.visible = pr.visible = false;
    const ac = new THREE.Mesh(G.ac, G.white); ac.position.set(UL - 4.4, UH + 0.12, 0); body.add(ac);        // klimatizácia (m 3,2–5,6 od čela)
    const vent = new THREE.Mesh(G.vent, G.white); vent.position.set(1.6, UH + 0.05, 0); body.add(vent);
    for (const ax of [UFAX, URAX]) {
      const wl = new THREE.Mesh(G.well, G.dark); wl.position.set(UL - ax, 0.8, 0); body.add(wl);
      for (const s of [1, -1]) {
        const w = new THREE.Mesh(G.wheel, G.tyre); w.rotation.x = Math.PI / 2; w.position.set(UL - ax, 0.5, s * (UW / 2 - 0.2)); body.add(w);
        const h = new THREE.Mesh(G.hub, G.hubM); h.rotation.x = Math.PI / 2; h.position.copy(w.position); body.add(h);
      }
    }
    for (const s of [1, -1]) {   // veľké zrkadlá na ramenách (pri čele)
      const a = new THREE.Mesh(G.arm, G.dark); a.position.set(UL - 0.12, 2.4, s * (UW / 2 + 0.17)); body.add(a);
      const m = new THREE.Mesh(G.mirror, G.dark); m.position.set(UL - 0.12, 2.15, s * (UW / 2 + 0.37)); body.add(m);
    }
    const [cv, cx] = cvs(128, 64), col = LCOL[line] || 0x1f6fd1;
    cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillRect(0, 0, 128, 64); cx.fillStyle = '#fff'; cx.font = 'bold 48px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(line, 64, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv) })); sp.scale.set(8, 4, 1); sp.position.y = 7; g.add(sp);
    g.userData.line = line; g.userData.dest = dest; g.userData.sp = sp; return g;
  }
  // ======== Iveco Rošero First FCLLI (eurobus CITY, KE 907MU) — minibus na podvozku Iveco Daily; rozmery a vzhľad podľa fotiek z evidencia-dopravcov.eu
  // 8,4 × 2,3 m, výška 2,85 m + klimatizácia Webasto; nápravy 1,1 a 5,8 m od čela; pravý bok: predné dvere za kabínou (2,0–2,85 m) a zadné dvojkrídlové (6,8–8,1 m)
  const RL = 8.4, RW = 2.3, RH = 2.85, RZ = 0.30, RFAX = 1.1, RRAX = 5.8, RDOOR = [[2.0, 2.85], [6.8, 8.1]];
  const RTEX = {};
  function busProfileR(mirror) {
    const X = v => mirror ? RL - v : v, sh = new THREE.Shape(), rr = 0.5, ay = 0.42, pts = [];
    const arch = cx => { pts.push([cx - rr, RZ], [cx - rr, ay]); for (let i = 1; i < 12; i++) { const a = Math.PI - i * Math.PI / 12; pts.push([cx + rr * Math.cos(a), ay + rr * Math.sin(a)]); } pts.push([cx + rr, ay], [cx + rr, RZ]); };
    pts.push([0.05, RZ]); arch(RL - RRAX); arch(RL - RFAX); pts.push([RL - 0.05, RZ]);
    pts.push([RL, RZ + 0.1], [RL, 0.75]);   // nos, kapota, naklonené čelné sklo, strecha (rohy zaoblené kvadratickými oblúkmi)
    const fil = (a, c, b) => { for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } };
    fil([RL, 0.75], [RL, 0.95], [RL - 0.196, 0.993]); pts.push([RL - 0.607, 1.085]);
    fil([RL - 0.607, 1.085], [RL - 0.9, 1.15], [RL - 1.057, 1.406]); pts.push([RL - 1.85, 2.7], [RL - 2.05, 2.85], [0.4, 2.85]);
    for (let i = 1; i <= 5; i++) { const a = Math.PI / 2 + i * Math.PI / 10; pts.push([0.4 + 0.4 * Math.cos(a), 2.45 + 0.4 * Math.sin(a)]); }   // zaoblený zadný roh
    pts.push([0, RZ + 0.1]);
    const P = mirror ? pts.map(p => [X(p[0]), p[1]]).reverse() : pts;
    sh.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) sh.lineTo(P[i][0], P[i][1]);
    return sh;
  }
  function busSideR(line, dest, right) {
    const W = 2048, H = Math.round(W * RH / RL), k = W / RL, [c, x] = cvs(W, H);
    const Y = m => H - m * H / RH, fx = m => right ? (RL - m) * k : m * k;
    const rect = (a, b, y0, y1) => { const p = fx(a), q = fx(b); x.fillRect(Math.min(p, q), Y(y1), Math.abs(q - p), Y(y0) - Y(y1)); };
    x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#d9dad8'; rect(0, RL, RZ, 0.42);
    x.fillStyle = '#1b252b'; rect(2.05, RL - 0.12, 1.3, 2.62);                        // pás okien
    x.fillStyle = 'rgba(120,150,170,0.16)'; rect(2.05, RL - 0.12, 1.9, 2.62);
    x.fillStyle = '#10161a'; rect(0.45, 1.75, 1.38, 2.55);                            // bočné sklo kabíny
    x.fillStyle = '#2f3a42'; for (const m of [2.9, 3.65, 4.4, 5.15, 5.9, 6.6]) rect(m - 0.04, m + 0.04, 1.3, 2.62);   // stĺpiky
    x.fillStyle = 'rgba(210,215,220,0.4)'; for (const [a, b] of [[3.0, 4.35], [4.5, 5.85], [5.95, 6.7]]) rect(a, b, 2.5, 2.6);   // horné výklopné časti
    if (right) {
      for (const [a, b] of RDOOR) {
        x.fillStyle = '#9aa1a5'; rect(a - 0.04, b + 0.04, RZ + 0.05, 2.66);
        x.fillStyle = '#151b20'; rect(a + 0.05, (a + b) / 2 - 0.02, RZ + 0.15, 2.6); rect((a + b) / 2 + 0.02, b - 0.05, RZ + 0.15, 2.6);
      }
      ledText(x, `${line}  ${dest || ''}`.trim(), fx(4.6), Y(2.56), 1.6 * k, Y(2.26) - Y(2.56), 0.62);   // displej nad oknami pred predným dverami
    }
    logo(x, Math.min(fx(right ? 4.2 : 3.4), fx(right ? 6.2 : 5.4)), Y(0.95), 0.83 * k * 0.9, true);
    x.fillStyle = '#323a40'; x.font = `${Math.round(0.07 * H / RH)}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('First', fx(right ? 1.6 : 2.0), Y(1.45));
    return c;
  }
  function busNoseR() {   // čelo pod kapotou (0,30–0,75 m): nárazník, mriežka, svetlomety
    const W = 384, H = Math.round(384 * (0.75 - RZ) / RW), Y = m => H - (m - RZ) * H / (0.75 - RZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f6f6f4'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#23282c'; x.fillRect(14, Y(0.52), W - 28, Y(RZ) - Y(0.52));             // tmavý nárazník
    x.fillStyle = '#15191c'; x.fillRect(W * 0.28, Y(0.74), W * 0.44, Y(0.5) - Y(0.74));       // mriežka
    x.strokeStyle = '#5b6166'; x.lineWidth = 1; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(W * 0.28, Y(0.74) + i * 6); x.lineTo(W * 0.72, Y(0.74) + i * 6); x.stroke(); }
    for (const sx of [0, 1]) { const hx = sx ? W - 96 : 14; x.fillStyle = '#d9dcde'; x.fillRect(hx, Y(0.74), 82, Y(0.55) - Y(0.74)); x.fillStyle = '#7d8489'; x.fillRect(hx + 8, Y(0.7), 60, 6); }
    x.fillStyle = '#9aa1a5'; for (const fx2 of [W * 0.2, W * 0.8]) { x.beginPath(); x.arc(fx2, Y(0.4), 8, 0, 7); x.fill(); }
    roundMask(x, W, H, 14); return c;
  }
  function busBonnetR() {   // kapota s logom eurobus CITY
    const W = 384, H = 77, [c, x] = cvs(W, H);
    x.fillStyle = '#f6f6f4'; x.fillRect(0, 0, W, H); logo(x, 70, 58, 80, false); return c;
  }
  function busWindscreenR(line, dest) {   // naklonené čelné sklo 2,0 × 1,82 m s displejom na hornom okraji
    const W = 384, H = 292, [c, x] = cvs(W, H);
    x.fillStyle = '#1b2227'; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(150,180,200,0.2)'; x.beginPath(); x.moveTo(20, H - 20); x.lineTo(150, H - 20); x.lineTo(250, 70); x.lineTo(70, 70); x.fill();
    ledText(x, `${line}  ${dest || ''}`.trim(), 40, 16, W - 80, 52, 0.62);
    x.strokeStyle = '#2c3237'; x.lineWidth = 3; x.beginPath(); x.moveTo(W * 0.3, H - 14); x.lineTo(W * 0.62, H - 80); x.moveTo(W * 0.66, H - 14); x.lineTo(W * 0.98, H - 80); x.stroke();
    return c;
  }
  function busRearR(line) {   // zadné dvere: veľké okno, nápis ROSERO, logo eurobus CITY, zvislé svetlá
    const W = 384, H = Math.round(384 * (2.5 - RZ) / RW), Y = m => H - (m - RZ) * H / (2.5 - RZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f2f2f0'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1d2429'; x.fillRect(34, Y(2.42), W - 68, Y(1.5) - Y(2.42));              // zadné okno
    x.fillStyle = 'rgba(150,180,200,0.18)'; x.fillRect(34, Y(2.0), W - 68, Y(1.5) - Y(2.0));
    ledText(x, line, W - 120, Y(2.35), 70, Y(2.1) - Y(2.35), 0.8);
    x.fillStyle = '#9aa0a4'; x.fillRect(W * 0.3, Y(1.42), W * 0.4, 20); x.fillStyle = '#e6e6e6'; x.font = 'bold 12px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ROSERO', W / 2, Y(1.42) + 10);
    logo(x, 110, Y(1.0), 36, true);
    x.fillStyle = '#c0273a'; for (const lx of [8, W - 22]) x.fillRect(lx, Y(1.3), 14, Y(0.6) - Y(1.3));
    x.fillStyle = '#d8d9d7'; x.fillRect(0, Y(0.42), W, Y(RZ) - Y(0.42));
    roundMask(x, W, H, 24); return c;
  }
  function sideMatR(line, dest, right) {
    const key = 'R' + line + (right ? 'R' + dest : 'L');
    if (!RTEX[key]) { const t = busTex(busSideR(line, dest, right)); t.repeat.set(1 / RL, 1 / RH); RTEX[key] = new THREE.MeshLambertMaterial({ map: t }); }
    return RTEX[key];
  }
  function endMatR(key, mk) { if (!RTEX[key]) RTEX[key] = new THREE.MeshLambertMaterial({ map: busTex(mk()), alphaTest: 0.5 }); return RTEX[key]; }
  let RGEO = null;
  function makeBusR(line, dest) {
    if (!RGEO) {
      const body = new THREE.ExtrudeGeometry(busProfileR(false), { depth: RW - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: 0.02, bevelSegments: 3, curveSegments: 4 });
      body.translate(0, 0, -(RW - 2 * BEV) / 2);
      const sR = new THREE.ShapeGeometry(busProfileR(false)); sR.translate(0, 0, RW / 2 + 0.004);
      const sL = new THREE.ShapeGeometry(busProfileR(true)); sL.rotateY(Math.PI); sL.translate(RL, 0, -RW / 2 - 0.004);
      RGEO = {
        body, sR, sL, nose: new THREE.PlaneGeometry(RW - 0.02, 0.75 - RZ), bonnet: new THREE.PlaneGeometry(RW - 0.2, 0.42), screen: new THREE.PlaneGeometry(2.0, 1.52),
        rear: new THREE.PlaneGeometry(RW - 0.02, 2.5 - RZ), plate: new THREE.PlaneGeometry(0.52, 0.11),
        ac: new THREE.BoxGeometry(2.2, 0.2, 1.4), wheel: new THREE.CylinderGeometry(0.43, 0.43, 0.3, 20), hub: new THREE.CylinderGeometry(0.27, 0.27, 0.32, 12), well: new THREE.BoxGeometry(1.0, 0.6, RW - 0.6),
        mirror: new THREE.BoxGeometry(0.12, 0.35, 0.1), arm: new THREE.BoxGeometry(0.06, 0.06, 0.25),
        white: new THREE.MeshLambertMaterial({ color: 0xf2f2f0 }), tyre: new THREE.MeshLambertMaterial({ color: 0x1b1b1b }),
        hubM: new THREE.MeshLambertMaterial({ color: 0xe6e7e8 }), dark: new THREE.MeshLambertMaterial({ color: 0x151515 })
      };
    }
    const G = RGEO, g = new THREE.Group(), body = new THREE.Group(); body.position.x = -RL / 2; g.add(body);
    body.add(new THREE.Mesh(G.body, G.white));
    body.add(new THREE.Mesh(G.sR, sideMatR(line, dest, true)), new THREE.Mesh(G.sL, sideMatR(line, dest, false)));
    const nose = new THREE.Mesh(G.nose, endMatR('RN', busNoseR)); nose.rotation.y = Math.PI / 2; nose.position.set(RL + 0.04, (0.75 + RZ) / 2, 0); body.add(nose);
    const slope = (geo, mat, x0, y0, x1, y1) => {   // rovina naklonená v rovine x-y, šírka pozdĺž z
      const m = new THREE.Mesh(geo, mat), nx = -(y1 - y0), ny = x1 - x0, L = Math.hypot(nx, ny);
      m.rotation.order = 'ZYX'; m.rotation.y = Math.PI / 2; m.rotation.z = Math.atan2(ny / L, nx / L);
      m.position.set((x0 + x1) / 2 + nx / L * 0.04, (y0 + y1) / 2 + ny / L * 0.04, 0); body.add(m); return m;
    };
    slope(G.bonnet, endMatR('RB', busBonnetR), RL - 0.607, 1.085, RL - 0.196, 0.993);
    slope(G.screen, endMatR('RS' + line + '|' + dest, () => busWindscreenR(line, dest)), RL - 1.85, 2.7, RL - 1.057, 1.406);
    const rr = new THREE.Mesh(G.rear, endMatR('RR' + line, () => busRearR(line))); rr.rotation.y = -Math.PI / 2; rr.position.set(-0.04, (2.5 + RZ) / 2, 0); body.add(rr);
    const pf = new THREE.Mesh(G.plate, G.white); pf.rotation.y = Math.PI / 2; pf.position.set(RL + 0.055, 0.46, 0); body.add(pf);
    const pr = new THREE.Mesh(G.plate, G.white); pr.rotation.y = -Math.PI / 2; pr.position.set(-0.06, 0.7, 0); body.add(pr);
    g.userData.plates = [pf, pr]; pf.visible = pr.visible = false;
    const ac = new THREE.Mesh(G.ac, G.white); ac.position.set(RL - 4.7, RH + 0.08, 0); body.add(ac);   // klimatizácia Webasto
    for (const ax of [RFAX, RRAX]) {
      const wl = new THREE.Mesh(G.well, G.dark); wl.position.set(RL - ax, 0.7, 0); body.add(wl);
      for (const s of [1, -1]) {
        const w = new THREE.Mesh(G.wheel, G.tyre); w.rotation.x = Math.PI / 2; w.position.set(RL - ax, 0.43, s * (RW / 2 - 0.2)); body.add(w);
        const h = new THREE.Mesh(G.hub, G.hubM); h.rotation.x = Math.PI / 2; h.position.copy(w.position); body.add(h);
      }
    }
    for (const s of [1, -1]) {   // zrkadlá kabíny
      const a = new THREE.Mesh(G.arm, G.dark); a.position.set(RL - 1.62, 1.9, s * (RW / 2 + 0.1)); body.add(a);
      const m = new THREE.Mesh(G.mirror, G.dark); m.position.set(RL - 1.62, 1.75, s * (RW / 2 + 0.2)); body.add(m);
    }
    const [cv, cx] = cvs(128, 64), col = LCOL[line] || 0x1f6fd1;
    cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillRect(0, 0, 128, 64); cx.fillStyle = '#fff'; cx.font = 'bold 48px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(line, 64, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv) })); sp.scale.set(8, 4, 1); sp.position.y = 7; g.add(sp);
    g.userData.line = line; g.userData.dest = dest; g.userData.sp = sp; return g;
  }
  // ======== Iveco Crossway LE City 12M (eurobus CITY, KE 201KD, 2016) — podľa fotiek z evidencia-dopravcov.eu
  // 12,0 × 2,55 m, karoséria 2,95 m + klimatizácia; nápravy 2,7 a 8,7 m od čela; pravý bok: 3 dvere (predné a stredné dvojkrídlové, zadné jednokrídlové), mriežka motora vzadu
  const CL = 12.0, CW = 2.55, CH = 2.95, CZ = 0.32, CFAX = 2.7, CRAX = 8.7, CDOOR = [[0.3, 1.6], [5.0, 6.3], [9.45, 10.3]];
  const CTEX = {};
  function busProfileC(mirror) {
    const X = v => mirror ? CL - v : v, sh = new THREE.Shape(), r = 0.3, rr = 0.56, ay = 0.46, pts = [];
    const arch = cx => { pts.push([cx - rr, CZ], [cx - rr, ay]); for (let i = 1; i < 12; i++) { const a = Math.PI - i * Math.PI / 12; pts.push([cx + rr * Math.cos(a), ay + rr * Math.sin(a)]); } pts.push([cx + rr, ay], [cx + rr, CZ]); };
    pts.push([0.05, CZ]); arch(CL - CRAX); arch(CL - CFAX); pts.push([CL - 0.05, CZ]);
    pts.push([CL, CZ + 0.1], [CL, CH - r]);
    for (let i = 1; i <= 6; i++) { const a = i * Math.PI / 12; pts.push([CL - r + r * Math.cos(a), CH - r + r * Math.sin(a)]); }
    pts.push([r, CH]);
    for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 + i * Math.PI / 12; pts.push([r + r * Math.cos(a), CH - r + r * Math.sin(a)]); }
    pts.push([0, CZ + 0.1]);
    const P = mirror ? pts.map(p => [X(p[0]), p[1]]).reverse() : pts;
    sh.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) sh.lineTo(P[i][0], P[i][1]);
    return sh;
  }
  function busSideC(line, dest, right) {
    const W = 2048, H = Math.round(W * CH / CL), k = W / CL, [c, x] = cvs(W, H);
    const Y = m => H - m * H / CH, fx = m => right ? (CL - m) * k : m * k;
    const rect = (a, b, y0, y1) => { const p = fx(a), q = fx(b); x.fillRect(Math.min(p, q), Y(y1), Math.abs(q - p), Y(y0) - Y(y1)); };
    x.fillStyle = '#f6f5f2'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#d9dad8'; rect(0, CL, CZ, 0.42);
    x.fillStyle = '#1b252b'; rect(0.05, CL - 0.05, 1.28, 2.7);                    // pás okien
    x.fillStyle = 'rgba(120,150,170,0.16)'; rect(0.05, CL - 0.05, 2.0, 2.7);
    x.fillStyle = '#2f3a42'; for (let m = 1.6; m < 11.7; m += 1.6) rect(m - 0.04, m + 0.04, 1.28, 2.7);
    x.fillStyle = '#20262b'; rect(0.05, CL - 0.05, 2.7, 2.86);                    // tmavý pás s nápisom pod strechou
    x.fillStyle = '#d6d8da'; x.font = `${Math.round(0.07 * H / CH)}px sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle';
    for (let m = 0.4; m < 11.4; m += 3.0) x.fillText('eurobus CITY  ·  MHD novej kvality', right ? fx(m + 2.6) : fx(m), Y(2.78));
    x.fillStyle = '#d02a38'; rect(0, CL, 1.0, 1.24);                                // červený pruh
    x.fillStyle = '#2a3f93'; x.beginPath(); x.moveTo(fx(0), Y(0.62));              // modrá vlna od nízkeho čela nahor
    x.bezierCurveTo(fx(3), Y(0.62), fx(5), Y(1.0), fx(CL), Y(1.0)); x.lineTo(fx(CL), Y(0.86));
    x.bezierCurveTo(fx(5), Y(0.86), fx(3), Y(0.48), fx(0), Y(0.48)); x.fill();
    if (right) {
      x.fillStyle = '#7d868b'; rect(10.5, 11.6, 0.7, 1.4); x.fillStyle = '#4e565b'; for (let y = 0.72; y < 1.38; y += 0.075) rect(10.55, 11.55, y, y + 0.03);   // mriežka motora
      for (const [a, b] of CDOOR) {
        x.fillStyle = '#9aa1a5'; rect(a - 0.04, b + 0.04, CZ + 0.02, 2.74);
        x.fillStyle = '#151b20';
        if (b - a > 1.0) { rect(a + 0.05, (a + b) / 2 - 0.02, CZ + 0.12, 2.68); rect((a + b) / 2 + 0.02, b - 0.05, CZ + 0.12, 2.68); } else rect(a + 0.05, b - 0.05, CZ + 0.12, 2.68);
        x.fillStyle = '#2f9e5a'; rect(a + 0.3, a + 0.62, 2.7, 2.8);
      }
      ledText(x, `${line}  ${dest || ''}`.trim(), fx(3.0), Y(2.58), 1.3 * k, Y(2.28) - Y(2.58), 0.62);   // displej za predným dverami
    }
    logo(x, Math.min(fx(right ? 3.4 : 4.9), fx(right ? 5.0 : 6.5)), Y(0.62), 0.6 * k, true);   // mimo podbehov kolies
    return c;
  }
  function busFrontC(line, dest) {   // čelo 2,55 × (2,95 − 0,32) m: veľké čelné sklo, strieborný pás IVECO, svetlomety, logo eurobus
    const W = 384, H = Math.round(384 * (CH - CZ) / CW), Y = m => H - (m - CZ) * H / (CH - CZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f6f6f4'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1b2227'; x.fillRect(10, Y(2.86), W - 20, Y(1.12) - Y(2.86));
    x.fillStyle = 'rgba(150,180,200,0.22)'; x.beginPath(); x.moveTo(26, Y(1.25)); x.lineTo(160, Y(1.25)); x.lineTo(260, Y(2.6)); x.lineTo(80, Y(2.6)); x.fill();
    ledText(x, `${line}  ${dest || ''}`.trim(), 36, Y(2.8), W - 72, Y(2.5) - Y(2.8), 0.62);
    x.strokeStyle = '#2c3237'; x.lineWidth = 3; x.beginPath(); x.moveTo(W * 0.3, Y(1.16)); x.lineTo(W * 0.62, Y(1.5)); x.moveTo(W * 0.66, Y(1.16)); x.lineTo(W * 0.98, Y(1.5)); x.stroke();
    x.fillStyle = '#b9bdc0'; x.beginPath(); x.moveTo(60, Y(1.0)); x.lineTo(W - 60, Y(1.0)); x.lineTo(W - 80, Y(0.84)); x.lineTo(80, Y(0.84)); x.fill();
    x.fillStyle = '#3b4146'; x.font = 'bold 18px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('I V E C O', W / 2, Y(0.92));
    logo(x, 60, Y(0.62), 34, false);
    for (const sx of [0, 1]) { const hx = sx ? W - 100 : 10; x.fillStyle = '#d7dadc'; x.fillRect(hx, Y(0.84), 90, Y(0.56) - Y(0.84)); x.fillStyle = '#7d8489'; x.fillRect(hx + 12, Y(0.8), 26, 12); x.fillRect(hx + 52, Y(0.8), 26, 12); }
    x.fillStyle = '#2a60c0'; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(24 + i * 18, Y(0.9), 7, 0, 7); x.fill(); }   // piktogramy
    x.fillStyle = '#d4d6d6'; x.fillRect(0, Y(0.42), W, Y(CZ) - Y(0.42));
    roundMask(x, W, H, 36); return c;
  }
  function busRearC(line) {   // zadok: veľké okno, IVECO, biely panel s logom, červený pruh s číslom 85, zvislé svetlá
    const W = 384, H = Math.round(384 * (CH - CZ) / CW), Y = m => H - (m - CZ) * H / (CH - CZ), [c, x] = cvs(W, H);
    x.fillStyle = '#f4f3f0'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1b2227'; x.fillRect(22, Y(2.82), W - 44, Y(1.88) - Y(2.82)); x.fillStyle = 'rgba(150,180,200,0.18)'; x.fillRect(22, Y(2.3), W - 44, Y(1.88) - Y(2.3));
    ledText(x, line, W - 120, Y(2.76), 70, Y(2.5) - Y(2.76), 0.8);
    x.fillStyle = '#6e7377'; x.font = 'bold 13px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('IVECO', W / 2, Y(1.76));
    logo(x, 84, Y(1.36), 40, true);
    x.fillStyle = '#d02a38'; x.fillRect(8, Y(1.2), W - 16, Y(0.9) - Y(1.2));
    x.fillStyle = '#fff'; x.beginPath(); x.arc(40, Y(1.05), 14, 0, 7); x.fill(); x.fillStyle = '#222'; x.font = 'bold 14px sans-serif'; x.fillText('85', 40, Y(1.05) + 1);
    x.fillStyle = '#c9cccc'; x.fillRect(8, Y(0.88), W - 16, Y(0.8) - Y(0.88));
    x.fillStyle = '#c0273a'; for (const lx of [4, W - 22]) x.fillRect(lx, Y(1.7), 18, Y(0.75) - Y(1.7));   // zvislé svetlá
    roundMask(x, W, H, 30); return c;
  }
  function sideMatC(line, dest, right) {
    const key = 'C' + line + (right ? 'R' + dest : 'L');
    if (!CTEX[key]) { const t = busTex(busSideC(line, dest, right)); t.repeat.set(1 / CL, 1 / CH); CTEX[key] = new THREE.MeshLambertMaterial({ map: t }); }
    return CTEX[key];
  }
  function endMatC(key, mk) { if (!CTEX[key]) CTEX[key] = new THREE.MeshLambertMaterial({ map: busTex(mk()), alphaTest: 0.5 }); return CTEX[key]; }
  let CGEO = null;
  function makeBusC(line, dest) {
    if (!CGEO) {
      const body = new THREE.ExtrudeGeometry(busProfileC(false), { depth: CW - 2 * BEV, bevelEnabled: true, bevelThickness: BEV, bevelSize: 0.02, bevelSegments: 3, curveSegments: 4 });
      body.translate(0, 0, -(CW - 2 * BEV) / 2);
      const sR = new THREE.ShapeGeometry(busProfileC(false)); sR.translate(0, 0, CW / 2 + 0.004);
      const sL = new THREE.ShapeGeometry(busProfileC(true)); sL.rotateY(Math.PI); sL.translate(CL, 0, -CW / 2 - 0.004);
      CGEO = {
        body, sR, sL, end: new THREE.PlaneGeometry(CW - 0.02, CH - CZ - 0.02), plate: new THREE.PlaneGeometry(0.52, 0.11),
        ac: new THREE.BoxGeometry(3.0, 0.26, 1.7), vent: new THREE.BoxGeometry(1.2, 0.12, 1.2),
        wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.3, 20), hub: new THREE.CylinderGeometry(0.3, 0.3, 0.32, 12), well: new THREE.BoxGeometry(1.15, 0.7, CW - 0.7),
        mirror: new THREE.BoxGeometry(0.1, 0.55, 0.12), arm: new THREE.BoxGeometry(0.06, 0.06, 0.4),
        white: new THREE.MeshLambertMaterial({ color: 0xf4f3f0 }), tyre: new THREE.MeshLambertMaterial({ color: 0x1b1b1b }),
        hubM: new THREE.MeshLambertMaterial({ color: 0xaeb2b6 }), dark: new THREE.MeshLambertMaterial({ color: 0x151515 })
      };
    }
    const G = CGEO, g = new THREE.Group(), body = new THREE.Group(); body.position.x = -CL / 2; g.add(body);
    body.add(new THREE.Mesh(G.body, G.white));
    body.add(new THREE.Mesh(G.sR, sideMatC(line, dest, true)), new THREE.Mesh(G.sL, sideMatC(line, dest, false)));
    const fr = new THREE.Mesh(G.end, endMatC('CF' + line + '|' + dest, () => busFrontC(line, dest))); fr.rotation.y = Math.PI / 2; fr.position.set(CL + 0.04, (CH + CZ) / 2, 0); body.add(fr);
    const rr = new THREE.Mesh(G.end, endMatC('CR' + line, () => busRearC(line))); rr.rotation.y = -Math.PI / 2; rr.position.set(-0.04, (CH + CZ) / 2, 0); body.add(rr);
    const pf = new THREE.Mesh(G.plate, G.white); pf.rotation.y = Math.PI / 2; pf.position.set(CL + 0.055, 0.5, 0); body.add(pf);
    const pr = new THREE.Mesh(G.plate, G.white); pr.rotation.y = -Math.PI / 2; pr.position.set(-0.06, 0.62, -0.1); body.add(pr);
    g.userData.plates = [pf, pr]; pf.visible = pr.visible = false;
    const ac = new THREE.Mesh(G.ac, G.white); ac.position.set(CL - 4.5, CH + 0.12, 0); body.add(ac);
    const vent = new THREE.Mesh(G.vent, G.white); vent.position.set(1.5, CH + 0.05, 0); body.add(vent);
    for (const ax of [CFAX, CRAX]) {
      const wl = new THREE.Mesh(G.well, G.dark); wl.position.set(CL - ax, 0.8, 0); body.add(wl);
      for (const s of [1, -1]) {
        const w = new THREE.Mesh(G.wheel, G.tyre); w.rotation.x = Math.PI / 2; w.position.set(CL - ax, 0.5, s * (CW / 2 - 0.2)); body.add(w);
        const h = new THREE.Mesh(G.hub, G.hubM); h.rotation.x = Math.PI / 2; h.position.copy(w.position); body.add(h);
      }
    }
    for (const s of [1, -1]) {   // veľké zrkadlá pripevnené k predným rohom
      const a = new THREE.Mesh(G.arm, G.dark); a.position.set(CL - 0.12, 2.35, s * (CW / 2 + 0.17)); body.add(a);
      const m = new THREE.Mesh(G.mirror, G.dark); m.position.set(CL - 0.12, 2.1, s * (CW / 2 + 0.37)); body.add(m);
    }
    const [cv, cx] = cvs(128, 64), col = LCOL[line] || 0x1f6fd1;
    cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillRect(0, 0, 128, 64); cx.fillStyle = '#fff'; cx.font = 'bold 48px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(line, 64, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv) })); sp.scale.set(8, 4, 1); sp.position.y = 7; g.add(sp);
    g.userData.line = line; g.userData.dest = dest; g.userData.sp = sp; return g;
  }
  function routeAt(r, s) {   // bod a smer na trase vo vzdialenosti s
    const S = r.S, P = r.P; let lo = 0, hi = S.length - 1; s = Math.max(0, Math.min(S[hi], s));
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const f = (s - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    return [P[2 * lo] + (P[2 * hi] - P[2 * lo]) * f, P[2 * lo + 1] + (P[2 * hi + 1] - P[2 * lo + 1]) * f];
  }
  function tripPos(tr, m) {   // vzdialenosť po trase v čase m (min); státie na zastávke ~20 s
    const T = tr.t, S = tr.s; if (m < T[0] - 0.33 || m > T[T.length - 1]) return null;
    if (m <= T[0]) return S[0];
    for (let i = 0; i < T.length - 1; i++) {
      if (m < T[i + 1]) {
        const dep = T[i], arr = T[i + 1] - Math.min(0.33, (T[i + 1] - T[i]) * 0.3);
        if (m >= arr) return S[i + 1];
        const f = (m - dep) / Math.max(1e-3, arr - dep), e = f * f * (3 - 2 * f);
        return S[i] + (S[i + 1] - S[i]) * (0.15 * f + 0.85 * e);
      }
    }
    return S[S.length - 1];
  }
  let busN = 0;
  // ---- autobus vs. semafory: stopčiary na trase (návestidlo pre vozidlá do 14 m od trasy, natočené proti smeru jazdy)
  function busStopLines(r) {
    if (BUS.smVer !== SM.ver) { BUS.smVer = SM.ver; BUS.sl = new Map(); }
    let out = BUS.sl.get(r); if (out) return out;
    const P = r.P, S = r.S, n = S.length, cand = [];
    SM.list.forEach((sg, i) => {
      if (sg.t !== 'auto') return;
      const px = sg.x, pz = -sg.y, ddx = -Math.cos(sg.a), ddz = Math.sin(sg.a);    // smer jazdy vodiča (svet x, z)
      let run = null;
      for (let j = 0; j < n - 1; j++) {
        const ax = P[2 * j], az = P[2 * j + 1], bx = P[2 * j + 2], bz = P[2 * j + 3], L = S[j + 1] - S[j]; if (L < 1e-3) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, f = Math.max(0, Math.min(L, (px - ax) * ux + (pz - az) * uz));
        const dist = Math.hypot(ax + ux * f - px, az + uz * f - pz), ok = dist < 14 && ux * ddx + uz * ddz > 0.8;
        if (ok) { if (!run || dist < run.d) run = { d: dist, s: S[j] + f }; }
        else if (run) { cand.push({ s: run.s, i, k: sg.k || '?' }); run = null; }
      }
      if (run) cand.push({ s: run.s, i, k: sg.k || '?' });
    });
    cand.sort((a, b) => a.s - b.s); out = [];
    for (const c of cand) {                                 // jedna stopčiara na prejazd križovatkou (prvé návestidlo)
      const l = out.find(o => o.k === c.k && c.s - o.s < 45);
      if (l) l.ids.push(c.i); else out.push({ s: c.s - 1.5, k: c.k, ids: [c.i] });
    }
    out.forEach(o => {                                        // manéver autobusu: vľavo / rovno / vpravo
      const a = routeAt(r, o.s - 15), b = routeAt(r, o.s), c = routeAt(r, o.s + 20), e = routeAt(r, o.s + 45);
      const h1 = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), h2 = Math.atan2(-(e[1] - c[1]), e[0] - c[0]);
      let t = h2 - h1; t = Math.atan2(Math.sin(t), Math.cos(t));
      const mv = t > 0.6 ? 'L' : t < -0.6 ? 'R' : 'S', m = o.ids.filter(i => (SM.list[i].s || []).includes(mv));
      o.ids = m.length ? m : o.ids;
    });
    BUS.sl.set(r, out); return out;
  }
  function busGreen(o) {
    const c = busClock(), hr = c.getHours(); if (hr >= SMT.night[0] || hr < SMT.night[1]) return true;   // v noci bliká oranžová
    const st = smState(0, o.k); return o.ids.some(i => st[i] === 4 || st[i] === undefined);
  }
  function updateBuses() {
    const d = BUS.data; let used = 0; const seen = new Set();
    if (d && BUS.on && (showRoad || walk)) {
      const now = busClock(), den = now.toDateString(); if (BUS.den !== den) { BUS.den = den; BUS.prem = d.trips.map(tr => premava(tr, now)); }
      const m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + now.getMilliseconds() / 60000;
      const dt = Math.max(0, Math.min(1, m - (BUS.lm === undefined ? m : BUS.lm))); BUS.lm = m;
      const dl = BUS.dl || (BUS.dl = new Map()), hasSem = SM.list && SM.list.length && SM.plan;
      const cx = camera.position.x, cz = camera.position.z, lim = 1800 * detail;
      const act = [];                                         // 1. poloha každého spoja (zadok v metroch po trase)
      for (let k = 0; k < d.trips.length; k++) {
        const tr = d.trips[k];
        if (!BUS.prem[k]) continue;                           // deň v týždni, sviatky a poznámky z CP
        let D = dl.get(k) || 0;
        let s = tripPos(tr, m - D); if (s === null) { s = tripPos(tr, m + 1440 - D); if (s === null) { dl.delete(k); tr._ls = undefined; continue; } }
        const r = BUS.routes[tr.r]; if (!r) continue;
        if (hasSem) {                                         // čaká na červenú: čas jazdy stojí (meškanie rastie), potom ho pomaly dobieha
          const prev = tr._ls === undefined ? s : tr._ls; let held = false;
          for (const o of busStopLines(r)) {
            const st = o.s - BUSL;                            // poloha zadku, keď je čelo na stopčiare
            if (prev <= st + 0.3 && s > st && !busGreen(o)) { s = st; held = true; break; }
          }
          if (s < prev && prev - s < 10) s = prev;          // nerovnomerné snímky: autobus nikdy necúva
          D = held ? D + dt : Math.max(0, D - dt * 0.15);
          if (D > 0) dl.set(k, D); else dl.delete(k);
        }
        act.push({ k, tr, r, s });
      }
      // 2. radenie: spoj za iným na tej istej trase sa nesmie dostať do jeho zadku (ani pred semafor, ani na zastávke)
      // podľa polohy, nie podľa trasy: spoje rôznych liniek idúce tou istou cestou sa tiež nesmú zraziť
      const at = a => { const p = routeAt(a.r, a.s), q = routeAt(a.r, a.s + 5), o = routeAt(a.r, a.s - 5); let dx = q[0] - o[0], dz = q[1] - o[1]; const L = Math.hypot(dx, dz) || 1; return { x: p[0], z: p[1], dx: dx / L, dz: dz / L }; };
      for (let it = 0; it < 3; it++) {
        for (const i of act) {
          const Pi = at(i);
          for (const j of act) {
            if (j === i) continue;
            const Pj = at(j);
            if (Pi.dx * Pj.dx + Pi.dz * Pj.dz < 0.8) continue;                  // opačný smer alebo kríženie
            const ex = Pj.x - Pi.x, ez = Pj.z - Pi.z, ahead = ex * Pi.dx + ez * Pi.dz, lat = Math.abs(-ex * Pi.dz + ez * Pi.dx);
            if (ahead <= 0 || lat > 3) continue;                                  // za ním alebo vedľa v inom pruhu
            const gap = ahead - BUSL;                                             // odstup čela spoja i od zadku spoja j
            if (gap < BUS_GAP) { i.s -= BUS_GAP - gap; Object.assign(Pi, at(i)); }
          }
        }
      }
      // 3. vykreslenie
      for (const { k, tr, r, s: sFinal } of act) {
        const s = sFinal;
        tr._ls = s;
        const a = routeAt(r, s - 5), b = routeAt(r, s + 5), p = routeAt(r, s);
        let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const x = p[0] - dz * 1.8, z = p[1] + dx * 1.8;   // jazda vpravo od osi cesty
        if (Math.hypot(x - cx, z - cz) > lim) continue;
        let g = BUS.act.get(k);
        const ecv = tripEcv(tr, now), ty = (d.typy && d.typy[ecv]) || tripTypeGuess(tr, d.typy, now);
        if (!g) { const fk = tr.l + '|' + (tr.k || '') + '|' + ty, fl = BUS.free[fk]; g = fl && fl.length ? fl.pop() : (ty === 'urbanway' ? makeBusU : ty === 'rosero' ? makeBusR : ty === 'crossway' ? makeBusC : makeBus)(tr.l, tr.k || ''); RY.spoj(g, new Set(g.userData.plates)); g.userData.fk = fk; BUS.act.set(k, g); scene.add(g); }
        setPlate(g, ecv);
        seen.add(k);
        const hB = PJ.along(dx, dz) ? (X, Z) => { const p = PJ.at(X, Z, 33); return p === p ? p : heightAt(X, Z); } : heightAt, h0 = hB(x - dx * 4, z - dz * 4), h1 = hB(x + dx * 4, z + dz * 4), hm = hB(x, z);
        const y = Number.isFinite(hm) ? hm : (Number.isFinite(h0) ? h0 : 0);
        g.position.set(x, y + 0.05, z); g.rotation.set(0, 0, 0); g.rotation.y = Math.atan2(-dz, dx);
        if (Number.isFinite(h0) && Number.isFinite(h1)) g.rotation.z = Math.atan2(h1 - h0, 8);
        g.userData.sp.visible = Math.hypot(x - cx, z - cz, camera.position.y - y) > 120;
        g.visible = true; used++;
      }
    }
    for (const [k, g] of BUS.act) if (!seen.has(k)) { scene.remove(g); BUS.act.delete(k); (BUS.free[g.userData.fk] = BUS.free[g.userData.fk] || []).push(g); }
    busN = used;
    if (d && performance.now() - (BUS.lastTxt || 0) > 1000) { BUS.lastTxt = performance.now(); const c = busClock(); $('busInfo').textContent = `${String(c.getHours()).padStart(2, '0')}:${String(c.getMinutes()).padStart(2, '0')} · v okolí ${used === 1 ? 'jazdí 1 autobus' : used >= 2 && used <= 4 ? `jazdia ${used} autobusy` : `jazdí ${used} autobusov`}`; }
  }
  $('lBus').addEventListener('change', e => { BUS.on = e.target.checked; });
  // nastavenie času a dňa MHD (platí aj pre semafory, ktoré idú podľa busClock)
  const p2 = n => String(n).padStart(2, '0');
  function busSetTime(ms) {
    BUS.t0 = ms; BUS.p0 = performance.now();
    if (BUS.dl) BUS.dl.clear();                          // meškania zo starého času neplatia
    if (BUS.data) for (const tr of BUS.data.trips) tr._ls = undefined;
    BUS.lastTxt = 0; busTimeShow();
  }
  function busTimeShow() {
    const c = busClock(); $('busTimeV').textContent = `${p2(c.getHours())}:${p2(c.getMinutes())}`;
    if (!BUS.drag) $('busTime').value = c.getHours() * 60 + c.getMinutes();
    if (document.activeElement !== $('busDate')) $('busDate').value = `${c.getFullYear()}-${p2(c.getMonth() + 1)}-${p2(c.getDate())}`;
  }
  $('busTime').addEventListener('input', e => { BUS.drag = true; const c = busClock(); c.setHours(0, +e.target.value, 0, 0); busSetTime(c.getTime()); });
  $('busTime').addEventListener('change', () => { BUS.drag = false; });
  $('busDate').addEventListener('change', e => { const [y, m, d] = e.target.value.split('-').map(Number); if (!y) return; const c = busClock(); c.setFullYear(y, m - 1, d); busSetTime(c.getTime()); });
  $('busNow').addEventListener('click', () => { BUS.speed = 1; $('busSpeed').value = '1'; busSetTime(Date.now()); });
  busTimeShow(); setInterval(busTimeShow, 1000);
  $('busSpeed').addEventListener('change', e => { const c = busClock().getTime(); BUS.t0 = c; BUS.p0 = performance.now(); BUS.speed = +e.target.value; });
  // ---- zvislé dopravné značky (pasport dopravného značenia mesta SNV -> znacky.json z praca/20_znacky.py)
  const DZ = { data: null, on: true, posts: [], last: 0, mat: {} };
  fetch('znacky.json?v=' + Date.now()).then(r => r.json()).then(a => { DZ.data = a; }).catch(() => {});
  const RED = '#c8102e', BLU = '#0b4ea2', YEL = '#ffcc00';
  // tabule s nápisom (Cestná databanka uvádza text na značke): farba podkladu / textu
  const DZTEXT = {
    '36000': [BLUx(), '#fff'], '36300': [BLUx(), '#fff'], 'IS13': [BLUx(), '#fff'], '37600': [BLUx(), '#fff'],
    '34050': ['#fff', '#111'], '34053': ['#fff', '#111'], '37700': ['#7b4a26', '#fff'],
    '30500': ['#fff', '#111'], '30700': ['#fff', '#111'], '30800': ['#fff', '#111'], 'IS12': [BLUx(), '#fff'], '51100': ['#fff', '#111'], '30561': ['#fff', '#111'], '30600': ['#fff', '#111'], '30661': ['#fff', '#111'],
    '50100': ['#fff', '#111'], '50200': ['#fff', '#111'], '50800': ['#fff', '#111'], '35500': ['#fff', '#111'],
  };
  const DZARROW = { '36400': [BLUx(), '#fff'], '36500': ['#00703c', '#fff'], '36600': ['#fff', '#111'], '36700': ['#7b4a26', '#fff'] };
  function BLUx() { return '#0b4ea2'; }
  let dzTxt = '';
  function dzKind(c) {
    if (c === '20100') return 'give'; if (c === '20200') return 'stop';
    if (c === '45300') return 'lanes'; if (c === '70500' || c === '70200') return 'chevron'; if (/^152[12]\d$/.test(c)) return 'rail';
    if (c === '30100' || c === '30120' || c === 'P12') return 'warn';
    if (/^(25300|26300|25400|27000|24000|24300|21510|21520|23350|23360)$/.test(c)) return 'ring';
    if (c === 'IP1' || c === 'IP2') return 'okruh'; if (c === '36400') return 'arrowplate'; if (c === '37100') return 'green'; if (c === 'C25') return 'lanes';
    if (c === '30200' || c === '30300') return 'main';
    if (/^1\d{4}$/.test(c) || c === 'P7') return 'warn';
    if (c === '26800' || c === '26900') return 'zone'; if (c === '26400') return 'ring';
    if (/^(23|20[34]|233)/.test(c) || c === '20300') return 'ring';
    if (/^2[12]\d{3}$/.test(c) || c === 'C25') return 'blueC';
    if (/^5\d{4}$/.test(c) || /^E\d/.test(c)) return 'plate';
    return 'blueS';
  }
  const DZSIZE = { give: [0.9, 0.8], stop: [0.7, 0.7], main: [0.7, 0.7], warn: [0.9, 0.8], zone: [0.6, 0.8], ring: [0.7, 0.7], blueC: [0.7, 0.7], blueS: [0.7, 0.7], plate: [0.6, 0.3], okruh: [0.5, 0.5], arrowplate: [1.0, 0.25], green: [0.9, 0.6], lanes: [0.7, 0.9], chevron: [1.0, 0.25], rail: [0.45, 1.3] };
  function poly3(x, p, S) { x.beginPath(); p.forEach(([a, b], i) => i ? x.lineTo(a * S, b * S) : x.moveTo(a * S, b * S)); x.closePath(); x.fill(); }
  function arrowPath(x, w, pts) { x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a * w, b * w) : x.moveTo(a * w, b * w)); x.closePath(); x.fill(); }
  function dzSymbol(x, c, S, col) {        // biely/čierny piktogram v strede značky veľkosti S
    x.fillStyle = col; x.strokeStyle = col; x.lineCap = 'round'; x.lineJoin = 'round';
    const arrow = (ang) => { x.save(); x.translate(S / 2, S / 2); x.rotate(ang); x.lineWidth = S * 0.09; x.beginPath(); x.moveTo(0, S * 0.28); x.lineTo(0, -S * 0.12); x.stroke(); x.beginPath(); x.moveTo(-S * 0.16, -S * 0.08); x.lineTo(0, -S * 0.3); x.lineTo(S * 0.16, -S * 0.08); x.fill(); x.restore(); };
    const txt = (t, sz) => { x.font = `bold ${S * sz}px Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, S / 2, S / 2 + S * 0.02); };
    const bike = () => { x.lineWidth = S * 0.04; [[0.3, 0.62], [0.7, 0.62]].forEach(([a, b]) => { x.beginPath(); x.arc(a * S, b * S, S * 0.13, 0, 7); x.stroke(); }); x.beginPath(); x.moveTo(0.3 * S, 0.62 * S); x.lineTo(0.45 * S, 0.4 * S); x.lineTo(0.62 * S, 0.4 * S); x.lineTo(0.7 * S, 0.62 * S); x.moveTo(0.45 * S, 0.4 * S); x.lineTo(0.52 * S, 0.62 * S); x.lineTo(0.62 * S, 0.4 * S); x.stroke(); };
    const walker = (cx, sc) => { x.lineWidth = S * 0.06 * sc; x.beginPath(); x.arc(cx * S, S * (0.5 - 0.26 * sc), S * 0.06 * sc, 0, 7); x.fill(); x.beginPath(); x.moveTo(cx * S, S * (0.5 - 0.17 * sc)); x.lineTo(cx * S, S * (0.5 + 0.05 * sc)); x.lineTo(S * (cx - 0.08 * sc), S * (0.5 + 0.28 * sc)); x.moveTo(cx * S, S * (0.5 + 0.05 * sc)); x.lineTo(S * (cx + 0.1 * sc), S * (0.5 + 0.28 * sc)); x.moveTo(S * (cx - 0.1 * sc), S * (0.5 - 0.02 * sc)); x.lineTo(cx * S, S * (0.5 - 0.14 * sc)); x.lineTo(S * (cx + 0.1 * sc), S * (0.5 - 0.04 * sc)); x.stroke(); };
    switch (c) {
      case '21120': arrow(Math.PI / 2); break; case '21110': arrow(-Math.PI / 2); break;
      case '21030': arrow(0); break; case '21031': arrow(0); arrow(-Math.PI / 2); break; case '21032': arrow(0); arrow(Math.PI / 2); break;
      case '21300': for (let k = 0; k < 3; k++) { x.save(); x.translate(S / 2, S / 2); x.rotate(k * 2.094); x.lineWidth = S * 0.07; x.beginPath(); x.arc(0, 0, S * 0.24, -0.3, 1.2); x.stroke(); x.restore(); } break;
      case '22100': case '32600': bike(); break;
      case '22000': case '23380': walker(0.5, 1); break;
      case '22550': walker(0.5, 1); x.strokeStyle = RED; x.lineWidth = S * 0.07; x.beginPath(); x.moveTo(S * 0.22, S * 0.78); x.lineTo(S * 0.78, S * 0.22); x.stroke(); break;
      case '22200': case '22300': walker(0.5, 0.55); x.save(); x.translate(0, S * 0.25); x.scale(1, 0.5); bike(); x.restore(); break;
      case '32130': arrow(0); break;
      case '32800': x.fillRect(S * 0.42, S * 0.35, S * 0.16, S * 0.45); x.fillStyle = RED; x.fillRect(S * 0.25, S * 0.2, S * 0.5, S * 0.15); break;
      case '27200': case '53200': case '53300': txt('P', 0.7); break;
      case '27350': txt('P', 0.55); break;
      case '33150': txt('BUS', 0.3); break;
      case '31500': case '31600': x.fillRect(S * 0.2, S * 0.45, S * 0.25, S * 0.25); x.beginPath(); x.moveTo(S * 0.15, S * 0.47); x.lineTo(S * 0.325, S * 0.3); x.lineTo(S * 0.5, S * 0.47); x.fill(); walker(0.7, 0.6); if (c === '31600') { x.strokeStyle = RED; x.lineWidth = S * 0.06; x.beginPath(); x.moveTo(S * 0.12, S * 0.88); x.lineTo(S * 0.88, S * 0.12); x.stroke(); } break;
      case 'IP8': x.beginPath(); x.ellipse(S / 2, S * 0.68, S * 0.3, S * 0.14, 0, Math.PI, 0); x.fill(); break;
      case '13500': [RED, YEL, '#1a9a3a'].forEach((cc, k) => { x.fillStyle = cc; x.beginPath(); x.arc(S / 2, S * (0.4 + k * 0.14), S * 0.055, 0, 7); x.fill(); }); break;
      case '14100': walker(0.42, 0.75); walker(0.6, 0.6); break;
      case '15100': case '15300': case '15212': txt('✕', 0.4); break;
      case '20300': case '30400': {     // prednosť protiidúcich / pred protiidúcimi: dve opačné šípky
        const mine = c === '20300' ? RED : '#fff', other = c === '20300' ? '#111' : RED;
        const ar = (cx, up, cc, sc) => { x.save(); x.translate(cx * S, S / 2); if (!up) x.rotate(Math.PI); x.scale(sc, sc); x.fillStyle = cc; x.fillRect(-S * 0.035, -S * 0.12, S * 0.07, S * 0.4); x.beginPath(); x.moveTo(-S * 0.11, -S * 0.1); x.lineTo(0, -S * 0.3); x.lineTo(S * 0.11, -S * 0.1); x.fill(); x.restore(); };
        ar(0.62, true, mine, c === '30400' ? 1.1 : 1); ar(0.38, false, other, c === '30400' ? 0.8 : 1); break;
      }
      case '23300': x.fillStyle = col; x.fillRect(S * 0.22, S * 0.38, S * 0.36, S * 0.22); x.fillRect(S * 0.58, S * 0.45, S * 0.16, S * 0.15); [0.32, 0.66].forEach(a => { x.beginPath(); x.arc(a * S, S * 0.63, S * 0.05, 0, 7); x.fill(); }); break;
      case '30100': case '30120': x.fillRect(S * 0.45, S * 0.3, S * 0.1, S * 0.5); x.fillRect(c === '30100' ? S * 0.3 : S * 0.5, S * 0.47, c === '30100' ? S * 0.4 : S * 0.2, S * 0.05); break;
      case 'P12': x.lineWidth = S * 0.06; x.beginPath(); x.moveTo(S * 0.35, S * 0.35); x.lineTo(S * 0.65, S * 0.75); x.moveTo(S * 0.65, S * 0.35); x.lineTo(S * 0.35, S * 0.75); x.stroke(); break;
      case '14200': walker(0.5, 0.7); for (let k = 0; k < 4; k++) x.fillRect(S * (0.3 + k * 0.11), S * 0.74, S * 0.06, S * 0.06); break;
      case '14000': walker(0.5, 0.8); break;
      case '14300': x.save(); x.translate(S * 0.1, S * 0.08); x.scale(0.8, 0.8); bike(); x.restore(); break;
      case '11110': case '11120': x.lineWidth = S * 0.06; x.beginPath(); { const sg = c === '11110' ? -1 : 1; x.moveTo(S * 0.5, S * 0.8); x.bezierCurveTo(S * (0.5 + 0.2 * sg), S * 0.65, S * (0.5 - 0.2 * sg), S * 0.5, S * 0.5, S * 0.38); } x.stroke(); break;
      case '21220': arrow(Math.PI * 0.75); break;
      case '22560': bike(); x.strokeStyle = RED; x.lineWidth = S * 0.07; x.beginPath(); x.moveTo(S * 0.22, S * 0.78); x.lineTo(S * 0.78, S * 0.22); x.stroke(); break;
      case 'IP10': txt(dzTxt || '', 0.45); break;
      case '33052': case '33060': case '33061': case '33066': case '33095': case '33050': {
        x.fillStyle = '#fff'; x.fillRect(S * 0.18, S * 0.18, S * 0.64, S * 0.5); x.fillStyle = '#111';
        if (c === '33052') { x.fillRect(S * 0.36, S * 0.26, S * 0.2, S * 0.36); x.fillStyle = '#fff'; x.fillRect(S * 0.39, S * 0.3, S * 0.14, S * 0.08); x.fillStyle = '#111'; x.fillRect(S * 0.58, S * 0.32, S * 0.04, S * 0.22); }
        else if (c === '33095') { x.fillStyle = RED; x.fillRect(S * 0.44, S * 0.24, S * 0.12, S * 0.38); x.fillRect(S * 0.31, S * 0.37, S * 0.38, S * 0.12); }
        else { x.font = `bold ${S * 0.2}px Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText({ '33060': 'MOTEL', '33061': 'R', '33066': 'i', '33050': 'SOS' }[c] || '', S / 2, S * 0.44); }
        if (dzTxt) { x.fillStyle = '#fff'; let s = S * 0.12; do { x.font = `bold ${s}px Arial`; s -= 1; } while (x.measureText(dzTxt).width > S * 0.76 && s > 8); x.textAlign = 'center'; x.fillText(dzTxt, S / 2, S * 0.8); }
        break;
      }
      case '11200': case '11300': { poly3(x, c === '11200' ? [[0.22, 0.52], [0.78, 0.72], [0.22, 0.72]] : [[0.22, 0.72], [0.78, 0.52], [0.78, 0.72]], S); x.font = `bold ${S * 0.14}px Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText((dzTxt || '') + ' %', S / 2, S * 0.44); break; }
      case '11430': x.lineWidth = S * 0.06; x.beginPath(); x.moveTo(S * 0.38, S * 0.8); x.lineTo(S * 0.38, S * 0.66); x.lineTo(S * 0.44, S * 0.52); x.lineTo(S * 0.44, S * 0.36); x.moveTo(S * 0.62, S * 0.8); x.lineTo(S * 0.62, S * 0.66); x.lineTo(S * 0.56, S * 0.52); x.lineTo(S * 0.56, S * 0.36); x.stroke(); break;
      case '23352': x.fillRect(S * 0.24, S * 0.36, S * 0.34, S * 0.24); x.fillRect(S * 0.6, S * 0.42, S * 0.16, S * 0.18); [0.32, 0.5, 0.68].forEach(a => { x.beginPath(); x.arc(a * S, S * 0.64, S * 0.045, 0, 7); x.fill(); }); break;
      case '40833': case '40838': x.fillStyle = '#fff'; x.fillRect(S * 0.12, S * 0.1, S * 0.05, S * 0.8); x.fillRect(S * 0.83, S * 0.1, S * 0.05, S * 0.8); txt('BUS', 0.22); if (c === '40838') { x.strokeStyle = RED; x.lineWidth = S * 0.06; x.beginPath(); x.moveTo(S * 0.15, S * 0.85); x.lineTo(S * 0.85, S * 0.15); x.stroke(); } break;
      case 'IP5': x.fillRect(S * 0.22, S * 0.15, S * 0.16, S * 0.7); x.fillRect(S * 0.38, S * 0.47, S * 0.24, S * 0.06); x.fillRect(S * 0.6, S * 0.32, S * 0.2, S * 0.34); x.fillStyle = RED; x.fillRect(S * 0.66, S * 0.38, S * 0.08, S * 0.22); break;
      default: txt(dzKind(c) === 'warn' ? '!' : c.replace(/^(\d{3})(\d{2})$/, (m, a, b) => b === '00' ? a : a + '-' + b), dzKind(c) === 'warn' ? 0.42 : 0.2);
    }
  }
  function dzLines(txt, maxCh) {        // rozdelenie nápisu na riadky (čiarky, potom dĺžka)
    const out = [];
    txt.split(/\s*,\s*/).forEach(part => {
      let line = '';
      part.split(/\s+/).forEach(wd => { if (line && (line + ' ' + wd).length > maxCh) { out.push(line); line = wd; } else line = line ? line + ' ' + wd : wd; });
      if (line) out.push(line);
    });
    return out.length ? out : [''];
  }
  function dzFitText(x, t, cx, cy, maxW, size, col) {
    x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = size;
    do { x.font = `bold ${s}px Arial`; s -= 2; } while (x.measureText(t).width > maxW && s > 10);
    x.fillText(t, cx, cy);
  }
  function dzTextMaterial(c, txt, mir) {     // tabuľa alebo šípka s nápisom; mir = šípka smeruje doľava (text ostáva čitateľný)
    const arrow = DZARROW[c], [bg, fg] = arrow || DZTEXT[c];
    const small = /^(355|501|502|508|511)/.test(c);
    const t2 = c === '50800' && txt && !/t$/i.test(txt) ? txt + ' t' : c === '51100' ? 'STOP ' + (txt || '') + (txt && !/m$/i.test(txt) ? ' m' : '') : txt || '';
    const lines = (small ? [t2] : dzLines(t2, 18)).slice(0, 4);
    const w = small ? (c === '35500' ? 0.35 : 0.6) : arrow ? 1.2 : 1.3, h = small ? (c === '35500' ? 0.22 : 0.3) : 0.12 + 0.17 * lines.length;
    const W = 512, H = Math.round(512 * h / w), [cv, x] = cvs(W, H);
    const shape = (inset) => { x.beginPath(); if (arrow) { const P = [[inset, inset], [W * 0.88 - inset * 0.5, inset], [W - inset, H / 2], [W * 0.88 - inset * 0.5, H - inset], [inset, H - inset]].map(([a, b]) => [mir ? W - a : a, b]); P.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); } else x.rect(inset, inset, W - 2 * inset, H - 2 * inset); };
    shape(0); x.fillStyle = bg === '#fff' ? '#111' : '#fff'; x.fill();
    shape(8); x.fillStyle = bg; x.fill();
    const lh = (H - 16) / lines.length;
    lines.forEach((t, i) => dzFitText(x, t, arrow ? (mir ? W * 0.55 : W * 0.45) : W / 2, 8 + lh * (i + 0.5), (arrow ? W * 0.78 : W) - 40, Math.min(lh * 0.72, 90), fg));
    if (c === '30600' || c === '30661' || c === '30800') { x.strokeStyle = RED; x.lineWidth = Math.max(10, H * 0.08); x.beginPath(); x.moveTo(16, H - 12); x.lineTo(W - 16, 12); x.stroke(); }
    return [cv, w, h];
  }
  // oficiálne obrázky značiek: Ministerstvo dopravy SR, voľné dielo, cez Wikimedia Commons (web/dz/zdroje.txt); [šírka, výška] v m
  const DZTL = new THREE.TextureLoader(), DZIMG = { '11010': [0.9, 0.792], '11020': [0.9, 0.792], '11110': [0.9, 0.792], '11120': [0.9, 0.792], '11430': [0.9, 0.792], '11500': [0.9, 0.792], '11600': [0.9, 0.792], '12000': [0.9, 0.792], '12500': [0.9, 0.792], '13200': [0.9, 0.792], '13500': [0.9, 0.792], '14000': [0.9, 0.792], '14100': [0.9, 0.792], '14200': [0.9, 0.792], '14300': [0.9, 0.792], '14500': [0.9, 0.792], '15100': [0.9, 0.792], '15210': [0.4, 1.334], '15211': [0.4, 1.334], '15212': [0.4, 1.334], '15220': [0.4, 1.334], '15221': [0.4, 1.334], '15222': [0.4, 1.334], '15300': [0.8, 1.213], '20100': [0.9, 0.792], '20200': [0.7, 0.7], '20300': [0.7, 0.7], '21030': [0.7, 0.7], '21031': [0.7, 0.7], '21032': [0.7, 0.7], '21110': [0.7, 0.7], '21120': [0.7, 0.7], '21220': [0.7, 0.7], '21300': [0.7, 0.7], '21510': [0.7, 0.7], '21520': [0.7, 0.7], '22000': [0.7, 0.7], '22100': [0.7, 0.7], '22200': [0.7, 0.7], '22300': [0.7, 0.7], '22550': [0.7, 0.7], '22560': [0.7, 0.7], '23000': [0.7, 0.7], '23100': [0.7, 0.7], '23350': [0.7, 0.7], '23352': [0.7, 0.7], '23360': [0.7, 0.7], '25400': [0.7, 0.7], '26400': [0.7, 0.7], '26800': [0.65, 0.65], '26900': [0.65, 0.65], '27000': [0.7, 0.7], '27200': [0.7, 0.7], '27350': [0.6, 0.9], '30100': [0.9, 0.792], '30120': [0.9, 0.792], '30200': [0.7, 0.7], '30300': [0.7, 0.7], '30400': [0.7, 0.7], '31500': [0.9, 0.601], '31600': [0.9, 0.601], '32130': [0.7, 0.7], '32500': [0.7, 0.7], '32600': [0.7, 0.7], '32800': [0.7, 0.7], '33052': [0.7, 0.7], '33060': [0.7, 0.7], '33061': [0.7, 0.7], '33066': [0.7, 0.7], '33095': [0.7, 0.7], '33150': [0.7, 0.7], '40833': [0.7, 0.935], '40838': [0.7, 0.935], '51000': [0.5, 0.5], '70200': [0.25, 1], '70500': [0.5, 0.5] };
  // 510 Priebeh hlavnej cesty podľa križovatky: "51000|270+180/90+0" = hlavné ramená / vedľajšie (stupne na tabuli, 270 = rameno vodiča dole)
  function dz510(spec) {
    const [main, side] = spec.split('/').map(s => (s || '').split('+').filter(Boolean).map(a => +a * Math.PI / 180));
    const S = 512, m = S / 2, R = S * 0.39, [cv, x] = cvs(S, S), end = (a, r) => [m + Math.cos(a) * r, m - Math.sin(a) * r];
    const box = (i, r) => { x.beginPath(); x.moveTo(i + r, i); x.arcTo(S - i, i, S - i, S - i, r); x.arcTo(S - i, S - i, i, S - i, r); x.arcTo(i, S - i, i, i, r); x.arcTo(i, i, S - i, i, r); x.closePath(); };
    box(2, 36); x.fillStyle = '#f2f1ec'; x.fill(); box(16, 26); x.strokeStyle = '#1d1d1b'; x.lineWidth = 11; x.stroke();
    x.strokeStyle = '#1d1d1b'; x.lineCap = 'butt';
    x.lineWidth = S * 0.075; side.forEach(a => { x.beginPath(); x.moveTo(...end(a, S * 0.17)); x.lineTo(...end(a, R)); x.stroke(); });
    if (main.length === 1) { x.lineWidth = S * 0.15; x.beginPath(); x.moveTo(m, m); x.lineTo(...end(main[0], R)); x.stroke(); }
    if (main.length === 2) { x.lineWidth = S * 0.15; x.beginPath(); x.moveTo(...end(main[0], R)); x.arcTo(m, m, ...end(main[1], R), S * 0.17); x.lineTo(...end(main[1], R)); x.stroke(); }
    return cv;
  }
  function dzMaterial(spec) {
    if (DZ.mat[spec]) return DZ.mat[spec];
    const bar = spec.indexOf('|'), c0 = bar < 0 ? spec : spec.slice(0, bar), txt = bar < 0 ? '' : spec.slice(bar + 1);
    const mir = c0.endsWith('<'), c = mir ? c0.slice(0, -1) : c0;          // "36700<" = šípka doľava (len smerové tabule)
    if (c === '51000' && /^[\d+]*\/[\d+]*$|^\d+\+\d+/.test(txt)) {
      const tex = new THREE.CanvasTexture(dz510(txt)); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
      return DZ.mat[spec] = { w: 0.5, h: 0.5, front: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), back: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, color: 0x000000, emissive: 0x8d9094 }) };
    }
    if (DZIMG[c] && (!txt || !/^33/.test(c))) {                 // oficiálny vzor (vyhláška 30/2020) z web/dz/
      if (DZ.mat[c]) return DZ.mat[c];
      const [w, h] = DZIMG[c], tex = DZTL.load(`dz/${c}.png?v=1`); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
      return DZ.mat[c] = { w, h, front: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), back: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, color: 0x000000, emissive: 0x8d9094 }) };
    }
    if (DZTEXT[c] || DZARROW[c]) {
      const [cv, w, h] = dzTextMaterial(c, txt, mir);
      const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
      return DZ.mat[spec] = { w, h, front: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), back: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, color: 0x000000, emissive: 0x8d9094 }) };
    }
    dzTxt = txt;
    const k = dzKind(c), [w, h] = c === '70200' ? [0.25, 1.0] : DZSIZE[k], W = 256, H = Math.round(256 * h / w), [cv, x] = cvs(W, H);
    const S = Math.min(W, H);
    const poly = (p) => { x.beginPath(); p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); };
    if (k === 'chevron') {           // 705 smerovacia tabuľa (červené šípky), 702 smerovacia doska (šikmé pruhy)
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = RED;
      if (c === '70500') for (let i = 0; i < 4; i++) { const x0 = 20 + i * 60; poly([[x0, 8], [x0 + 30, 8], [x0 + 58, H / 2], [x0 + 30, H - 8], [x0, H - 8], [x0 + 28, H / 2]]); x.fill(); }
      else for (let i = -2; i < 8; i++) { poly([[0, i * 60], [W, i * 60 + W * 0.6], [W, i * 60 + W * 0.6 + 30], [0, i * 60 + 30]]); x.fill(); }
    } else if (k === 'rail') {       // 152 návesť pred priecestím: šikmé červené pruhy (počet podľa variantu)
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.strokeStyle = '#111'; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6);
      const n = { '0': 3, '1': 2, '2': 1 }[c[4]] || 1; x.fillStyle = RED;
      for (let i = 0; i < n; i++) { const y0 = H * (0.12 + i * 0.28); poly([[12, y0 + 70], [W - 12, y0], [W - 12, y0 + 50], [12, y0 + 120]]); x.fill(); }
    } else if (k === 'give' || k === 'warn') {
      const down = k === 'give', t = (y) => down ? y : H - y;
      poly([[4, t(6)], [W - 4, t(6)], [W / 2, t(H - 6)]]); x.fillStyle = RED; x.fill();
      poly([[44, t(30)], [W - 44, t(30)], [W / 2, t(H - 50)]]); x.fillStyle = '#fff'; x.fill();
      if (!down) { x.save(); x.translate(W * 0.15, H * 0.22); x.scale(0.7, 0.7); dzSymbol(x, c, S, '#111'); x.restore(); }
    } else if (k === 'stop') {
      const o = []; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; o.push([W / 2 + Math.cos(a) * 124, H / 2 + Math.sin(a) * 124]); }
      poly(o); x.fillStyle = '#fff'; x.fill(); x.save(); x.translate(W / 2, H / 2); x.scale(0.9, 0.9); x.translate(-W / 2, -H / 2); poly(o); x.fillStyle = RED; x.fill(); x.restore();
      x.fillStyle = '#fff'; x.font = 'bold 76px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('STOP', W / 2, H / 2 + 4);
    } else if (k === 'main') {
      poly([[W / 2, 2], [W - 2, H / 2], [W / 2, H - 2], [2, H / 2]]); x.fillStyle = '#fff'; x.fill();
      poly([[W / 2, 40], [W - 40, H / 2], [W / 2, H - 40], [40, H / 2]]); x.fillStyle = YEL; x.fill();
      if (c === '30300') { x.strokeStyle = '#222'; x.lineWidth = 14; x.beginPath(); x.moveTo(60, H - 60); x.lineTo(W - 60, 60); x.stroke(); }
    } else if (k === 'ring' || k === 'blueC') {
      x.beginPath(); x.arc(W / 2, H / 2, 124, 0, 7);
      const num = (t, sz, col) => { x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = sz; do { x.font = `bold ${s}px Arial`; s -= 4; } while (x.measureText(t).width > 170 && s > 20); x.fillText(t, W / 2, H / 2 + 6); };
      const car = (cx, cy, col, sc) => { x.fillStyle = col; x.fillRect(cx - 30 * sc, cy - 6 * sc, 60 * sc, 22 * sc); x.fillRect(cx - 18 * sc, cy - 22 * sc, 36 * sc, 18 * sc); x.fillStyle = '#111'; [-18, 18].forEach(d => { x.beginPath(); x.arc(cx + d * sc, cy + 18 * sc, 8 * sc, 0, 7); x.fill(); }); };
      if (c === '23000') { x.fillStyle = RED; x.fill(); x.fillStyle = '#fff'; x.fillRect(40, H / 2 - 22, W - 80, 44); }
      else if (c === '27000') { x.fillStyle = RED; x.fill(); x.beginPath(); x.arc(W / 2, H / 2, 100, 0, 7); x.fillStyle = BLU; x.fill(); x.strokeStyle = RED; x.lineWidth = 22; x.beginPath(); x.moveTo(W / 2 - 70, H / 2 - 70); x.lineTo(W / 2 + 70, H / 2 + 70); x.moveTo(W / 2 + 70, H / 2 - 70); x.lineTo(W / 2 - 70, H / 2 + 70); x.stroke(); }
      else if (c === '26400') { x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#999'; x.lineWidth = 6; x.stroke(); car(W / 2 - 38, H / 2, '#999', 1); car(W / 2 + 38, H / 2, '#999', 1); x.strokeStyle = '#222'; x.lineWidth = 4; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(W / 2 - 90 + i * 14, H / 2 + 90 + i * 14); x.lineTo(W / 2 + 90 + i * 14, H / 2 - 90 + i * 14); x.stroke(); } }
      else if (c === '26300') { x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#999'; x.lineWidth = 6; x.stroke(); num(txt || '', 110, '#888'); x.strokeStyle = '#222'; x.lineWidth = 4; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(W / 2 - 90 + i * 14, H / 2 + 90 + i * 14); x.lineTo(W / 2 + 90 + i * 14, H / 2 - 90 + i * 14); x.stroke(); } }
      else if (/^(25300|24000|24300|25400|21510|21520|23350|23360)$/.test(c)) {
        x.fillStyle = RED; x.fill(); x.beginPath(); x.arc(W / 2, H / 2, 96, 0, 7); x.fillStyle = '#fff'; x.fill();
        if (c === '25300') num(txt || '', 120, '#111');
        else if (c === '24000') num((txt || '') + ' t', 84, '#111');
        else if (c === '24300') num((txt || '') + ' m', 70, '#111');
        else if (c === '25400') { car(W / 2 - 38, H / 2, RED, 1); car(W / 2 + 38, H / 2, '#111', 1); }
        else if (c === '23350') car(W / 2, H / 2, '#111', 1.6);
        else if (c === '23360') dzSymbol(x, '22000', S, '#111');
        else { dzSymbol(x, c === '21510' ? '21110' : '21120', S, '#111'); x.strokeStyle = RED; x.lineWidth = 18; x.beginPath(); x.moveTo(W / 2 - 70, H / 2 + 70); x.lineTo(W / 2 + 70, H / 2 - 70); x.stroke(); }
      }
      else if (k === 'ring') { x.fillStyle = RED; x.fill(); x.beginPath(); x.arc(W / 2, H / 2, 96, 0, 7); x.fillStyle = '#fff'; x.fill(); if (c !== '23100') dzSymbol(x, c, S, '#111'); if (c === '22550') { x.strokeStyle = RED; x.lineWidth = 16; x.beginPath(); x.moveTo(60, H - 60); x.lineTo(W - 60, 60); x.stroke(); } }
      else { x.fillStyle = '#fff'; x.fill(); x.beginPath(); x.arc(W / 2, H / 2, 116, 0, 7); x.fillStyle = BLU; x.fill(); dzSymbol(x, c, S, '#fff'); }
    } else if (k === 'zone') {
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.strokeStyle = c === '26900' ? '#777' : '#222'; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12);
      x.beginPath(); x.arc(W / 2, H * 0.4, 84, 0, 7); x.fillStyle = c === '26900' ? '#999' : RED; x.fill(); x.beginPath(); x.arc(W / 2, H * 0.4, 64, 0, 7); x.fillStyle = '#fff'; x.fill();
      x.fillStyle = c === '26900' ? '#777' : '#111'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 70px Arial'; x.fillText('30', W / 2, H * 0.41); x.font = 'bold 50px Arial'; x.fillText('ZÓNA', W / 2, H * 0.83);
      if (c === '26900') { x.strokeStyle = '#555'; x.lineWidth = 8; x.beginPath(); x.moveTo(20, H - 20); x.lineTo(W - 20, 20); x.stroke(); }
    } else if (k === 'plate') {
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12);
      x.fillStyle = '#111';
      if (c === '51000') { x.lineWidth = 16; x.beginPath(); x.moveTo(W / 2, H - 14); x.lineTo(W / 2, H / 2); x.lineTo(W * 0.78, 18); x.stroke(); x.lineWidth = 6; x.beginPath(); x.moveTo(W * 0.2, H / 2); x.lineTo(W / 2, H / 2); x.stroke(); }
      else if (c === '50300' || c === '50400') { x.lineWidth = 10; x.beginPath(); x.moveTo(W * 0.2, H / 2); x.lineTo(W * 0.8, H / 2); x.stroke(); arrowPath(x, 1, [[W * 0.85, H / 2], [W * 0.72, H * 0.25], [W * 0.72, H * 0.75]]); }
      else if (c === '50683') { x.fillStyle = BLU; x.fillRect(W / 2 - 40, 22, 80, H - 44); }
      else if (c === '53300') { x.font = 'bold 60px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('€', W / 2, H / 2 + 3); }
      else for (let k2 = 0; k2 < 2; k2++) x.fillRect(W * 0.18, H * (0.34 + k2 * 0.24), W * (k2 ? 0.45 : 0.64), H * 0.1);
    } else if (k === 'okruh') {      // IP1 okruh (zelený pruh), IP2 zmena smeru okruhu (zelená šípka)
      x.fillStyle = '#111'; x.beginPath(); x.roundRect ? x.roundRect(0, 0, W, H, 26) : x.rect(0, 0, W, H); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.roundRect ? x.roundRect(10, 10, W - 20, H - 20, 18) : x.rect(10, 10, W - 20, H - 20); x.fill();
      x.fillStyle = '#00923f';
      if (c === 'IP1') x.fillRect(12, H * 0.38, W - 24, H * 0.24);
      else poly([[14, H / 2], [W * 0.26, H * 0.36], [W - 12, H * 0.36], [W * 0.86, H / 2], [W - 12, H * 0.64], [W * 0.26, H * 0.64]]), x.fill();
    } else if (k === 'arrowplate') { // 364 šípový smerník: biela šípka s nápisom
      poly([[2, 2], [W * 0.88, 2], [W - 2, H / 2], [W * 0.88, H - 2], [2, H - 2]]); x.fillStyle = '#111'; x.fill();
      x.save(); x.translate(W / 2, H / 2); x.scale(0.93, 0.8); x.translate(-W / 2, -H / 2); poly([[2, 2], [W * 0.88, 2], [W - 2, H / 2], [W * 0.88, H - 2], [2, H - 2]]); x.fillStyle = '#fff'; x.fill(); x.restore();
      x.fillStyle = '#111'; x.fillRect(W * 0.12, H * 0.42, W * 0.6, H * 0.16);
    } else if (k === 'green') {      // 371 nepriama návesť na diaľnici
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#00703c'; x.fillRect(8, 8, W - 16, H - 16);
      x.fillStyle = '#fff'; x.fillRect(W * 0.46, H * 0.4, W * 0.08, H * 0.45); arrowPath(x, 1, [[W / 2, H * 0.15], [W * 0.4, H * 0.42], [W * 0.6, H * 0.42]]);
      for (let k2 = 0; k2 < 2; k2++) { x.fillRect(W * 0.1, H * (0.3 + k2 * 0.25), W * 0.25, H * 0.08); x.fillRect(W * 0.65, H * (0.3 + k2 * 0.25), W * 0.25, H * 0.08); }
    } else if (k === 'lanes') {      // 453 radenie do jazdných pruhov: biela tabuľa, čierne šípky; pruhy v k "45300|L+S+SR" (L vľavo, S rovno, R vpravo)
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12);
      const lanes = (/^[LSR]+(\+[LSR]+)*$/.test(txt) ? txt : 'L+S+R').split('+'), n = lanes.length, step = W * 0.69 / Math.max(n, 2);
      x.fillStyle = '#111'; x.lineWidth = n > 3 ? 11 : 15; x.lineCap = 'butt';
      const head = (ex, ey, ux, uy) => { poly([[ex + ux * 32, ey + uy * 32], [ex - uy * 20, ey + ux * 20], [ex + uy * 20, ey - ux * 20]]); x.fill(); };
      lanes.forEach((l, i) => {
        const cx = W / 2 + (i - (n - 1) / 2) * step + (l === 'SR' ? -10 : l === 'SL' ? 10 : 0);
        x.beginPath(); x.moveTo(cx, H - 28); x.lineTo(cx, l.indexOf('S') < 0 ? H * 0.55 : H * 0.28); x.stroke();
        if (l.indexOf('S') >= 0) head(cx, H * 0.28, 0, -1);
        for (const [d, ch] of [[-1, 'L'], [1, 'R']]) if (l.indexOf(ch) >= 0) {
          const ex = cx + d * 24, ey = H * 0.36; x.beginPath(); x.moveTo(cx, H * 0.6); x.quadraticCurveTo(cx, H * 0.44, ex, ey); x.stroke();
          head(ex, ey, d * 0.83, -0.56);
        }
      });
    } else {          // modrá štvorcová (informatívna)
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = BLU; x.fillRect(10, 10, W - 20, H - 20);
      if (c === '32500') { poly([[W / 2, 34], [W - 34, H - 40], [34, H - 40]]); x.fillStyle = '#fff'; x.fill(); x.fillStyle = '#111'; for (let k2 = 0; k2 < 4; k2++) x.fillRect(64 + k2 * 34, H - 74, 18, 26); x.save(); x.translate(W * 0.18, H * 0.06); x.scale(0.64, 0.64); dzSymbol(x, '22000', S, '#111'); x.restore(); }
      else if (c === '32130') { x.fillStyle = '#fff'; x.fillRect(W / 2 - 18, 70, 36, 150); arrowPath(x, 1, [[W / 2, 30], [W / 2 - 56, 90], [W / 2 + 56, 90]]); }
      else dzSymbol(x, c, S, '#fff');
    }
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    return DZ.mat[spec] = {
      w, h,
      front: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.FrontSide }),
      back: new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, color: 0x000000, emissive: 0x8d9094, side: THREE.FrontSide }),
    };
  }
  const DZPOLE = new THREE.CylinderGeometry(0.03, 0.03, 1, 6); DZPOLE.translate(0, 0.5, 0);
  const DZPOLEMAT = new THREE.MeshLambertMaterial({ color: 0x9a9da1 });
  const DZPLANE = new THREE.PlaneGeometry(1, 1);
  function makePost(p) {
    const g = new THREE.Group(); let y = 2.0;
    const items = p.k.map(dzMaterial);
    for (let i = items.length - 1; i >= 0; i--) {             // zdola nahor (p.k je zhora nadol)
      const m = items[i], f = new THREE.Mesh(DZPLANE, m.front), b = new THREE.Mesh(DZPLANE, m.back);
      f.scale.set(m.w, m.h, 1); b.scale.set(m.w, m.h, 1);
      const off = p.lp ? 0.12 : 0;                            // na stĺpe lampy: tabuľa pred stĺpom, bez vlastného stĺpika
      f.position.set(0, y + m.h / 2, off + 0.045); b.position.set(0, y + m.h / 2, off + 0.04); b.rotation.y = Math.PI;
      g.add(f, b); y += m.h + 0.06;
    }
    if (!p.lp) { const pole = new THREE.Mesh(DZPOLE, DZPOLEMAT); pole.scale.y = y - 0.02; g.add(pole); }
    g.rotation.y = Math.atan2(Math.cos(p.a), -Math.sin(p.a));
    return g;
  }
  // značky sa kreslia hromadne: jedna InstancedMesh na materiál; samostatne v scéne je len zrazená značka (hra.js)
  const DZI = new Map(), DZB = new Map(), dzbC = (() => { const c = document.createElement('canvas'); c.width = c.height = 16; return c.getContext('2d', { willReadFrequently: true }); })();
  let dzbT = 0;
  function zadna(m) {
    if (m.userData.zad) return m.userData.zad; const im = m.map && m.map.image; if (!im || !m.emissive || !m.emissive.r || im.complete === false || !im.width) return m; if (vJazde()) return m;   // čítanie obrázka z grafiky stojí 100–400 ms, za jazdy radšej o pár kreslení viac
    if (performance.now() - dzbT > 5) { DZ.viac = true; return m; }
    dzbC.clearRect(0, 0, 16, 16); dzbC.drawImage(im, 0, 0, 16, 16); const d = dzbC.getImageData(0, 0, 16, 16).data; let k = ''; for (let i = 3; i < d.length; i += 4) k += d[i] > 127 ? 1 : 0;
    if (!DZB.has(k)) DZB.set(k, m); return m.userData.zad = DZB.get(k);
  }
  DZ.redraw = () => {
    dzbT = performance.now(); DZ.viac = false;
    const L = new Map();
    DZ.posts.forEach(g => {
      if (!g) return; const solo = g.visible && g.userData.down; if (solo !== !!g.parent) { if (solo) scene.add(g); else scene.remove(g); } if (!g.visible || solo) return;
      if (!g.userData.casti) { g.updateMatrixWorld(true); g.userData.casti = g.children.map(c => [c.material, c.geometry, c.matrixWorld.clone()]); }
      for (const p of g.userData.casti) { const k = zadna(p[0]); let a = L.get(k); if (!a) L.set(k, a = []); a.push(p); }
    });
    DZI.forEach((im, m) => { if (!L.has(m)) im.visible = false; });
    L.forEach((a, m) => {
      let im = DZI.get(m); if (!im || im.userData.cap < a.length) { if (im) { scene.remove(im); im.dispose(); } const cap = Math.max(6, Math.ceil(a.length * 1.5)); im = new THREE.InstancedMesh(a[0][1], m, cap); im.userData.cap = cap; im.frustumCulled = false; im.matrixAutoUpdate = false; DZI.set(m, im); scene.add(im); }
      a.forEach((p, i) => im.setMatrixAt(i, p[2])); im.count = a.length; im.instanceMatrix.needsUpdate = true; im.visible = true;
    });
  };
  function updateSigns(now) {
    if (!DZ.data || now - DZ.last < 500) return; DZ.last = now;
    const on = DZ.on && (showRoad || walk), cx = camera.position.x, cz = camera.position.z, lim = 600 * detail, t0 = performance.now(); let zmena = false;
    for (let i = 0; i < DZ.data.length; i++) {
      const p = DZ.data[i], x = p.x, z = -p.y, near = on && Math.hypot(x - cx, z - cz) < lim;
      let g = DZ.posts[i];
      if (near && !g) { if (performance.now() - t0 > 5) { DZ.last = 0; continue; } const h = heightAt(x, z); if (!Number.isFinite(h)) continue; g = DZ.posts[i] = makePost(p); g.position.set(x, h - 0.05, z); g.visible = false; }   // nové značky po častiach, nech sa mapa neseká
      if (g && g.visible !== near) { g.visible = near; zmena = true; }
    }
    if (zmena || DZ.viac) DZ.redraw();
  }
  $('lDz').addEventListener('change', e => { DZ.on = e.target.checked; DZ.last = 0; });
  // ---- editor semaforov (adresa s ?semafory): poloha, natočenie, typ a ovládané smery -> semafory.json
  const SM = { list: [], sel: -1, mode: '', g: new THREE.Group(), mats: {} };
  scene.add(SM.g);
  function smTex(s) {          // líce návestidla: 3 svetlá (vozidlá) alebo 2 (chodci/cyklisti), so šípkami pre smery
    const key = s.t + (s.s || []).join('') + (s.on === undefined ? '' : s.on); if (SM.mats[key]) return SM.mats[key];
    const n = s.t === 'auto' ? 3 : s.t === 'sipka' ? 1 : 2, W = 64, H = 64 * n + 16, [cv, x] = cvs(W * 2, H * 2); x.scale(2, 2);
    x.fillStyle = '#1b1d1f'; x.fillRect(0, 0, W, H);
    const cols = n === 3 ? ['#e8231f', '#f6b400', '#18c04c'] : n === 1 ? ['#18c04c'] : ['#e8231f', '#18c04c'];
    if (n === 1 && !(s.s || []).length) s = Object.assign({}, s, { s: ['R'] });
    const all = !s.s || s.s.length === 0 || s.s.length === 3;
    cols.forEach((c, i) => {
      const cy = 8 + 64 * i + 32, lit = s.on === undefined ? true : !!((s.on >> i) & 1);     // on = bitová maska svietiacich svetiel (1 červená, 2 oranžová/zelená, 4 zelená)
      x.fillStyle = '#050505'; x.beginPath(); x.arc(W / 2, cy, 26, 0, 7); x.fill();
      x.fillStyle = c; x.globalAlpha = lit ? 1 : 0.18;
      if (s.t === 'auto' && all) { x.beginPath(); x.arc(W / 2, cy, 23, 0, 7); x.fill(); }
      else {
        x.save(); x.translate(W / 2, cy);
        if (s.t === 'chodci') { x.beginPath(); x.arc(0, -14, 5, 0, 7); x.fill(); x.fillRect(-5, -8, 10, 16); x.fillRect(-5, 6, 4, 13); x.fillRect(2, 6, 4, 13); }
        else if (s.t === 'cyklo') { x.lineWidth = 4; x.strokeStyle = c; [-10, 10].forEach(d => { x.beginPath(); x.arc(d, 7, 8, 0, 7); x.stroke(); }); x.beginPath(); x.moveTo(-10, 7); x.lineTo(-2, -8); x.lineTo(10, 7); x.stroke(); }
        else if ((s.s || []).length === 1) { x.save(); x.rotate({ L: -Math.PI / 2, S: 0, R: Math.PI / 2 }[s.s[0]]); x.fillRect(-3, -4, 6, 20); x.beginPath(); x.moveTo(-11, -2); x.lineTo(0, -19); x.lineTo(11, -2); x.fill(); x.restore(); }
        else {          // kombinovaná šípka: spoločná nožička, vetvy so samostatnými hrotmi (ako na skutočnom návestidle)
          const d = s.s || [], S_ = d.includes('S');
          const seg = (x0, y0, x1, y1, head) => {
            const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, hl = 9, hw = 7.5;
            x.lineWidth = 5.5; x.lineCap = 'butt'; x.strokeStyle = c; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1 - (head ? ux * hl * 0.8 : 0), y1 - (head ? uy * hl * 0.8 : 0)); x.stroke();
            if (head) { x.beginPath(); x.moveTo(x1, y1); x.lineTo(x1 - ux * hl - uy * hw, y1 - uy * hl + ux * hw); x.lineTo(x1 - ux * hl + uy * hw, y1 - uy * hl - ux * hw); x.closePath(); x.fill(); }
          };
          const jy = S_ ? 5 : 3;                                           // bod rozvetvenia
          seg(0, 19, 0, jy - 1, false);
          if (S_) seg(0, jy + 1, 0, -20, true);
          if (d.includes('R')) seg(-1, jy + 2, 15, jy - 14, true);
          if (d.includes('L')) seg(1, jy + 2, -15, jy - 14, true);
        }
        x.restore();
      }
      x.globalAlpha = 1;
    });
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
    return SM.mats[key] = { h: 0.3 * n + 0.08, m: new THREE.MeshBasicMaterial({ map: tex }) };
  }
  const SMPOLE = new THREE.MeshLambertMaterial({ color: 0x5b6066 }), SMBOX = new THREE.MeshLambertMaterial({ color: 0x1b1d1f });
  function smBuild(s, i) {
    const g = new THREE.Group(), f = smTex(s), L = s.t === 'auto' ? (s.arm === true ? 4 : +s.arm || 0) : 0, arm = L > 0.2;
    const base = s.v !== undefined && s.v !== '' && isFinite(+s.v) ? +s.v : (arm ? 6.0 - f.h : (s.t === 'auto' || s.t === 'sipka' ? 2.6 : 2.2)), top = base + f.h + (arm ? 0.2 : 0);   // base = spodok svetla nad zemou
    const pole = new THREE.Mesh(DZPOLE, SMPOLE); pole.scale.set(2.5, top, 2.5); g.add(pole);
    const head = new THREE.Group(); head.position.set((arm ? -L : 0) + (+s.b || 0), base + f.h / 2, 0.12);
    if (arm) { const a = new THREE.Mesh(new THREE.BoxGeometry(L + 0.2, 0.12, 0.12), SMPOLE); a.position.set(-L / 2 + 0.05, top - 0.06, 0.12); g.add(a); }
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, f.h, 0.22), SMBOX); head.add(box);
    const face = new THREE.Mesh(DZPLANE, f.m); face.scale.set(0.3, f.h - 0.04, 1); face.position.z = 0.111; head.add(face); g.add(head);
    RY.spoj(g, new Set([face]));
    g.rotation.y = Math.atan2(Math.cos(s.a), -Math.sin(s.a));
    g.userData.face = face; g.userData.i = i; g.userData.on = -1;
    return g;
  }
  function smArrow() {        // ukazovateľ smeru svetla pre vybraný semafor
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true, opacity: .9 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 6), m); b.position.z = 3; g.add(b);
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 12), m); c.rotation.x = Math.PI / 2; c.position.z = 6.6; g.add(c);
    const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.2, 24), m); r.rotation.x = -Math.PI / 2; g.add(r);
    g.renderOrder = 998; g.traverse(o => o.renderOrder = 998); return g;
  }
  SM.arrow = smArrow(); SM.arrow.visible = false; scene.add(SM.arrow);
  function smStore() { try { localStorage.setItem('semafory', JSON.stringify(SM.list)); } catch (e) { } }
  function smRender() {
    while (SM.g.children.length) { const c = SM.g.children[0]; c.traverse(o => { if (o.isMesh && o.geometry !== DZPOLE && o.geometry !== DZPLANE) o.geometry.dispose(); }); SM.g.remove(c); }
    SM.list.forEach((s, i) => { const h = heightAt(s.x, -s.y); const g = smBuild(s, i); g.position.set(s.x, (h === h ? h : 0) + 0.12, -s.y); SM.g.add(g); });
    SM.plan = smPlan(SM.list); SM.ver = (SM.ver || 0) + 1; smTick(true);
    const s = SM.list[SM.sel];
    SM.arrow.visible = !!s && $('sem').style.display === 'block';
    if (s) { const h = heightAt(s.x, -s.y); SM.arrow.position.set(s.x, (h === h ? h : 0) + 0.4, -s.y); SM.arrow.rotation.y = Math.atan2(Math.cos(s.a), -Math.sin(s.a)); }
    $('smN').textContent = `(${SM.list.length} ks)`;
    $('smSel').innerHTML = SM.list.map((s, i) => `<option value="${i}"${i === SM.sel ? ' selected' : ''}>${i + 1}. ${s.n ? s.n.slice(0, 24) + ' · ' : (s.k || '?').slice(0, 26) + ' · '}${{ auto: 'vozidlá', chodci: 'chodci', cyklo: 'cyklisti', sipka: 'zelená šípka' }[s.t]}${s.t === 'auto' || s.t === 'sipka' ? ' ' + (s.s || []).map(d => ({ L: '↰', S: '↑', R: '↱' }[d])).join('') + ((s.arm === true || +s.arm > 0.2) ? ' výl. ' + (s.arm === true ? 4 : +s.arm) + ' m' : '') : ''}${+s.b ? ' bok ' + s.b : ''}</option>`).join('');
    $('smKl').innerHTML = [...new Set(SM.list.map(s => s.k).filter(Boolean))].map(k => `<option value="${k}">`).join('');
    if (s) {
      document.querySelectorAll('input[name=smT]').forEach(r => r.checked = r.value === s.t);
      $('smL').checked = (s.s || []).includes('L'); $('smS').checked = (s.s || []).includes('S'); $('smR').checked = (s.s || []).includes('R');
      $('smArm').value = s.arm === true ? 4 : (+s.arm || 0); $('smB').value = +s.b || 0; $('smV').value = s.v !== undefined ? s.v : ''; $('smP').value = s.p || ''; $('smName').value = s.n || ''; $('smK').value = s.k || ''; $('smRk').value = s.rk || ''; $('smSm').style.opacity = s.t === 'auto' || s.t === 'sipka' ? 1 : .4;
    }
    $('smMode').textContent = SM.mode === 'add' ? 'klikni do mapy…' : SM.mode === 'move' ? 'klikni na nové miesto…' : '';
    $('smAdd').textContent = SM.mode === 'add' ? '✕ Koniec pridávania' : '+ Pridať klikom do mapy';
  }
  function smChange(fn) { const s = SM.list[SM.sel]; if (!s) return; fn(s); smStore(); smRender(); }
  function smPole(i) {           // stĺp = všetky svetlá s rovnakou polohou (vzniknuté cez „Kópia na stĺp“)
    const s = SM.list[i]; return SM.list.map((q, j) => Math.hypot(q.x - s.x, q.y - s.y) < 0.05 ? j : -1).filter(j => j >= 0);
  }
  function smTurn(fn) {          // otočenie vybraného svetla, pri „celý stĺp“ rovnakým uhlom aj ostatných svetiel stĺpa
    const s = SM.list[SM.sel]; if (!s) return; const a0 = s.a; fn(s); const d = s.a - a0;
    if ($('smWhole').checked) { const ids = smPole(SM.sel), c = Math.cos(d), sn = Math.sin(d);
      ids.forEach(j => { if (j === SM.sel) return; const q = SM.list[j], ox = q.x - s.x, oy = q.y - s.y;
        q.a += d; q.x = Math.round((s.x + ox * c - oy * sn) * 100) / 100; q.y = Math.round((s.y + ox * sn + oy * c) * 100) / 100; }); }
    smStore(); smRender();
  }
  const smFaceCam = (s) => { s.a = Math.atan2(-camera.position.z - s.y, camera.position.x - s.x); };
  function smClick(p) {
    const x = Math.round(p.x * 100) / 100, y = Math.round(-p.z * 100) / 100;
    if (SM.mode === 'add') {
      const t = document.querySelector('input[name=smT]:checked').value;
      const s = { k: $('smK').value.trim(), t, s: t === 'auto' ? ['L', 'S', 'R'].filter(d => $('sm' + d).checked) : t === 'sipka' ? [$('smL').checked && !$('smR').checked ? 'L' : 'R'] : [], arm: t === 'auto' ? (+$('smArm').value || 0) : 0, x, y, a: 0 };
      smFaceCam(s); SM.list.push(s); SM.sel = SM.list.length - 1;
    } else if (SM.mode === 'move') {
      const s = SM.list[SM.sel];
      if (s) { const ids = $('smWhole').checked || SM.moveIds ? (SM.moveIds || smPole(SM.sel)) : [SM.sel]; const dx = x - s.x, dy = y - s.y; ids.forEach(i => { const q = SM.list[i]; q.x = Math.round((q.x + dx) * 100) / 100; q.y = Math.round((q.y + dy) * 100) / 100; }); }
      SM.mode = ''; SM.moveIds = null;
    }
    smStore(); smRender();
  }
  // ostré mestské ortofoto (10 cm, dlaždice zoom 20) pod editorom: lokálne x,y -> pixel Web Mercator (polynóm 3. st., chyba < 0,001 px)
  const ORT = { mesh: null, c: null, gen: 0 }, OZ = 20, OURL = 'https://tiles.arcgis.com/tiles/z9muuypGqZUVpznM/arcgis/rest/services/OrtoV1/MapServer/tile/';
  const OCX = [149552015.81073013, 10158.032751357652, -566.3555903490648, 0.09984215852341549, 1.80433720943563, -0.09984237816161112, -0.00010853923413378652, 2.841749983417685e-05, 0.00032562735896135564, -9.475243132328615e-06];
  const OCY = [92283932.61304036, -568.0041102606862, -10187.60022996092, 0.9048113924572903, -0.1996731928639548, -0.8994800625594834, 9.45047395362053e-06, 0.00032563934556151253, -2.8306403486055842e-05, -0.0001083135138628677];
  function merc(x, y) { const u = (x - 820) / 1000, v = (y + 1700) / 1000, t = [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v]; let a = 0, b = 0; for (let k = 0; k < 10; k++) { a += OCX[k] * t[k]; b += OCY[k] * t[k]; } return [a, b]; }
  function ortUpdate(force) {
    const on = SM.mode === 'add' || SM.mode === 'move' || $('sem').style.display === 'block' || !!window.__orto;   // ostré ortofoto pri otvorenom paneli Semafory
    const mesto = window.__ortoMesto !== false;   // false = namiesto mestského 10 cm ostáva štátna ortofotomozaika (ÚGKK) pod editorom
    if (ORT.mesh) { ORT.mesh.visible = on; ORT.mesh.material.depthTest = !window.__ortoTop; }
    const hideRoads = on && !mesto && !window.__ortoOba;   // režim ÚGKK v editore: cesty z 3D modelu skryť (prekrývajú štátne ortofoto)
    if (hideRoads !== ORT_HIDE_ROADS) { ORT_HIDE_ROADS = hideRoads; tiles.forEach(t => { if (t.obj) showParts(t.obj); }); }
    if (!on) return;   // v editore zhora je ortofoto nad cestami, strechami aj hrubým terénom
    const cx = controls.target.x, cy = -controls.target.z;
    const hc = heightAt(cx, -cy);
    if (!force && ORT.c && Math.hypot(cx - ORT.c[0], cy - ORT.c[1]) < 50 && !(Math.abs(hc - ORT.h) > 0.5)) return;   // prestavať aj po donačítaní presnejšieho terénu
    ORT.c = [cx, cy]; ORT.h = hc; const gen = ++ORT.gen, R = 110, S = 2, n = R * 2 / S + 1;
    const cs = [[-R, -R], [R, -R], [-R, R], [R, R]].map(([a, b]) => merc(cx + a, cy + b));
    const tx0 = Math.floor(Math.min(...cs.map(c => c[0])) / 256), tx1 = Math.floor(Math.max(...cs.map(c => c[0])) / 256);
    const ty0 = Math.floor(Math.min(...cs.map(c => c[1])) / 256), ty1 = Math.floor(Math.max(...cs.map(c => c[1])) / 256);
    const W = (tx1 - tx0 + 1) * 256, H = (ty1 - ty0 + 1) * 256, [cv, x] = cvs(W, H); if (!window.__ortoOba) { x.fillStyle = '#777'; x.fillRect(0, 0, W, H); }
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = maxA;
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j, X = cx - R + j * S, Y = cy - R + i * S, h = heightAt(X, -Y), [px, py] = merc(X, Y);
      pos[3 * k] = X; pos[3 * k + 1] = (h === h ? h : controls.target.y) + 0.3; pos[3 * k + 2] = -Y;
      uv[2 * k] = (px - tx0 * 256) / W; uv[2 * k + 1] = 1 - (py - ty0 * 256) / H;
      if (i < n - 1 && j < n - 1) idx.push(k, k + 1, k + n, k + 1, k + n + 1, k + n);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    if (ORT.mesh) { scene.remove(ORT.mesh); ORT.mesh.geometry.dispose(); ORT.mesh.material.map.dispose(); ORT.mesh.material.dispose(); }
    ORT.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10, depthTest: !window.__ortoTop, transparent: !!window.__ortoOba }));
    ORT.mesh.renderOrder = window.__ortoOba ? 50 : 5; scene.add(ORT.mesh);
    if (window.__ortoOba) {   // režim čiar: obe fotky naraz v pamäti, prepína ich window.__ortoZloz() bez sťahovania (__ortoUgkk = len ÚGKK, inak mesto a pod ním ÚGKK)
      const [mc, mx] = cvs(W, H); let ui = null, cas = 0;
      const zloz = window.__ortoZloz = () => { cas = 0; if (gen !== ORT.gen) return; x.clearRect(0, 0, W, H); if (ui) x.drawImage(ui, 0, 0, W, H); if (!window.__ortoUgkk) x.drawImage(mc, 0, 0); tex.needsUpdate = true; }, neskor = () => { if (!cas) cas = setTimeout(zloz, 80); };
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (gen === ORT.gen) { mx.drawImage(im, (tx - tx0) * 256, (ty - ty0) * 256); neskor(); } }; im.src = OURL + OZ + '/' + ty + '/' + tx; }
      const bb = `BBOX=${tx0 * 256 * RES20 - MERC0},${MERC0 - (ty1 + 1) * 256 * RES20},${(tx1 + 1) * 256 * RES20 - MERC0},${MERC0 - ty0 * 256 * RES20}&WIDTH=${W}&HEIGHT=${H}`; window.__ortoStavU = 'nacitava';
      getImg(`${ZWMS}&${bb}`, true).catch(() => null).then(img => { if (gen !== ORT.gen) return; ui = img; window.__ortoStavU = img ? 'ok' : 'chyba'; zloz(); if (window.__ortoHlas) window.__ortoHlas(); });
      return;
    }
    if (mesto) for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => { if (gen !== ORT.gen) return; x.drawImage(im, (tx - tx0) * 256, (ty - ty0) * 256); tex.needsUpdate = true; };
      im.src = OURL + OZ + '/' + ty + '/' + tx;
    }
    if (!mesto) {   // štátna ortofotomozaika ÚGKK (ZBGIS WMS) pre rovnaký výrez - svetlá aj v nočnom režime (materiál bez tieňovania)
      const bb = `BBOX=${tx0 * 256 * RES20 - MERC0},${MERC0 - (ty1 + 1) * 256 * RES20},${(tx1 + 1) * 256 * RES20 - MERC0},${MERC0 - ty0 * 256 * RES20}&WIDTH=${W}&HEIGHT=${H}`;
      getImg(`${ZWMS}&${bb}`, true).then(img => { if (img && gen === ORT.gen) { x.drawImage(img, 0, 0, W, H); tex.needsUpdate = true; } });
    }
  }
  // ---- riadenie: fázy podľa geometrie (osi príjazdov), štandardné medzičasy; čas = hodiny prehliadača (aj zrýchlené)
  const SMT = { ra: 2, am: 3, ar: 1, gMain: 32, gSide: 22, gLeft: 10, pedClr: 6, night: [23, 5] };
  function smPlan(list) {
    const J = {};
    list.forEach((s, i) => { (J[s.k || '?'] = J[s.k || '?'] || []).push(i); });
    const plan = {};
    for (const k in J) {
      const ids = J[k], veh = ids.filter(i => list[i].t === 'auto'), ped = ids.filter(i => list[i].t === 'chodci' || list[i].t === 'cyklo');
      const sip = ids.filter(i => list[i].t === 'sipka');
      const trav = i => Math.atan2(-Math.sin(list[i].a), -Math.cos(list[i].a));          // smer jazdy k návestidlu
      const axes = [];                                                                       // osi (smer mod 180°)
      veh.forEach(i => { const th = ((trav(i) % Math.PI) + Math.PI) % Math.PI; let ax = axes.find(a => { const d = Math.abs(th - a.th); return Math.min(d, Math.PI - d) < 0.55; }); if (!ax) axes.push(ax = { th, n: [], left: [] }); const sd = list[i].s || []; (sd.length === 1 && sd[0] === 'L' ? ax.left : ax.n).push(i); });
      axes.sort((a, b) => (b.n.length + b.left.length) - (a.n.length + a.left.length));
      const phases = [];
      axes.forEach((ax, q) => {
        const g = q === 0 ? SMT.gMain : SMT.gSide, all = ax.n.concat(ax.left);
        const side = i => Math.cos(trav(i) - ax.th) > 0 ? 0 : 1;                           // ktorý z dvoch protismerov osi
        const hasL = d => all.some(i => side(i) === d && (list[i].s || []).includes('L') && (list[i].s || []).length > 1);   // ľavé spolu s rovno (bez vlastnej šípky)
        const hasS = d => all.some(i => side(i) === d && (list[i].s || []).includes('S'));
        if ((hasL(0) && hasS(1)) || (hasL(1) && hasS(0))) {                                // kolízia ľavé × protismer rovno -> každý protismer samostatne
          const grp = ax.th;
          [0, 1].forEach(d => { const v = all.filter(i => side(i) === d); if (v.length) phases.push({ g: Math.round(g * 0.75), veh: v, ped: [], th: ax.th, grp }); });
        } else {
          if (ax.n.length) phases.push({ g, veh: ax.n, ped: [], th: ax.th, grp: ax.th });
          if (ax.left.length) phases.push({ g: SMT.gLeft, veh: ax.left, ped: [], th: null });
        }
      });
      const cw = ids.some(i => list[i].rk === 'cw');
      if (cw) {                                                                              // každý príjazd samostatne, dookola v smere hodinových ručičiek
        phases.length = 0; const ap = [];
        veh.forEach(i => { const f = trav(i) + Math.PI; let a = ap.find(q => Math.cos(q.f - f) > 0.9); if (!a) ap.push(a = { f, v: [] }); a.v.push(i); });
        const nf = f => ((f % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        ap.sort((a, b) => nf(b.f) - nf(a.f)).forEach(a => phases.push({ g: 20, veh: a.v, ped: [], th: a.f, grp: a.f, arm: a.f }));
      }
      if (!phases.length && ped.length) phases.push({ g: SMT.gSide, veh: [], ped: [], th: null });
      let t = 0; phases.forEach(p => { p.t0 = t + SMT.ra; p.t1 = p.t0 + p.g; t = p.t1 + SMT.am + SMT.ar; });
      // chodci: prechod cez rameno križovatky; zelená len vo fázach bez kolíznych prúdov
      // (vozidlá vchádzajúce z ramena = vždy kolízia; odbočujúce do ramena = kolízia pri šípke, pri plnom svetle dávajú prednosť chodcom)
      const cx = ids.reduce((q, i) => q + list[i].x, 0) / ids.length, cy = ids.reduce((q, i) => q + list[i].y, 0) / ids.length;
      const arms = []; veh.forEach(i => { const f = trav(i) + Math.PI; if (!arms.some(a => Math.cos(a - f) > 0.85)) arms.push(f); });
      const TURN = { L: Math.PI / 2, S: 0, R: -Math.PI / 2 }, pw = [];
      ped.forEach(i => {
        const w = trav(i), pa = Math.atan2(list[i].y - cy, list[i].x - cx); let arm = null, bc = -2;
        arms.forEach(f => { if (Math.abs(Math.cos(w - f)) < 0.5 && Math.cos(f - pa) > bc) { bc = Math.cos(f - pa); arm = f; } });
        const hard = v => { const d = list[v].s || [];
          return Math.cos(trav(v) + Math.PI - arm) > 0.8 || (d.includes('S') && Math.cos(trav(v) - arm) > 0.8); };   // vchádza z ramena / ide rovno cez prechod
        const arw = v => { const d = list[v].s || []; return d.length < 3 && d.some(m => m !== 'S' && Math.cos(trav(v) + TURN[m] - arm) > 0.8); };  // šípka do ramena
        const ok = phases.map(p => arm === null || (cw ? Math.cos(p.arm + Math.PI / 2 - arm) > 0.8 : !p.veh.some(v => hard(v) || arw(v))));
        if (!cw && arm !== null && !ok.some(Boolean)) {                                     // žiadna voľná fáza: chodci na začiatku fázy, šípky do ich ramena štartujú neskôr
          let fb = null; phases.forEach(p => { if (!p.veh.some(hard) && (!fb || p.g > fb.g)) fb = p; });
          if (fb) { const pe = fb.t0 + Math.max(7, Math.round(fb.g * 0.35)); fb.d = fb.d || {};
            fb.veh.filter(arw).forEach(v => { fb.d[v] = Math.max(fb.d[v] || 0, pe + SMT.pedClr); });
            fb.ped.push(i); pw.push({ i, arm, t0: fb.t0, t1: pe }); return; }
        }
        let best = null;                                                                     // najdlhší súvislý úsek povolených fáz
        for (let a = 0; a < phases.length; a++) { if (!ok[a]) continue; let b = a; while (b + 1 < phases.length && ok[b + 1]) b++;
          const len = phases[b].t1 - phases[a].t0; if (!best || len > best.len) best = { a, b, len }; a = b; }
        if (!best) { pw.push({ i, arm, t0: -1, t1: -1 }); return; }
        phases[best.a].ped.push(i);
        pw.push({ i, arm, t0: phases[best.a].t0, t1: Math.max(phases[best.a].t0 + 5, phases[best.b].t1 - SMT.pedClr) });
      });
      const miss = pw.filter(w => w.t0 < 0);                                                // chodci bez voľnej fázy -> samostatná fáza pre chodcov (autá všetky červené)
      if (miss.length) { const t0 = t + 1, t1 = t0 + 12; miss.forEach(w => { w.t0 = t0; w.t1 = t1; }); t = t1 + SMT.pedClr; }
      // doplnková zelená šípka: svieti, keď má hlavné návestidlo toho istého príjazdu červenú a chodci na cieľovom ramene nemajú zelenú
      const sp = sip.map(i => {
        const s = list[i], dir = (s.s || [])[0] === 'L' ? 'L' : 'R', tgt = trav(i) + TURN[dir];
        const main = veh.filter(v => Math.cos(trav(v) - trav(i)) > 0.9 && Math.hypot(list[v].x - s.x, list[v].y - s.y) < 25);
        const peds = pw.filter(w => w.arm !== null && (Math.cos(w.arm - tgt) > 0.8 || Math.cos(w.arm - trav(i) - Math.PI) > 0.8)).map(w => w.i);   // chodci na cieľovom aj vlastnom ramene
        const conf = veh.filter(v => !main.includes(v) && (list[v].s || []).some(m => Math.cos(trav(v) + TURN[m] - tgt) > 0.8));   // iné prúdy smerujúce do cieľového ramena
        const wp = cw && phases.find(p => Math.cos(p.arm - (trav(i) + Math.PI) - Math.PI / 2) > 0.8);   // dookola: šípka len počas zelenej príjazdu sprava
        return { i, main, peds, conf, win: wp ? [wp.t0, wp.t1] : null };
      });
      let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 997;
      plan[k] = { phases, pw, sp, cyc: t, off: h % Math.max(1, t) };
    }
    return plan;
  }
  function smState(now, k) {                      // vráti mapu index -> bitová maska
    const P = SM.plan && SM.plan[k], out = {}; if (!P || !P.cyc) return out;
    const c = busClock(), hr = c.getHours(), sec = c.getHours() * 3600 + c.getMinutes() * 60 + c.getSeconds() + c.getMilliseconds() / 1000;
    const night = hr >= SMT.night[0] || hr < SMT.night[1];
    P.phases.forEach(p => {
      p.veh.forEach(i => { if (night) { out[i] = (Math.floor(sec) % 2) ? 2 : 0; return; } const tt = ((sec + P.off) % P.cyc + P.cyc) % P.cyc, t0 = (p.d && p.d[i]) || p.t0;
        out[i] = tt >= t0 - SMT.ra && tt < t0 ? 3 : tt >= t0 && tt < p.t1 ? 4 : tt >= p.t1 && tt < p.t1 + SMT.am ? 2 : 1; });
    });
    const tt = ((sec + P.off) % P.cyc + P.cyc) % P.cyc;
    (P.pw || []).forEach(w => { out[w.i] = night ? 0 : tt >= w.t0 && tt < w.t1 ? 2 : 1; });
    (P.sp || []).forEach(a => { out[a.i] = !night && (!a.win || (tt >= a.win[0] && tt < a.win[1])) && a.main.length && a.main.every(v => out[v] === 1) && (a.conf || []).every(v => out[v] === 1) && !a.peds.some(p => out[p] === 2) ? 1 : 0; });
    return out;
  }
  function smTick(force) {
    if (!SM.plan) return; SM.g.visible = SM.ed || showRoad || walk;
    const st = {}; for (const k in SM.plan) Object.assign(st, smState(0, k));
    SM.g.children.forEach(g => { const i = g.userData.i, s = SM.list[i]; if (!s) return; g.visible = SM.ed || Math.hypot(g.position.x - camera.position.x, g.position.y - camera.position.y, g.position.z - camera.position.z) < 700 * detail; const on = st[i] === undefined ? 1 : st[i];
      if (!force && g.userData.on === on) return; g.userData.on = on; g.userData.face.material = smTex(Object.assign({}, s, { on })).m; });
    if (SM.ed && $('sem').style.display === 'block') {
      const P = SM.plan, lines = [], c = busClock(), sec = c.getHours() * 3600 + c.getMinutes() * 60 + c.getSeconds();
      for (const k in P) { const Q = P[k]; if (!Q.cyc) continue; const tt = ((sec + Q.off) % Q.cyc + Q.cyc) % Q.cyc; let f = Q.phases.findIndex(p => tt < p.t1 + SMT.am + SMT.ar);
        lines.push(`${k}: ${Q.phases.length} fázy, cyklus ${Math.round(Q.cyc)} s (teraz fáza ${f + 1})`); }
      $('smPlan').textContent = lines.join(' · ') || '–';
    }
  }
  async function smInit() {
    const ed = /semafor/i.test(location.search); SM.ed = ed;
    let saved = null, pub = null, pubTxt = '';
    try { const r = await fetch('semafory.json?v=' + Date.now()); if (r.ok) { pubTxt = await r.text(); pub = JSON.parse(pubTxt); } } catch (e) { }
    if (ed) try {                                  // lokálna kópia len ak vychádza z aktuálne publikovanej verzie; inak publikovaná (lokálna ide do zálohy)
      const loc = localStorage.getItem('semafory'), base = localStorage.getItem('semafory_base');
      if (loc && (!pub || base === pubTxt)) saved = JSON.parse(loc);
      else { if (loc && loc !== pubTxt) localStorage.setItem('semafory_zaloha', loc); if (pub) { localStorage.setItem('semafory', pubTxt); localStorage.setItem('semafory_base', pubTxt); } }
    } catch (e) { }
    if (!saved) saved = pub;
    SM.list = saved || []; SM.sel = SM.list.length ? 0 : -1;
    setInterval(() => smTick(false), 200);
    if (!ed) { smRender(); return; }
    $('btnSem').style.display = 'block';
    $('btnSem').onclick = () => { const e = $('sem'); e.style.display = e.style.display === 'block' ? 'none' : 'block'; if (e.style.display !== 'block') SM.mode = ''; smRender(); };
    const smMin = v => { $('smBody').style.display = v ? 'none' : ''; $('smMin').textContent = v ? '▴ rozbaliť' : '▾ zbaliť'; };
    $('smMin').onclick = () => smMin($('smBody').style.display !== 'none');
    const narrow = () => innerWidth < 800;
    $('smAdd').onclick = () => { SM.mode = SM.mode === 'add' ? '' : 'add'; if (SM.mode && narrow()) smMin(true); smRender(); ortUpdate(); };
    $('smMove').onclick = () => { if (SM.sel >= 0) { SM.mode = 'move'; if (narrow()) smMin(true); smRender(); ortUpdate(); } };
    setInterval(ortUpdate, 700);
    $('smSel').onchange = e => { SM.sel = +e.target.value; smRender(); };
    $('smGo').onclick = () => { const s = SM.list[SM.sel]; if (!s) return; if (window.__gps && window.__gps.look) window.__gps.look(s.x, s.y); const h = heightAt(s.x, -s.y) || 0; const dx = Math.cos(s.a), dy = Math.sin(s.a); controls.target.set(s.x, h, -s.y); camera.position.set(s.x + dx * 25, h + 18, -(s.y + dy * 25)); controls.update(); };
    document.querySelectorAll('input[name=smT]').forEach(r => r.onchange = () => smChange(s => { s.t = r.value; if (s.t === 'sipka') { s.s = [(s.s || []).includes('L') && !(s.s || []).includes('R') ? 'L' : 'R']; s.arm = 0; } else if (s.t !== 'auto') { s.s = []; s.arm = 0; } else if (!s.s || !s.s.length) s.s = ['S']; }));
    ['L', 'S', 'R'].forEach(d => $('sm' + d).onchange = () => smChange(s => { if (s.t === 'auto') s.s = ['L', 'S', 'R'].filter(q => $('sm' + q).checked); else if (s.t === 'sipka') s.s = [d === 'L' ? 'L' : 'R']; }));
    $('smArm').onchange = () => smChange(s => { s.arm = s.t === 'auto' ? Math.max(0, +$('smArm').value || 0) : 0; });
    $('smP').onchange = () => smChange(s => { s.p = $('smP').value; });
    $('smV').onchange = () => smChange(s => { const v = $('smV').value.trim().replace(',', '.'); if (v === '' || !isFinite(+v)) delete s.v; else s.v = Math.max(0, Math.round(+v * 100) / 100); });
    $('smB').onchange = () => smChange(s => { s.b = Math.round((+$('smB').value || 0) * 100) / 100; if (!s.b) delete s.b; });
    $('smRk').onchange = () => { const s = SM.list[SM.sel]; if (!s) return; const k = s.k || '', v = $('smRk').value; SM.list.forEach(q => { if ((q.k || '') === k) { if (v) q.rk = v; else delete q.rk; } }); smStore(); smRender(); };
    $('smK').onchange = () => smChange(s => { s.k = $('smK').value.trim(); });
    document.querySelectorAll('#sem [data-r]').forEach(b => b.onclick = () => smTurn(s => { s.a += (+b.dataset.r) * Math.PI / 180; }));
    $('smFace').onclick = () => smTurn(smFaceCam);
    $('smName').onchange = () => smChange(s => { const v = $('smName').value.trim(); if (v) s.n = v; else delete s.n; });
    $('smRenK').onclick = () => { const s = SM.list[SM.sel]; if (!s) return; const old = s.k || ''; const v = prompt(`Nový názov križovatky „${old || '?'}“ (premenuje všetky jej svetlá):`, old); if (v === null) return;
      SM.list.forEach(q => { if ((q.k || '') === old) q.k = v.trim(); }); smStore(); smRender(); };
    $('smDupPole').onclick = () => { if (SM.sel < 0) return; const ids = smPole(SM.sel), n0 = SM.list.length;
      ids.forEach(i => SM.list.push(JSON.parse(JSON.stringify(SM.list[i]))));
      SM.sel = n0 + ids.indexOf(SM.sel); SM.moveIds = ids.map((_, j) => n0 + j); SM.mode = 'move'; $('smWhole').checked = true; if (innerWidth < 800) smMin(true);
      smStore(); smRender(); ortUpdate(); };
    $('smDel').onclick = () => { if (SM.sel < 0 || !confirm('Zmazať vybraný semafor?')) return; SM.list.splice(SM.sel, 1); SM.sel = Math.min(SM.sel, SM.list.length - 1); smStore(); smRender(); };
    $('smDup').onclick = () => { const s = SM.list[SM.sel]; if (!s) return; SM.list.push(Object.assign({}, s, { s: [...(s.s || [])] })); SM.sel = SM.list.length - 1; smStore(); smRender(); };
    const out = () => JSON.stringify(SM.list.map(s => Object.assign({}, s, { a: Math.round(s.a * 1000) / 1000 })));
    $('smCopy').onclick = () => { const t = $('smTxt'); t.style.display = 'block'; t.value = out(); t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { } };
    $('smSave').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out()], { type: 'application/json' })); a.download = 'semafory.json'; a.click(); };
    $('smLoad').onclick = () => {
      const t = $('smTxt'); if (t.style.display !== 'block' || !t.value.trim()) { t.style.display = 'block'; t.value = ''; t.placeholder = 'vlož obsah semafory.json a stlač znova „Vložiť text“'; t.focus(); return; }
      try { const d = JSON.parse(t.value); if (!Array.isArray(d)) throw 0; if (!confirm(`Nahradiť ${SM.list.length} semaforov ${d.length} načítanými?`)) return; SM.list = d; SM.sel = d.length ? 0 : -1; smStore(); smRender(); } catch (e) { alert('Neplatný text'); }
    };
    // klik do mapy (bez ťahania) pri pridávaní/presúvaní; klik na semafor ho vyberie
    let down = null;
    $('sem').classList.add('edpanel');
    window.__app.smGps = {
      nearest: p => {
        let best = -1, bd = Infinity; SM.list.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; best = i; } });
        if (best < 0) return; SM.sel = best; $('sem').style.display = 'block'; smRender(); ortUpdate(); window.__gps.say(`semafor ${best + 1} · ${Math.round(bd)} m`);
      },
      moveHere: p => {
        const s = SM.list[SM.sel]; if (!s) return window.__gps.say('Najprv vyber semafor.');
        const dx = p.x - s.x, dy = p.y - s.y;
        if (!confirm(`Presunúť celý stĺp na tvoju polohu? Posun ${Math.hypot(dx, dy).toFixed(1)} m, presnosť polohy ±${Math.round(p.acc)} m.`)) return;
        smPole(SM.sel).forEach(i => { const q = SM.list[i]; q.x = Math.round((q.x + dx) * 100) / 100; q.y = Math.round((q.y + dy) * 100) / 100; }); smStore(); smRender();
      },
      face: h => { if (!SM.list[SM.sel]) return window.__gps.say('Najprv vyber semafor.'); smTurn(s => { s.a = h + Math.PI; }); window.__gps.say('Líce otočené oproti mobilu – mier mobilom na semafor.'); },
      data: () => ({ name: 'semafory.json', text: out() })
    };
    canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', e => {
      if (!down || $('sem').style.display !== 'block') return; const d = down; down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 500) return;
      if (SM.mode) { const p = pick(e); if (p) smClick(p); return; }
      const r = canvas.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
      const hit = rc.intersectObjects(SM.g.children, true)[0];
      if (hit) { let o = hit.object; while (o && o.userData.i === undefined) o = o.parent; if (o) { SM.sel = o.userData.i; smRender(); } }
    });
    setInterval(() => { SM.g.children.forEach(g => { const s = SM.list[g.userData.i]; if (!s) return; const h = heightAt(s.x, -s.y); if (h === h) g.position.y = h + 0.12; }); const s = SM.list[SM.sel]; if (s) { const h = heightAt(s.x, -s.y); if (h === h) SM.arrow.position.y = h + 0.4; } }, 2000);   // dorovnanie výšky po načítaní detailného terénu
    smRender();
  }
  // predná rovina podľa výšky nad terénom: z výšky je hĺbka presnejšia, cesty a nálepky neblikajú (najmä na mobile)
  function hlbka() {
    const h = heightAt(camera.position.x, camera.position.z), n = h === h ? Math.max(0.5, Math.min(60, (camera.position.y - h) * 0.04)) : 0.5;
    if (n < camera.near * 0.85 || n > camera.near * 1.2 || (n === 0.5 && camera.near !== 0.5)) { camera.near = n; camera.updateProjectionMatrix(); }
  }
  let last = performance.now(), INFO = null;
  function loop(now) {
    requestAnimationFrame(loop); const dtR = Math.min(0.5, Math.max(0, (now - last) / 1000)), dt = Math.min(0.05, dtR); last = now;
    if (CAR.on) CAR.step(dtR);
    else if (walk) {
      let sp = (keys.ShiftLeft || keys.ShiftRight ? 12 : 3.5) * dt; let f = 0, s = 0;
      if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1; if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
      if (jid !== null) { const m = Math.hypot(jv.x, jv.y); if (m > 0.15) { f = -jv.y; s = jv.x; sp = (3.5 + 8.5 * Math.max(0, (m - 0.75) / 0.25)) * dt; } }   // joystick: okraj = beh
      if (f || s) { const nx = camera.position.x + (-Math.sin(yaw) * f + Math.cos(yaw) * s) * sp, nz = camera.position.z + (-Math.cos(yaw) * f - Math.sin(yaw) * s) * sp, h = heightAt(nx, nz); if (h === h && PJ.step(camera.position.x, camera.position.z, camera.position.y - EYE, nx, nz)) { camera.position.x = nx; camera.position.z = nz; } }
      const fy = camera.position.y - EYE, wy = window.__hra && showRoad ? window.__hra.walkY(camera.position.x, camera.position.z, fy) : NaN, gy = wy === wy ? wy : groundAt(camera.position.x, camera.position.z, fy); if (gy === gy) camera.position.y += ((gy + EYE) - camera.position.y) * Math.min(1, dt * 12);
    } else { stepAnim(now); stepInertia(dt); controls.update(); updateHud(now); }
    updateNight(dt); update(now); RY.obnov(tiles, camera.position, now); updateBuses(); if (INFO) INFO.krok(); updateSigns(now);
    novaSnimka();
    if (window.__beforeRender) window.__beforeRender(dt, now);   // ?realita: obloha, počasie, render do textúry
    VODA.krok(now, scene, renderer); hlbka(); renderer.render(scene, camera);
    window.__renderNow = () => renderer.render(scene, camera);
    if (window.__afterRender) window.__afterRender();   // editor: lupa čerpá z práve vykresleného plátna
  }
  (async function init() {
    try {
      IDX = await (await fetch('index.json')).json(); try { DETAILY = await (await fetch('detaily.json?v=' + Date.now())).json(); DETAILY.zem = DETAILY.zem || {}; window.DETAILY = DETAILY; SV.hotove(DETAILY.ao); } catch (e) { console.warn('detaily', e); } try { ORTHO_ROOF = new Set(await (await fetch('omask.json?v=' + GLB_VER)).json()); } catch (e) { } HX = (IDX.C - 1) / 2; HY = (IDX.R - 1) / 2; ZR = IDX.ZMAX - IDX.ZMIN; T = IDX.T;
      IDX.tiles.forEach(i => tiles.set(i.name, Object.assign({}, i, { lod: -1, heights: [null, null, null, null], mesh: null, obj: null, tr: null, lm: null, st: null })));
      $('lmsg').textContent = 'Načítavam hrubý terén celého mesta…';
      const all = [...tiles.values()]; await Promise.all(all.map(t => setLOD(t, 3)));
      // štart: centrum mesta (dlaždica 3_6)
      // posledná poloha kamery (uložená v prehliadači); ak nie je, štart v centre mesta
      let SAVED = null; try { SAVED = JSON.parse(localStorage.getItem('pohlad') || 'null'); } catch (e) { }
      if (SAVED && SAVED.t && SAVED.p && SAVED.t.every(isFinite) && SAVED.p.every(isFinite)) { controls.target.set(...SAVED.t); camera.position.set(...SAVED.p); controls.update(); window.__pohladDany = true; }
      else flyTo(821, -1709, 1400);
      setInterval(() => { if (walk) return; try { localStorage.setItem('pohlad', JSON.stringify({ t: controls.target.toArray(), p: camera.position.toArray() })); } catch (e) { } }, 1500);   // ukladá polohu každých 1,5 s
      window.__app = { HX, HY, makeBusC, makeBusR, makeBusU, makeBus, setPlate, renderer, hemi, sun, flyTo, tiles, scene, camera, controls, heightAt, BUS, DZ, dzMaterial, SM, CAR, updateBuses, busStopLines, busGreen, makePost, pick, merc, ortUpdate }; if (window.__edGps) window.__app.edGps = window.__edGps; smInit();
      if (window.__infoInit) INFO = window.__infoInit({
        $, scene, camera, tiles, heightAt, target: controls.target, BUS, MLOAD, canvas, CAR, LCOL, EYE, busClock, premava, tripEcv, camState, setCam, stop: stopMotion, anim: a => { anim = a; }, enterWalk, exitWalk, look: applyLook, walk: () => walk, touch: () => TOUCH,
        view: { get yaw() { return yaw; }, get pitch() { return pitch; }, set pitch(v) { pitch = v; } }
      });
      if (window.__krizInit) window.__krizInit({ scene, heightAt, target: controls.target });
      if (window.__ciaryInit) window.__ciaryInit({ $, scene, camera, canvas, heightAt, target: controls.target, camState, setCam, stop: stopMotion, walk: () => walk, exitWalk, touch: () => TOUCH, ortUpdate });
      if (window.__hraInit) window.__hraInit({
        $, scene, camera, renderer, tiles, heightAt, sun, target: controls.target, stred: { HX, HY }, walk: () => walk, CAR, BUS, DZ, SM, MLOAD, loadGLB, rectDist, resize, enterWalk, exitWalk, snap: carSnap, keys: () => keys, clearKeys: () => { keys = {}; }, drag: () => drag, touch: () => TOUCH,
        view: { get yaw() { return yaw; }, set yaw(v) { yaw = v; }, get pitch() { return pitch; }, set pitch(v) { pitch = v; } }, detail: () => detail, setDetail: v => { detail = v; }, refresh: () => { lastUpd = 0; DZ.last = 0; },
        where: () => { const d = camera.getWorldDirection(new THREE.Vector3()), p = walk ? camera.position : pick({ clientX: innerWidth / 2, clientY: innerHeight / 2 }) || controls.target; return { x: p.x, z: p.z, h: Math.atan2(-d.z, d.x) }; }
      });
      $('loader').style.display = 'none'; requestAnimationFrame(loop);
    } catch (e) { $('lmsg').textContent = 'Chyba: ' + e.message; console.error(e); }
  })();
})();
