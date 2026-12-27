// Kontrola ciest pri jazde: značenie prejdenej trasy, mapka a prehľad neprejdených ciest, hlásenia problémov.
// Všetko sa ukladá len v tomto prehliadači (localStorage kontrola_*). Sieť ciest: cesty_kontrola.json (praca/116_cesty_kontrola.py).
window.__kontrolaInit = function (X, HR) {
  const { scene, camera, renderer, tiles, heightAt, CAR, $ } = X, ST = HR.ST, H = document.getElementById('hra');
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); return true; } catch (e) { return v === undefined ? null : false; } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), cis = (v, d) => v.toFixed(d).replace('.', ',');
  const LIVE = 'https://matodroid.github.io/snv/', REPO = 'https://github.com/matodroid/matodroid.github.io';
  const ZEL = '#35d07f', ORA = '#ff9a3c', CER = '#ff4d5e', ZLT = '#ffe14d', MOD = '#5db7ff';
  let MI = []; fetch('kontrola_miesta.json?v=' + Date.now()).then(r => r.ok ? r.json() : []).then(a => { MI = a; pocty(); }).catch(() => { });   // miesta z automatickej kontroly výšok (praca/119_audit_vysok.py)

  let OKM = {}; try { OKM = JSON.parse(ls('kontrola_ok') || '{}'); } catch (e) { }   // posúdené miesta: 1 = v poriadku, 2 = nahlásené
  const mk_ = q => Math.round(q[0]) + ',' + Math.round(q[1]), stav = q => OKM[mk_(q)] || 0, zost = () => MI.filter(q => !q[3] && !stav(q)), fMi = q => stav(q) === 1 ? ZEL : stav(q) === 2 ? CER : q[3] ? MOD : ZLT;

  // ============================================================= PREJDENÁ TRASA: bod po 4 m, 6 bajtov (x, z po 1 m · smer po 22,5° · výška po 2 cm)
  const OX = 8192, KUS = 1500, TR = [], TG = new Map(), key = (x, z) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
  const rovn = (a, b) => { const d = Math.abs(a - b) % 8; return Math.min(d, 8 - d); };   // rozdiel smerov bez ohľadu na zmysel jazdy (0–4 po 22,5°)
  function vTrase(p) { TR.push(p); const k = key(p.x, p.z); let L = TG.get(k); if (!L) TG.set(k, L = []); L.push(p); }
  function maBod(x, z, d) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const L = TG.get(key(x + i * 4, z + j * 4)); if (L) for (const p of L) if (Math.hypot(p.x - x, p.z - z) < 3.4 && rovn(p.d, d) < 2) return true; } return false; }
  function kod(a, b) { let s = ''; for (let i = a; i < b; i++) { const p = TR[i], x = Math.round(p.x) + OX & 16383, z = Math.round(p.z) + OX & 16383, y = Math.max(0, Math.min(65535, Math.round(p.y * 50))); s += String.fromCharCode(x >> 6, (x & 63) << 2 | z >> 12, z >> 4 & 255, (z & 15) << 4 | p.d, y >> 8, y & 255); } return btoa(s); }
  function odkod(t) { const s = atob(t), c = i => s.charCodeAt(i); for (let i = 0; i + 5 < s.length; i += 6) vTrase({ x: (c(i) << 6 | c(i + 1) >> 2) - OX, z: ((c(i + 1) & 3) << 12 | c(i + 2) << 4 | c(i + 3) >> 4) - OX, d: c(i + 3) & 15, y: (c(i + 4) << 8 | c(i + 5)) / 50 }); }
  for (let i = 0; ; i++) { const t = ls('kontrola_t' + i); if (!t) break; try { odkod(t); } catch (e) { break; } }
  let ulozene = TR.length, plno = false;
  function uloz() { if (ulozene === TR.length) return; for (let k = Math.floor(ulozene / KUS); k * KUS < TR.length; k++) if (!ls('kontrola_t' + k, kod(k * KUS, Math.min(TR.length, (k + 1) * KUS)))) { if (!plno) HR.hud.msg('Pamäť je plná', 'prejdená trasa sa už neukladá', 4); plno = true; return; } ulozene = TR.length; }
  setInterval(uloz, 5000); addEventListener('pagehide', uloz); document.addEventListener('visibilitychange', uloz);

  // ============================================================= SIEŤ CIEST: vzorka po 6 m, prejdená = auto šlo po nej približne v jej smere
  let C = null, nac = null, SG = new Map(); const km = [[0, 0], [0, 0]], sk = (x, z) => Math.floor(x / 16) * 65536 + Math.floor(z / 16);
  const siet = () => nac || (nac = fetch('cesty_kontrola.json?v=' + Date.now()).then(r => { if (!r.ok) throw 0; return r.json(); }).then(D => {
    C = D.map(([id, k, w, q], ci) => {
      let x = q[0], y = q[1]; const P = [[x / 10, -y / 10]]; for (let i = 2; i < q.length; i += 2) { x += q[i]; y += q[i + 1]; P.push([x / 10, -y / 10]); }
      let L = 0; const s = [0]; for (let i = 1; i < P.length; i++) s.push(L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const n = Math.max(1, Math.round(L / 6)), V = [], ok = new Uint8Array(n); let j = 1;
      for (let i = 0; i < n; i++) { const u = (i + .5) * L / n; while (j < P.length - 1 && s[j] < u) j++; const a = P[j - 1], b = P[j], l = s[j] - s[j - 1] || 1, t = (u - s[j - 1]) / l, v = { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, w: Math.max(2, w / 10) + 1.2, c: ci, i }; V.push(v); const g = sk(v.x, v.z); let G = SG.get(g); if (!G) SG.set(g, G = []); G.push(v); }
      km[k][1] += L; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      return { id, k, P, V, ok, d: L / n, x0, x1, z0, z1 };
    });
    for (const p of TR) oznac(p);
  }).catch(e => { nac = null; throw e; }));
  function oznac(p) {
    const a = p.d * Math.PI / 8, hx = Math.cos(a), hz = -Math.sin(a);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const G = SG.get(sk(p.x + i * 16, p.z + j * 16)); if (G) for (const v of G) { const c = C[v.c]; if (c.ok[v.i] || Math.abs(hx * v.tx + hz * v.tz) < .7) continue; const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx * v.tx + dz * v.tz) > 8 || Math.abs(dx * v.tz - dz * v.tx) > v.w) continue; c.ok[v.i] = 1; km[c.k][0] += c.d; } }
  }
  function najblizsia(x, z, R) { let b = null, bd = R; if (C) for (const c of C) if (x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R) for (const v of c.V) { const d = Math.hypot(v.x - x, v.z - z); if (d < bd) { bd = d; b = v; } } return b; }

  // ============================================================= ZNAČKY PREJDENEJ TRASY NA CESTE
  const NM = 400, sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([1.2, 0, 0, .2, 0, -.55, .2, 0, .55, .2, 0, -.17, .2, 0, .17, -1.2, 0, -.17, -1.2, 0, .17], 3)); sg.setIndex([0, 1, 2, 3, 5, 4, 4, 5, 6]);   // šípka v smere jazdy
  const IM = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: .75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), NM); IM.frustumCulled = false; IM.count = 0; IM.renderOrder = 2; IM.name = 'kontrola';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1.3, 1, 1.3);
  function znacky() {
    let n = 0; const R = 120, i0 = Math.floor((ST.x - R) / 4), i1 = Math.floor((ST.x + R) / 4), j0 = Math.floor((ST.z - R) / 4), j1 = Math.floor((ST.z + R) / 4), L = [];
    if (TR.length < 3000) { for (const p of TR) if (Math.abs(p.x - ST.x) < R && Math.abs(p.z - ST.z) < R) L.push(p); } else for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const g = TG.get(i * 65536 + j); if (g) L.push(...g); }
    if (L.length > NM) L.sort((a, b) => Math.hypot(a.x - ST.x, a.z - ST.z) - Math.hypot(b.x - ST.x, b.z - ST.z));
    for (const p of L) { if (n >= NM) break; _e.set(0, p.d * Math.PI / 8, p.s || 0); _q.setFromEuler(_e); _m.compose(_p.set(p.x, p.y + .07, p.z), _q, _s); IM.setMatrixAt(n++, _m); }
    IM.count = n; IM.instanceMatrix.needsUpdate = true;
  }
  // sklon značky z výšky susedného bodu trasy (po načítaní aj počas jazdy)
  const sklon = i => { const a = TR[i - 1], b = TR[i]; if (!a) return; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d > 2 && d < 9) { b.s = Math.max(-.3, Math.min(.3, Math.atan2(b.y - a.y, d))); if (a.s === undefined) a.s = b.s; } };
  for (let i = 1; i < TR.length; i++) sklon(i);

  // ============================================================= HLÁSENIA
  let R = []; try { R = JSON.parse(ls('kontrola_hlasenia') || '[]'); } catch (e) { }
  const ulozH = () => { const o = ls('kontrola_hlasenia', JSON.stringify(R)); pocty(); piny(); return o; };
  const DRUHY = ['Cesta / povrch', 'Čiary a pruhy', 'Budova', 'Značka / semafor', 'Lampa, strom, plot', 'Výška / prepadanie', 'Chýba objekt', 'Iné'];
  const PG = new THREE.Group(); scene.add(PG);
  function pinTex(t) { const c = document.createElement('canvas'); c.width = 128; c.height = 160; const x = c.getContext('2d'); x.fillStyle = CER; x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(64, 62, 54, Math.PI * .8, Math.PI * .2); x.lineTo(64, 154); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = '800 54px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 64, 64); return new THREE.CanvasTexture(c); }
  const pin = (t, p) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTex(t), transparent: true, depthTest: false, fog: false })); s.center.set(.5, 0); s.scale.set(1.6, 2, 1); s.position.set(p[0], p[1], p[2]); s.renderOrder = 1000; return s; };
  function piny() { for (const s of [...PG.children]) { s.material.map.dispose(); s.material.dispose(); PG.remove(s); } for (const h of R) if (h.bod) PG.add(pin(h.n, h.bod)); }
  let ADR = null, adrN = null; const adresy = () => adrN || (adrN = fetch('hladanie.json?v=20261224').then(r => r.json()).then(d => { ADR = []; for (const [n, o, , , , a] of d.u) for (let i = 0; i < a.length; i += 3) ADR.push([n || o, a[i], a[i + 1], -a[i + 2]]); }).catch(() => { adrN = null; }));
  function adresa(x, z) { let b = null, bd = 120; if (ADR) for (const a of ADR) { const d = Math.hypot(a[2] - x, a[3] - z); if (d < bd) { bd = d; b = a; } } return b ? b[0] + ' ' + b[1] : ''; }
  const cestaTu = (x, z) => { const v = najblizsia(x, z, 25); return v ? C[v.c].id : ''; };
  const dlazd = (x, z) => { for (const t of tiles.values()) if (X.rectDist(t, x, z) <= 0) return t.name; return ''; };

  const css = document.createElement('style'); css.textContent = `
#hra .kflag{position:absolute;left:14px;top:308px;height:38px;padding:0 12px;background:#a3202f;color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:6px;font:600 13px system-ui;cursor:pointer;pointer-events:auto}body.dotyk #hra .kflag{left:66px;top:74px;height:42px}
#hra .kmap{position:absolute;right:16px;top:58px;width:170px;height:170px;border-radius:8px;pointer-events:auto;cursor:pointer}#hra.race .kmap{display:none}
#kH,#kM{position:fixed;z-index:21;display:none;color:#eef2ef;font:14px/1.45 system-ui,sans-serif}#kH button,#kM button{background:#1f2925;color:#eef2ef;border:1px solid #3a4841;border-radius:7px;min-height:40px;padding:6px 12px;font:600 14px system-ui;cursor:pointer}#kH button.sel{border-color:#e07b45;background:#4a2c1c}#kH button.go,#kM button.go{background:#e07b45;color:#1a0f08;border-color:#e07b45}#kH button:focus-visible,#kM button:focus-visible{outline:2px solid #fff}
#kH{right:10px;top:10px;width:min(360px,calc(100% - 20px));max-height:calc(100% - 20px);overflow:auto;box-sizing:border-box;background:rgba(20,27,24,.95);border:1px solid #33403a;border-radius:10px;padding:12px}#kH b.t,#kM b.t{font:800 18px system-ui}#kH .ch{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}#kH .ch button{min-height:36px;padding:4px 10px;font-size:13px}#kH textarea{width:100%;box-sizing:border-box;height:62px;background:#0d1210;color:#fff;border:1px solid #3a4841;border-radius:7px;padding:8px;font:16px system-ui;resize:vertical}#kH .b,#kM .b{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}#kH small,#kM small{color:#a9b7b0;display:block}
#kM{inset:0;background:#0d1210;flex-direction:row}#kM .pl{position:relative;flex:1;min-width:0;min-height:0}#kM canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}#kM .sd{width:min(340px,44%);box-sizing:border-box;overflow:auto;padding:12px;border-left:1px solid #33403a;background:#141b18}#kM .it{border-top:1px solid #2a352f;padding:8px 0;overflow-wrap:anywhere}#kM .it .b{margin-top:4px}#kM .it button{min-height:36px;padding:3px 10px;font-size:13px}#kM .lg i{display:inline-block;width:14px;height:4px;border-radius:2px;margin:0 5px 3px 0}#kM .lg span{margin-right:12px;white-space:nowrap}
#kM .tub{position:absolute;left:8px;right:8px;bottom:12px;display:none;justify-content:center}#kM .x{float:right}
#kR{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:7;display:none;align-items:center;gap:14px;background:rgba(20,27,24,.95);border:1px solid #33403a;border-radius:10px;padding:10px 12px;color:#eef2ef;font:14px/1.4 system-ui,sans-serif;box-sizing:border-box;max-width:calc(100% - 20px)}body.krez:not(.khl):not(.auto) #kR{display:flex}#kR small{display:block;color:#a9b7b0}#kR .tx{min-width:150px}#kR .bt{display:flex;gap:6px}#kR button{background:#1f2925;color:#eef2ef;border:1px solid #3a4841;border-radius:7px;min-height:42px;min-width:42px;padding:4px 12px;font:600 14px system-ui;cursor:pointer;white-space:nowrap}#kR button.go{background:#e07b45;color:#1a0f08;border-color:#e07b45}#kR button:focus-visible{outline:2px solid #fff}
@media(max-width:560px){#kR{flex-direction:column;align-items:stretch;gap:6px;width:calc(100% - 20px)}#kR .bt{justify-content:space-between}}
body.dotyk .kl{display:none}body.khl #carUi,body.khl #badge,body.khl #hra{display:none!important}
@media(max-width:700px){#hra .kmap{width:104px;height:104px;top:106px;right:10px}body.dotyk #hra .kflag{top:106px}}
@media(orientation:portrait){#kM{flex-direction:column}#kM .sd{width:100%;max-height:46%;border-left:0;border-top:1px solid #33403a}#kH{top:auto;bottom:10px;max-height:62%}}
@media(max-height:480px) and (orientation:landscape){body.dotyk #hra .kflag{left:10px;top:56px;width:44px;padding:0;font-size:0}body.dotyk #hra .kflag::before{content:'⚑';font-size:20px}#hra .kmap{width:96px;height:96px;top:44px;right:12px}#kH textarea{height:44px}#kH{padding:8px 10px 0;top:6px;max-height:calc(100% - 12px)}#kH .ch{gap:4px;margin:5px 0}#kH .ch button{min-height:32px;padding:2px 8px;font-size:12px}#kH .b{position:sticky;bottom:0;margin:4px 0 0;padding:4px 0 8px;background:#141b18}}`; document.head.appendChild(css);
  const flag = document.createElement('button'); flag.className = 'kflag'; flag.title = 'Kláves N'; flag.setAttribute('aria-label', 'Nahlásiť problém'); flag.innerHTML = '⚑ Nahlásiť<span class="kl"> (N)</span>'; H.appendChild(flag);
  const mc = document.createElement('canvas'); mc.className = 'kmap'; mc.width = mc.height = 340; mc.title = 'Prejdené cesty (kláves T)'; H.appendChild(mc);
  const mk = (id, role) => { const e = document.createElement('div'); e.id = id; e.setAttribute('role', 'dialog'); e.setAttribute('aria-label', role); document.body.appendChild(e); for (const t of ['keydown', 'keyup']) e.addEventListener(t, v => { v.stopPropagation(); if (t === 'keydown' && id === 'kH' && v.key === 'Enter' && (v.ctrlKey || v.metaKey)) { v.preventDefault(); kH.querySelector('[data-a=ok]').click(); } if (t === 'keydown' && v.key === 'Escape') id === 'kH' ? zavriH() : zavriM(); }); return e; };
  const kH = mk('kH', 'Nahlásiť problém'), kM = mk('kM', 'Prejdené cesty a hlásenia');
  const pb = document.createElement('button'); pb.id = 'btnKontrola'; pb.style.marginTop = '8px'; $('btnCar').parentNode.after(pb); pb.onclick = () => mapa();
  const pr = document.createElement('button'), pn = document.createElement('button'); for (const b of [pn, pr]) { b.style.margin = '8px 0 0'; b.style.display = 'block'; pb.after(b); } pn.textContent = '⚑ Nahlásiť problém (N)'; pn.onclick = () => { pn.blur(); nahlas(); }; pr.onclick = () => rezim(true);
  function pocty() { const n = R.filter(h => !h.od).length; pb.textContent = 'Prejdené cesty a hlásenia' + (n ? ` (${n})` : ''); pr.textContent = `Kontrola skokov a zlomov (${zost().length})`; }

  // ------------------------------------------------------------- okno hlásenia: jazda stojí, klik do mapy označí presné miesto
  let N = null, pp = null;
  function nahlas(mi) {
    if (N || CAR.on && CAR.frozen || kM.style.display === 'flex') return; HR.pauza(true); X.clearKeys(); CAR.btn = {}; adresy(); siet().catch(() => { });
    const r = v => +v.toFixed(2), c = camera.position; camera.updateMatrixWorld(); const d = camera.getWorldDirection(new THREE.Vector3());
    const w = CAR.on ? { x: ST.x, y: ST.y, z: ST.z } : X.where(); if (!CAR.on) { w.y = heightAt(w.x, w.z); if (w.y !== w.y) w.y = 0; }
    N = { druh: '', auto: [r(w.x), r(w.y), r(w.z)], bod: [r(w.x), r(w.y + (CAR.on ? 1.8 : 0)), r(w.z)], kam: [r(c.x), r(c.y), r(c.z), +Math.atan2(-d.x, -d.z).toFixed(3), +Math.asin(d.y).toFixed(3)] };
    if (!CAR.on) { N.mapa = 1; if (!X.walk()) { const t = X.target, a = c.x - t.x, b = c.y - t.y, e = c.z - t.z, l = Math.hypot(a, b, e); N.m = [r(t.x), r(t.z), r(l), +Math.atan2(a, e).toFixed(3), +Math.acos(b / l).toFixed(3)]; } }
    if (mi) { N.mi = mk_(mi); N.presne = 1; N.druh = DRUHY[0]; N.bod = [mi[0], r(heightAt(mi[0], mi[1]) || 0), mi[1]]; N.obj = mi[2]; }
    kH.innerHTML = `<b class="t">Nahlásiť problém</b><small class="kde">${mi ? 'Miesto: ' + esc(mi[2]) + '. Môžeš dopísať, čo je tam zle.' : 'Ťukni v mape presne na miesto problému. Bez toho sa uloží ' + (CAR.on ? 'poloha auta.' : 'stred obrazovky.')}</small><div class="ch">${DRUHY.map(t => `<button data-t="${t}"${N.druh === t ? ' class="sel"' : ''}>${t}</button>`).join('')}</div><textarea maxlength="600" placeholder="Popis (nemusíš vyplniť)" aria-label="Popis problému"></textarea><div class="b"><button class="go" data-a="ok" title="Ctrl+Enter">Uložiť hlásenie</button><button data-a="nie">Zrušiť</button></div>`;
    kH.style.display = 'block'; document.body.classList.add('khl'); if (!X.touch()) kH.querySelector('textarea').focus();
  }
  function zavriH() { if (!N) return; N = null; if (pp) { scene.remove(pp); pp = null; } kH.style.display = 'none'; document.body.classList.remove('khl'); if (document.activeElement) document.activeElement.blur(); HR.pauza(false); }
  kH.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !N) return; if (b.dataset.t) { N.druh = N.druh === b.dataset.t ? '' : b.dataset.t; for (const q of kH.querySelectorAll('.ch button')) q.classList.toggle('sel', q.dataset.t === N.druh); return; }
    if (b.dataset.a === 'nie') return zavriH();
    const p = N.presne ? N.bod : N.auto, h = Object.assign({ n: R.reduce((a, q) => Math.max(a, q.n), 0) + 1, cas: new Date().toISOString(), popis: kH.querySelector('textarea').value.trim(), adr: adresa(p[0], p[2]), osm: cestaTu(p[0], p[2]) || cestaTu(N.auto[0], N.auto[2]), dl: dlazd(p[0], p[2]) }, N); if (!h.druh) h.druh = 'Iné';
    R.push(h); const ok = ulozH(); if (!ok) { R.pop(); ulozH(); kH.querySelector('.kde').textContent = 'Hlásenie sa nepodarilo uložiť, pamäť prehliadača je plná.'; return; } const m = h.mi; if (m) { OKM[m] = 2; ls('kontrola_ok', JSON.stringify(OKM)); pocty(); } zavriH(); if (CAR.on) HR.hud.msg('Hlásenie ' + h.n + ' uložené', '', 1.5); else if (RZ && m) dalej(1); else { pn.textContent = 'Hlásenie ' + h.n + ' uložené'; setTimeout(() => { pn.textContent = '⚑ Nahlásiť problém (N)'; }, 2500); }
  });
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  function zasah(cx, cy) {   // najbližší viditeľný povrch pod prstom
    nd.set(cx / innerWidth * 2 - 1, 1 - cy / innerHeight * 2); ray.setFromCamera(nd, camera); ray.far = 700; const L = [];
    (function z(o) { if (!o.visible || o === IM || o === PG || o === MG || CAR.m && o === CAR.m.root || o === pp) return; if (o.isMesh && o.geometry && o.geometry.attributes.position) L.push(o); o.children.forEach(z); })(scene);
    let b = null; for (const o of L) { try { for (const h of ray.intersectObject(o, false)) if (h.distance > 1 && (!b || h.distance < b.distance)) b = h; } catch (e) { } } return b;
  }
  let dn = null; const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => { dn = N ? [e.clientX, e.clientY, performance.now()] : null; });
  addEventListener('pointerup', e => {
    if (!dn || !N || e.target !== cv || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 10 || performance.now() - dn[2] > 600) return; const h = zasah(e.clientX, e.clientY), k = kH.querySelector('.kde'); if (!h) { k.textContent = 'Tam nič nie je, skús ťuknúť na povrch.'; return; }
    N.presne = 1; N.bod = [h.point.x, h.point.y, h.point.z].map(v => +v.toFixed(2)); const mt = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material; N.obj = [h.object.name, mt && mt.name].filter(Boolean).join(' / ').slice(0, 80);
    if (pp) scene.remove(pp); pp = pin('!', N.bod); scene.add(pp); k.textContent = 'Miesto je označené. Ďalším ťuknutím ho zmeníš.';
  });

  // ------------------------------------------------------------- odoslanie
  const odkaz = h => LIVE + '?realita#' + (h.m ? 'm=' + h.m.join(',') : 'p=' + h.kam.join(','));
  const text = L => `Hlásenia z 3D mapy SNV (${L.length})\n\n` + L.map(h => `### ${h.n}. ${h.druh}\n${h.popis || '(bez popisu)'}\n- miesto: ${[h.adr, h.osm && 'cesta OSM ' + h.osm, h.dl && 'dlaždica ' + h.dl].filter(Boolean).join(' · ')}\n- bod: ${h.presne ? h.bod.join(', ') + (h.obj ? ' · ' + h.obj : '') : 'neoznačený'} · ${h.mapa ? 'stred pohľadu' : 'auto'}: ${h.auto.join(', ')}\n- pohľad: ${odkaz(h)}\n- čas: ${new Date(h.cas).toLocaleString('sk')}`).join('\n\n') + (dobre().length ? `\n\nSkontrolované, v poriadku (${dobre().length}): ` + dobre().join(' ; ') : '');
  const dobre = () => Object.keys(OKM).filter(k => OKM[k] === 1);
  async function kopiruj(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { const a = document.createElement('textarea'); a.value = t; kM.appendChild(a); a.select(); let o = false; try { o = document.execCommand('copy'); } catch (x) { } a.remove(); return o; } }

  // ============================================================= VEĽKÁ MAPA
  let M = null, bola = false; const img = new Image();
  async function mapa() {
    if (N || kM.style.display === 'flex') return; if (CAR.on) { HR.pauza(true); X.clearKeys(); CAR.btn = {}; } uloz(); adresy();
    kM.innerHTML = `<div class="pl"><canvas></canvas><div class="tub b"><button class="tu go">Jazdiť odtiaľto</button><button class="uk">Ukázať v 3D mape</button></div></div><div class="sd"></div>`; kM.style.display = 'flex'; bok('Načítavam cesty…');
    const c = kM.querySelector('canvas'), t = CAR.on ? ST : X.target; M = { c, x: t.x, z: t.z, k: CAR.on ? .35 : .12, sel: null }; if (!img.src) { img.onload = () => kresli(); img.src = 'prehlad.png'; }
    ovladaj(c); try { await siet(); } catch (e) { bok('Cesty sa nepodarilo načítať. Zavri okno a skús to znova.'); return; } bok(); kresli();
  }
  function zavriM() { if (kM.style.display !== 'flex') return; kM.style.display = 'none'; M = null; if (CAR.on) HR.pauza(false); }
  function bok(sprava) {
    const s = kM.querySelector('.sd'); if (!s) return; const po = km.map(([a, b]) => `${cis(a / 1000, 1)} z ${cis(b / 1000, 0)} km (${cis(b ? a / b * 100 : 0, 1)} %)`), nove = R.filter(h => !h.od).length;
    s.innerHTML = `<button class="x" data-a="x">Zavrieť</button><b class="t">Prejdené cesty</b>` + (C ? `<div style="margin-top:6px">Ulice: <b>${po[0]}</b><br>Obslužné cesty: <b>${po[1]}</b></div><div class="lg" style="margin-top:4px"><span><i style="background:${ZEL}"></i>prejdené</span><span><i style="background:${ORA}"></i>chýba</span><span><i style="background:${CER}"></i>hlásenie</span>${MI.length ? `<span><i style="background:${ZLT}"></i>preveriť (${zost().length})</span><span><i style="background:${MOD}"></i>oprava pripravená</span>` : ''}</div><small>Ťukni na cestu a pokračuj v jazde odtiaľ.</small>` : '') + (sprava ? `<div role="status" style="margin-top:8px">${esc(sprava)}</div>` : '') +
      `<div style="margin-top:14px"><b class="t">Hlásenia</b></div>` + (R.length || dobre().length ? `<div class="b"><button class="go" data-a="gh">Poslať cez GitHub</button><button data-a="kop">Kopírovať</button>${navigator.share ? '<button data-a="sh">Zdieľať</button>' : ''}</div><small>${nove ? `Odošle sa ${nove} neodoslaných.` : R.length ? 'Všetky sú odoslané, pošlú sa znova.' : ''} ${dobre().length ? `Pripojí sa ${dobre().length} miest v poriadku.` : ''} Na GitHube ich uvidí každý.</small>` : '<div>Zatiaľ žiadne. Pri jazde ťukni na ⚑.</div>') +
      R.slice().reverse().map(h => `<div class="it"><b>${h.n}. ${esc(h.druh)}</b>${h.od ? ' · odoslané' : ''}<div>${esc(h.popis)}</div><small>${esc(h.adr || '')} · ${new Date(h.cas).toLocaleString('sk', { dateStyle: 'short', timeStyle: 'short' })}</small><div class="b"><button data-u="${h.n}">Ukázať</button><button data-z="${h.n}">Zmazať</button></div></div>`).join('') +
      (TR.length ? `<div class="b" style="margin-top:18px"><button data-a="vym">Vymazať prejdenú trasu</button></div>` : '') + `<small style="margin-top:8px">Trasa aj hlásenia sú uložené len v tomto prehliadači.</small>`;
  }
  kM.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !M) return; const d = b.dataset;
    if (b.classList.contains('tu')) { const v = M.sel; if (!v) return; zavriM(); return HR.free({ x: v.x - v.tz * 1.6, z: v.z + v.tx * 1.6, h: Math.atan2(-v.tz, v.tx), presne: true }).catch(x => { console.error(x); HR.hud.msg('Nenačítalo sa', 'skús to znova', 4); }); }
    if (b.classList.contains('uk')) { const q = M.mi, v = M.sel; zavriM(); if (q) return rezim(true, q); if (v) skoc(v.x, v.z); return; }
    if (d.a === 'x') return zavriM();
    if (d.u) { const h = R.find(q => q.n == d.u); M.x = h.bod[0]; M.z = h.bod[2]; M.k = 2.5; return kresli(); }
    if (d.z || d.a === 'vym') { if (!b.dataset.ist) { b.dataset.ist = 1; b.textContent = d.z ? 'Naozaj zmazať?' : 'Naozaj vymazať celú trasu?'; return; } if (d.z) { R = R.filter(q => q.n != d.z); ulozH(); } else { for (let i = 0; ls('kontrola_t' + i) !== null; i++) localStorage.removeItem('kontrola_t' + i); TR.length = 0; TG.clear(); ulozene = 0; plno = false; for (const c of C || []) c.ok.fill(0); km[0][0] = km[1][0] = 0; pos = null; IM.count = 0; } bok(); return kresli(); }
    if (!d.a) return; const L = R.filter(h => !h.od).length ? R.filter(h => !h.od) : R, t = text(L), hotovo = s => { L.forEach(h => { h.od = 1; }); ulozH(); bok(s); kresli(); };
    if (d.a === 'kop') return await kopiruj(t) ? hotovo('Skopírované. Vlož to do správy.') : bok('Kopírovanie zlyhalo, skús iný spôsob.');
    if (d.a === 'sh') { try { await navigator.share({ title: 'Hlásenia z 3D mapy', text: t }); hotovo('Odoslané.'); } catch (x) { if (x.name !== 'AbortError') bok('Zdieľanie zlyhalo, použi Kopírovať.'); } return; }
    if (d.a === 'gh') { const u = REPO + '/issues/new?title=' + encodeURIComponent('Hlásenia z jazdy ' + new Date().toLocaleDateString('sk')) + '&body='; let body = encodeURIComponent(t), dlhe = u.length + body.length > 7000; if (dlhe) { body = encodeURIComponent('Sem vlož skopírovaný text hlásení.'); kopiruj(t); } window.open(u + body, '_blank', 'noopener'); hotovo(dlhe ? 'Text je dlhý, preto je skopírovaný. Na GitHube ho vlož a potvrď.' : 'Na GitHube ešte ťukni na zelené tlačidlo „Create“.'); }
  });
  function ciary(x, k, sx, sy, vid, hr) {   // cesty po súvislých kusoch rovnakého stavu; najprv chýbajúce, potom prejdené
    for (const st of [0, 1]) for (const dr of [1, 0]) {
      x.beginPath(); for (const c of C) { if (c.k !== dr || !vid(c)) continue; const n = c.V.length; let on = false; for (let i = 0; i < n; i++) { if (c.ok[i] !== st) { on = false; continue; } const v = c.V[i], a = i ? c.V[i - 1] : { x: c.P[0][0], z: c.P[0][1] }, b = i < n - 1 ? c.V[i + 1] : { x: c.P[c.P.length - 1][0], z: c.P[c.P.length - 1][1] }; const A = i ? .5 : 1, B = i < n - 1 ? .5 : 1; if (!on) x.moveTo(sx(v.x + (a.x - v.x) * A, v.z + (a.z - v.z) * A), sy(v.x + (a.x - v.x) * A, v.z + (a.z - v.z) * A)); x.lineTo(sx(v.x, v.z), sy(v.x, v.z)); x.lineTo(sx(v.x + (b.x - v.x) * B, v.z + (b.z - v.z) * B), sy(v.x + (b.x - v.x) * B, v.z + (b.z - v.z) * B)); on = true; } }
      x.strokeStyle = st ? ZEL : ORA; x.lineWidth = hr * (dr ? .55 : 1); x.stroke();
    }
  }
  let caka = false;
  function kresli() { if (caka || !M) return; caka = true; requestAnimationFrame(() => { caka = false; if (!M) return; const c = M.c, r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } const x = c.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.fillStyle = '#0d1210'; x.fillRect(0, 0, w, h);
    const k = M.k, sx = X_ => (X_ - M.x) * k + w / 2, sy = (X_, Z) => (Z - M.z) * k + h / 2; const { HX, HY } = X.stred; if (img.complete && img.naturalWidth) { x.globalAlpha = .45; x.drawImage(img, sx(-HX), sy(0, -HY), 2 * HX * k, 2 * HY * k); x.globalAlpha = 1; } if (!C) return; x.lineCap = 'round'; x.lineJoin = 'round';
    const ax = w / 2 / k, az = h / 2 / k; ciary(x, k, sx, sy, q => q.x1 > M.x - ax && q.x0 < M.x + ax && q.z1 > M.z - az && q.z0 < M.z + az, Math.max(1.6, Math.min(9, k * 7)));
    x.strokeStyle = '#000'; x.lineWidth = 1.5; for (const q of MI) { x.fillStyle = fMi(q); const a = sx(q[0]), b = sy(0, q[1]), e = q === M.mi ? 10 : 6; x.beginPath(); x.moveTo(a, b - e); x.lineTo(a + e, b); x.lineTo(a, b + e); x.lineTo(a - e, b); x.closePath(); x.fill(); x.stroke(); }
    for (const q of R) { x.fillStyle = CER; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(sx(q.bod[0]), sy(0, q.bod[2]), 9, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = '700 11px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(q.n, sx(q.bod[0]), sy(0, q.bod[2]) + .5); }
    if (CAR.on) sipka(x, sx(ST.x), sy(0, ST.z), Math.PI / 2 - ST.h, 9); if (M.sel) { x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(sx(M.sel.x), sy(0, M.sel.z), 11, 0, 7); x.stroke(); } }); }
  function sipka(x, a, b, u, r) { x.save(); x.translate(a, b); x.rotate(u); x.beginPath(); x.moveTo(0, -r * 1.3); x.lineTo(r * .9, r); x.lineTo(0, r * .5); x.lineTo(-r * .9, r); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2; x.fill(); x.stroke(); x.restore(); }
  function ovladaj(c) {
    const P = new Map(); let poh = 0, d0 = 0; const zoom = (f, px, py) => { const b = c.getBoundingClientRect(), u = px - b.left - b.width / 2, v = py - b.top - b.height / 2, k = Math.max(.03, Math.min(6, M.k * f)); M.x += u / M.k - u / k; M.z += v / M.k - v / k; M.k = k; kresli(); };
    c.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
    c.addEventListener('pointerdown', e => { try { c.setPointerCapture(e.pointerId); } catch (x) { } if (!P.size) poh = 0; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); poh = 99; } });
    c.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p || !M) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; poh += Math.hypot(dx, dy); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); M.x -= dx / 2 / M.k; M.z -= dy / 2 / M.k; if (d0 > 5) zoom(d / d0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); d0 = d; } else if (poh > 8) { M.x -= dx / M.k; M.z -= dy / M.k; } kresli(); });
    const hore = e => { if (!P.delete(e.pointerId) || !M || P.size || poh > 8 || e.type !== 'pointerup') return; const b = c.getBoundingClientRect(); const X_ = (e.clientX - b.left - b.width / 2) / M.k + M.x, Z = (e.clientY - b.top - b.height / 2) / M.k + M.z; let bd = 14 / M.k; M.mi = null; for (const q of MI) { const d = Math.hypot(q[0] - X_, q[1] - Z); if (d < bd) { bd = d; M.mi = q; } }
      M.sel = M.mi ? najblizsia(M.mi[0], M.mi[1], 150) : najblizsia(X_, Z, 24 / M.k); kM.querySelector('.tu').textContent = M.mi ? 'Jazdiť k miestu: ' + M.mi[2] : 'Jazdiť odtiaľto'; kM.querySelector('.tub').style.display = M.sel || M.mi ? 'flex' : 'none'; kM.querySelector('.uk').style.display = CAR.on ? 'none' : ''; kresli(); };
    c.addEventListener('pointerup', hore); c.addEventListener('pointercancel', hore);
  }
  addEventListener('resize', kresli);

  // ============================================================= KONTROLA MIEST PRIAMO V 3D MAPE
  const MG = new THREE.Group(), kR = document.createElement('div'); let RZ = null, SP = [], KT = 0; kR.id = 'kR'; kR.setAttribute('role', 'region'); kR.setAttribute('aria-label', 'Kontrola miest'); document.body.appendChild(kR);
  const kos = f => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.beginPath(); x.moveTo(32, 4); x.lineTo(60, 32); x.lineTo(32, 60); x.lineTo(4, 32); x.closePath(); x.fillStyle = f; x.strokeStyle = '#000'; x.lineWidth = 5; x.fill(); x.stroke(); return new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, fog: false, sizeAttenuation: false }); }, MAT = {};
  const mat = f => MAT[f] || (MAT[f] = kos(f)), smerCesty = (x, z) => { const v = najblizsia(x, z, 30); return v ? Math.atan2(-v.tz, v.tx) : 0; };
  function skoc(x, z) { const y = heightAt(x, z); location.hash = 'm=' + [x.toFixed(1), z.toFixed(1), 26, smerCesty(x, z).toFixed(3), .85]; return y; }
  function znaky() { if (!RZ) return; for (const [i, q] of MI.entries()) { let o = SP[i]; if (!o) { o = SP[i] = new THREE.Sprite(mat(fMi(q))); o.renderOrder = 999; MG.add(o); } const h = heightAt(q[0], q[1]), e = q === RZ.q ? .05 : .028; o.material = mat(fMi(q)); o.scale.set(e, e, 1); o.position.set(q[0], (h === h ? h : 0) + 2.2, q[1]); } }
  function pruh() {
    const q = RZ.q, Z = zost(), s = q ? stav(q) : 0; kR.innerHTML = `<div class="tx"><b>${q ? esc(q[2]) : 'Všetko je skontrolované'}</b><small>${q && s === 1 ? 'Označené ako v poriadku · ' : q && s === 2 ? 'Nahlásené · ' : q && q[3] ? 'Opravu už mám pripravenú · ' : ''}zostáva ${Z.length} z ${MI.filter(m => !m[3]).length}</small></div><div class="bt"><button data-k="-1" aria-label="Predošlé miesto">◀</button>${q && !q[3] ? `<button data-k="ok">V poriadku</button><button data-k="chyba" class="go">Opraviť</button>` : ''}<button data-k="1" aria-label="Ďalšie miesto">▶</button><button data-k="x" aria-label="Zavrieť kontrolu">✕</button></div>`;
  }
  function vyber(q) { RZ.q = q; if (q) skoc(q[0], q[1]); pruh(); znaky(); }
  function dalej(k) { const L = MI.filter(q => !q[3]), i = L.indexOf(RZ.q); for (let n = 1; n <= L.length; n++) { const q = L[((i < 0 && k < 0 ? 0 : i) + k * n + L.length * 2) % L.length]; if (!stav(q)) return vyber(q); } vyber(null); }
  function rezim(on, q) {
    if (!on) { RZ = null; clearInterval(KT); scene.remove(MG); document.body.classList.remove('krez'); return; } if (CAR.on || N) return; const pan = $('panel'); if (!pan.classList.contains('min')) $('btnMin').click(); if (X.walk()) X.exitWalk();
    RZ = RZ || { q: null }; scene.add(MG); document.body.classList.add('krez'); clearInterval(KT); KT = setInterval(() => { if (CAR.on) rezim(false); else znaky(); }, 1500); siet().catch(() => { }).then(() => { if (!RZ) return; if (q) vyber(q); else dalej(1); });
  }
  kR.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !RZ) return; b.blur(); const k = b.dataset.k; if (k === 'x') return rezim(false); if (k === 'ok') { OKM[mk_(RZ.q)] = 1; ls('kontrola_ok', JSON.stringify(OKM)); pocty(); return dalej(1); } if (k === 'chyba') return nahlas(RZ.q); dalej(+k); });
  let rd = null; cv.addEventListener('pointerdown', e => { rd = RZ && !N ? [e.clientX, e.clientY, performance.now()] : null; });
  addEventListener('pointerup', e => {   // ťuknutie na značku v mape ju vyberie
    if (!rd || !RZ || N || e.target !== cv || Math.hypot(e.clientX - rd[0], e.clientY - rd[1]) > 10 || performance.now() - rd[2] > 600) return; let b = null, bd = 26; const v = new THREE.Vector3();
    for (const [i, q] of MI.entries()) { if (!SP[i]) continue; v.copy(SP[i].position).project(camera); if (v.z > 1) continue; const d = Math.hypot((v.x + 1) / 2 * innerWidth - e.clientX, (1 - v.y) / 2 * innerHeight - e.clientY); if (d < bd) { bd = d; b = q; } } if (b) { RZ.q = b; pruh(); znaky(); }
  });

  // ============================================================= MAPKA PRI JAZDE (hore = smer jazdy)
  function mapka() {
    const x = mc.getContext('2d'), k = 340 / 420, u = Math.PI / 2 - ST.h, co = Math.cos(-u), si = Math.sin(-u); x.clearRect(0, 0, 340, 340); x.fillStyle = 'rgba(12,17,15,.72)'; x.fillRect(0, 0, 340, 340); if (!C) return; x.lineCap = 'round'; x.lineJoin = 'round';
    const sx = (a, b) => ((a - ST.x) * co - (b - ST.z) * si) * k + 170, sy = (a, b) => ((a - ST.x) * si + (b - ST.z) * co) * k + 215; ciary(x, k, sx, sy, q => q.x1 > ST.x - 340 && q.x0 < ST.x + 340 && q.z1 > ST.z - 340 && q.z0 < ST.z + 340, 11);
    x.strokeStyle = '#000'; x.lineWidth = 2; for (const q of MI) { x.fillStyle = fMi(q); const a = sx(q[0], q[1]), b = sy(q[0], q[1]); if (a < 0 || b < 0 || a > 340 || b > 340) continue; x.beginPath(); x.moveTo(a, b - 11); x.lineTo(a + 11, b); x.lineTo(a, b + 11); x.lineTo(a - 11, b); x.closePath(); x.fill(); x.stroke(); }
    for (const q of R) { const a = sx(q.bod[0], q.bod[2]), b = sy(q.bod[0], q.bod[2]); if (a < 0 || b < 0 || a > 340 || b > 340) continue; x.fillStyle = CER; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(a, b, 10, 0, 7); x.fill(); x.stroke(); } sipka(x, 170, 215, 0, 15);
  }

  // ============================================================= KROK
  let pos = null, tk = 0, zx = 1e9, zz = 1e9, zn = -1;
  function krok() {
    if (!bola) { bola = true; scene.add(IM); zx = 1e9; siet().then(() => { tk = 0; }).catch(() => { }); }
    if (!CAR.frozen && !ST.air && !N && !M && Math.abs(ST.v) > .5 && (!pos || Math.hypot(ST.x - pos.x, ST.z - pos.z) >= 4)) {
      const d = Math.round(ST.h / (Math.PI / 8)) % 16 + 16 & 15, p = { x: ST.x, z: ST.z, d, y: ST.y }; pos = { x: ST.x, z: ST.z };
      if (!maBod(p.x, p.z, d)) { vTrase(p); sklon(TR.length - 1); } if (C) oznac(p);
    }
    if (Math.hypot(ST.x - zx, ST.z - zz) > 15 || zn !== TR.length) { zx = ST.x; zz = ST.z; zn = TR.length; znacky(); }
    const n = performance.now(); if (n - tk > 200 && !HR.RACE.on) { tk = n; mapka(); }
  }
  function koniec() { zavriH(); if (bola) { bola = false; scene.remove(IM); pos = null; uloz(); } }
  flag.addEventListener('click', () => { flag.blur(); nahlas(); }); mc.addEventListener('click', () => mapa());
  addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.getElementById('hraM').style.display === 'flex') return; if (e.code === 'KeyN') { e.preventDefault(); nahlas(); } if (e.code === 'KeyT') mapa(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && (N || M)) { e.stopImmediatePropagation(); N ? zavriH() : zavriM(); } }, true);
  pocty(); piny();
  return { rezim, zost, krok, koniec, mapa, nahlas, TR, R: () => R, km, siet, C: () => C, text: () => text(R), kM };
};
