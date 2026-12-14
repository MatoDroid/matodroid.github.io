// Editor jazdných pruhov pred križovatkami (?pruhy). Dáta pruhy.json (praca/25_pruhy.py prep),
// výstup pruhy_opravy.json {id: {nin, nout, turn[], L} | {same:1}} -> praca/25_pruhy.py apply.
(async function () {
  if (!/[?&]pruhy/i.test(location.search)) return;
  while (!window.__app || !window.__app.pick) await new Promise(r => setTimeout(r, 200));
  const A = window.__app, { scene, camera, controls, heightAt } = A;
  const canvas = document.getElementById('c');
  const getJ = async (u, d) => { try { const r = await fetch(u + '?v=' + Date.now()); return r.ok ? await r.json() : d; } catch (e) { return d; } };
  const list = await getJ('pruhy.json', []);
  const ITEMS = new Map(list.map(a => [a.id, a]));
  const PUB = await getJ('pruhy_opravy.json', {});
  let local = {}; try { local = JSON.parse(localStorage.getItem('pruhy_opravy') || '{}'); } catch (e) { }
  const OPR = Object.assign({}, PUB, local);
  const save = () => { try { localStorage.setItem('pruhy_opravy', JSON.stringify(OPR)); } catch (e) { alert('Nepodarilo sa uložiť v prehliadači – stiahni si súbor.'); } };
  const uncheck = id => { const c = document.getElementById(id); if (c && c.checked) { c.checked = false; c.dispatchEvent(new Event('change')); } };
  uncheck('lTree'); uncheck('lBus'); uncheck('lLamp');
  const bm = document.getElementById('btnMin'); if (bm && !document.getElementById('panel').classList.contains('min')) bm.click();

  const KINDS = ['', 'through', 'left', 'right', 'left;through', 'through;right', 'left;right', 'left;through;right'];
  const SYM = { '': '·', none: '·', through: '↑', left: '↰', right: '↱', 'left;through': '↰↑', 'through;right': '↑↱', 'left;right': '↰↱', 'left;through;right': '↰↑↱', slight_left: '↖', slight_right: '↗' };
  const sym = k => SYM[k] !== undefined ? SYM[k] : k.split(';').map(q => SYM[q] || q).join('');
  const defL = a => Math.min(40, Math.round(len(a)));
  function eff(id) {
    const a = ITEMS.get(id), o = OPR[id] && !OPR[id].same ? OPR[id] : {};
    const nin = o.nin !== undefined ? o.nin : a.nin, nout = o.nout !== undefined ? o.nout : a.nout;
    const t = (o.turn || a.turn || []).slice(0, nin); while (t.length < nin) t.push('');
    return { nin, nout, turn: t, L: o.L !== undefined ? o.L : defL(a) };
  }
  // ---------- geometria príjazdu (s = vzdialenosť od stredu križovatky)
  function len(a) { let s = 0; for (let i = 1; i < a.path.length; i++) s += Math.hypot(a.path[i][0] - a.path[i - 1][0], a.path[i][1] - a.path[i - 1][1]); return s; }
  function ptAt(a, s) {
    const p = a.path; let acc = 0;
    for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (acc + d >= s || i === p.length - 1) { const f = d ? Math.min(1, Math.max(0, (s - acc) / d)) : 0; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]; } acc += d; }
    return p[0];
  }
  function frame(a, s) {            // bod, smer jazdy (ku križovatke) a pravý vektor
    const q = ptAt(a, s), f = ptAt(a, Math.max(0, s - 2)), b = ptAt(a, s + 2); let dx = f[0] - b[0], dy = f[1] - b[1]; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    return { x: q[0], y: q[1], dx, dy, rx: dy, ry: -dx };
  }
  const LW = a => ({ primary: 3.25, trunk: 3.25, secondary: 3.25, tertiary: 3.1 }[a.hw] || 2.9);
  const offs = (a, e) => { const lw = LW(a), W = (e.nin + e.nout) * lw; return { lw, W, tin: i => -W / 2 + (e.nout + i + 0.5) * lw }; };
  const hAt = (x, y) => { const h = heightAt(x, -y); return h === h ? h : controls.target.y; };
  const V3 = (f, t, up) => { const x = f.x + f.rx * t, y = f.y + f.ry * t; return new THREE.Vector3(x, hAt(x, y) + (up || 0.35), -y); };

  const root = new THREE.Group(); scene.add(root);
  const M = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide });
  const MIN = M(0xff9d2e, 0.3), MOUT = M(0x3d8bff, 0.25), MLINE = M(0xffffff, 0.9), MH = M(0xffd400, 0.95);
  function ribbon(a, s0, s1, t, w, mat, order) {
    const pos = [], idx = [], n = Math.max(1, Math.ceil((s1 - s0) / 2));
    for (let i = 0; i <= n; i++) { const f = frame(a, s0 + (s1 - s0) * i / n); const p = V3(f, t - w / 2), q = V3(f, t + w / 2); pos.push(p.x, p.y, p.z, q.x, q.y, q.z); if (i) { const b = 2 * i; idx.push(b - 2, b - 1, b + 1, b - 2, b + 1, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.renderOrder = order; root.add(m); return m;
  }
  const texC = {};
  function arrowTex(kind) {
    if (texC[kind]) return texC[kind];
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
    x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 14; x.lineJoin = 'round';
    const head = (px, py, ang) => { x.save(); x.translate(px, py); x.rotate(ang); x.beginPath(); x.moveTo(0, -34); x.lineTo(26, 14); x.lineTo(-26, 14); x.closePath(); x.fill(); x.restore(); };
    const parts = kind && kind !== 'none' ? kind.split(';') : [];
    if (parts.length) { x.beginPath(); x.moveTo(64, 240); x.lineTo(64, 140); x.stroke(); }
    parts.forEach(k => {
      x.beginPath(); x.moveTo(64, 140);
      if (/through/.test(k)) { x.lineTo(64, 56); x.stroke(); head(64, 48, 0); }
      else if (k === 'left') { x.quadraticCurveTo(64, 104, 40, 104); x.stroke(); head(32, 104, -Math.PI / 2); }
      else if (k === 'right') { x.quadraticCurveTo(64, 104, 88, 104); x.stroke(); head(96, 104, Math.PI / 2); }
      else if (k === 'slight_left') { x.lineTo(36, 90); x.stroke(); head(32, 84, -Math.PI / 4); }
      else if (k === 'slight_right') { x.lineTo(92, 90); x.stroke(); head(96, 84, Math.PI / 4); }
    });
    if (!parts.length) { x.font = 'bold 90px sans-serif'; x.textAlign = 'center'; x.globalAlpha = 0.55; x.fillText('?', 64, 160); }
    return texC[kind] = new THREE.CanvasTexture(c);
  }
  let sel = null, history = [], handle = null, arrows = [];
  const GAP = 7;                    // začiatok kreslenia pred stredom križovatky
  function draw() {
    root.children.slice().forEach(o => { root.remove(o); if (o.geometry) o.geometry.dispose(); });
    handle = null; arrows = [];
    if (!sel) return;
    const a = ITEMS.get(sel), e = eff(sel), { lw, W, tin } = offs(a, e), L = Math.max(GAP + 5, e.L);
    for (let j = 0; j < e.nout; j++) ribbon(a, GAP, L, -W / 2 + (j + 0.5) * lw, lw - 0.25, MOUT, 990);
    for (let i = 0; i < e.nin; i++) ribbon(a, GAP, L, tin(i), lw - 0.25, MIN, 990);
    for (let k = 0; k <= e.nin + e.nout; k++) ribbon(a, GAP, L, -W / 2 + k * lw, k === e.nout && e.nout ? 0.3 : 0.14, MLINE, 992);
    ribbon(a, GAP, GAP + 0.5, -W / 2 + (e.nout + e.nin / 2) * lw, e.nin * lw, MLINE, 993);
    for (let i = 0; i < e.nin; i++) {
      const s = Math.min(GAP + 7, (GAP + L) / 2), f = frame(a, s), p = V3(f, tin(i), 0.5);
      const g = new THREE.PlaneGeometry(lw * 0.8, lw * 1.9); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: arrowTex(e.turn[i] || ''), transparent: true, depthTest: false }));
      m.position.copy(p); m.rotation.y = Math.atan2(-f.dx, f.dy); m.renderOrder = 995; m.userData.lane = i; root.add(m); arrows.push(m);
    }
    const f = frame(a, L);
    handle = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 12), MH); handle.position.copy(V3(f, -W / 2 + (e.nout + e.nin / 2) * lw, 0.6)); handle.renderOrder = 999; root.add(handle);
  }
  function camTo() {
    if (!sel) return; const a = ITEMS.get(sel), f = frame(a, 22), h = hAt(f.x, f.y);
    controls.target.set(f.x, h, -f.y); camera.position.set(f.x - f.dx * 22, h + 58, -(f.y - f.dy * 22)); controls.update();
  }
  // ---------- poradie
  const inQ = id => { const f = $('prF').value, a = ITEMS.get(id); if (f === 'all') return true; if (OPR[id]) return false; if (f === 'new') return true; if (f === 'sig') return !!a.sig; return a.s >= 2 || !!a.sig || a.nin > 1; };
  function nextId(from) {
    const G = window.__gps, gp = G && G.pos; const p = gp ? [gp.x, gp.y] : from ? ITEMS.get(from).path[0] : [controls.target.x, -controls.target.z]; let best = null, bd = Infinity;
    for (const [id, a] of ITEMS) {
      if (id === from || !inQ(id) || ($('prF').value === 'all' && history.includes(id))) continue;
      const d = Math.hypot(a.path[0][0] - p[0], a.path[0][1] - p[1]) - (a.sig && !gp ? 1e6 : 0);     // najprv svetelné, potom po okolí; v teréne len podľa vzdialenosti
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }
  function select(id) { sel = id; render(); camTo(); if (window.__gps && window.__gps.look) { const f = frame(ITEMS.get(id), 22); window.__gps.look(f.x, f.y); } setTimeout(() => { if (sel === id) { draw(); camTo(); } }, 1500); }
  const advance = () => { if (sel) history.push(sel); const n = nextId(sel); if (n) select(n); else { sel = null; render(); } };
  const back = () => { const id = history.pop(); if (id) select(id); };
  function change(patch) {
    if (!sel) return; const e = Object.assign(eff(sel), patch);
    e.turn = e.turn.slice(0, e.nin); while (e.turn.length < e.nin) e.turn.push('');
    OPR[sel] = { nin: e.nin, nout: e.nout, turn: e.turn, L: Math.round(e.L), ok: 1 }; save(); render();
  }
  const ok = () => { if (!sel) return; if (!OPR[sel]) { OPR[sel] = { same: 1 }; save(); } advance(); };
  const reset = () => { if (!sel) return; delete OPR[sel]; if (PUB[sel]) OPR[sel] = PUB[sel]; save(); render(); };
  function cycle(i, dir) { const e = eff(sel), t = e.turn.slice(); const k = Math.max(0, KINDS.indexOf(t[i] === 'none' ? '' : t[i])); t[i] = KINDS[(k + dir + KINDS.length) % KINDS.length]; change({ turn: t }); }
  function streetView() {
    if (!sel) return; const a = ITEMS.get(sel), f = frame(a, 35), n = 256 * 1048576, m0 = A.merc(f.x, f.y), m1 = A.merc(f.x + f.dx * 10, f.y + f.dy * 10);
    const la = Math.atan(Math.sinh(Math.PI * (1 - 2 * m0[1] / n))) * 180 / Math.PI, lo = m0[0] / n * 360 - 180;
    const hd = (Math.atan2(m1[0] - m0[0], -(m1[1] - m0[1])) * 180 / Math.PI + 360) % 360;
    window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)},${lo.toFixed(6)}&heading=${hd.toFixed(0)}&fov=80`, 'sv');
  }
  // ---------- panel
  const box = document.createElement('div'); box.className = 'edpanel';
  box.style.cssText = 'position:absolute;right:68px;top:12px;width:340px;max-height:calc(100% - 24px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:10px 12px;font-size:12px;line-height:1.55;z-index:4';
  box.innerHTML = `<div style="display:flex;align-items:center;gap:6px"><b>Jazdné pruhy</b><span id="prStat" style="color:var(--muted)"></span><button id="prFold" title="Zbaliť / rozbaliť" style="margin-left:auto;padding:2px 8px">▾</button></div>
<div id="prBody" class="edbody">
<div class="edset">Prechádzať <select id="prF"><option value="sus">dôležité neskontrolované</option><option value="sig">len svetelné križovatky</option><option value="new">všetky neskontrolované</option><option value="all">všetky</option></select></div>
<div id="prInfo" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px;min-height:50px"></div>
<div style="margin:6px 0 2px">Pruhy ku križovatke (zľava doprava, klik = šípka):</div>
<div id="prLanes" style="display:flex;gap:4px"></div>
<div style="display:grid;grid-template-columns:auto auto;gap:4px 10px;margin-top:8px;align-items:center">
<span>Ku križovatke</span><span><button data-n="nin" data-s="-1">−</button> <b id="prIn"></b> <button data-n="nin" data-s="1">+</button></span>
<span>Protismer</span><span><button data-n="nout" data-s="-1">−</button> <b id="prOut"></b> <button data-n="nout" data-s="1">+</button></span>
<span>Dĺžka úseku</span><span><button data-n="L" data-s="-5">−</button> <b id="prL"></b> m <button data-n="L" data-s="5">+</button></span></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:8px">
<button id="pOk" class="primary">✓ Správne (medzerník)</button><button id="pNext">Ďalší (Tab)</button>
<button id="pBack">← Späť (Shift+Tab)</button><button id="pSv">Street View (G)</button>
<button id="pCam">Vycentrovať (V)</button><button id="pUndo">Vrátiť zmeny (Z)</button>
<button id="pSave" style="grid-column:span 2">Stiahnuť opravy</button></div>
<div class="kbdhelp" style="color:var(--muted);margin-top:6px"><span style="color:#ff9d2e">Oranžové</span> = pruhy ku križovatke (smer jazdy je na obrazovke hore), <span style="color:#3d8bff">modré</span> = protismer. Klávesy <b>← →</b> = počet pruhov ku križovatke, <b>Shift + ← →</b> = protismer, <b>↑ ↓</b> = dĺžka úseku. Klik na šípku v mape ju mení. <span style="color:#ffd400">Žltú guľu</span> potiahni, kde sa pruhy začínajú.</div></div>`;
  document.body.appendChild(box);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function render() {
    const imp = list.filter(a => a.s >= 2 || a.sig || a.nin > 1);
    $('prStat').textContent = `${imp.filter(a => OPR[a.id]).length}/${imp.length} · uložených ${Object.keys(OPR).length}`;
    $('prLanes').innerHTML = '';
    if (!sel) { $('prInfo').textContent = 'Nič nie je vybrané. Stlač Tab.'; draw(); return; }
    const a = ITEMS.get(sel), e = eff(sel), o = OPR[sel];
    $('prInfo').innerHTML = `<b>${esc(a.n)}</b>${a.ow ? ' · jednosmerka' : ''}${o ? ' · <span style="color:#27c24c">skontrolované' + (o.same ? ' (bez zmeny)' : ' (upravené)') + '</span>' : ''}<br>${a.why.length ? a.why.map(esc).join(' · ') : '<span style="color:var(--muted)">bez upozornenia</span>'}`;
    e.turn.forEach((t, i) => {
      const b = document.createElement('button'); b.textContent = sym(t || ''); b.style.cssText = 'flex:1;font-size:20px;padding:6px 2px;border-color:#ff9d2e';
      b.onclick = () => { b.blur(); cycle(i, 1); }; b.oncontextmenu = ev => { ev.preventDefault(); cycle(i, -1); }; $('prLanes').appendChild(b);
    });
    $('prIn').textContent = e.nin; $('prOut').textContent = e.nout; $('prL').textContent = Math.round(e.L);
    draw();
  }
  const setN = (k, v) => { if (!sel) return; if (k === 'nin') change({ nin: Math.min(6, Math.max(1, v)) }); else if (k === 'nout') change({ nout: Math.min(6, Math.max(0, v)) }); else change({ L: Math.min(Math.round(len(ITEMS.get(sel))), Math.max(12, v)) }); };
  box.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { b.blur(); if (sel) setN(b.dataset.n, eff(sel)[b.dataset.n] + (+b.dataset.s)); });
  const acts = { pOk: ok, pNext: advance, pBack: back, pSv: streetView, pCam: camTo, pUndo: reset, pSave: () => { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([JSON.stringify(OPR)], { type: 'application/json' })); l.download = 'pruhy_opravy.json'; l.click(); } };
  for (const id in acts) $(id).onclick = e => { e.currentTarget.blur(); acts[id](); };
  $('prFold').onclick = e => { e.currentTarget.blur(); const b = $('prBody'); b.style.display = b.style.display === 'none' ? '' : 'none'; };
  $('prF').onchange = e => { e.target.blur(); history = []; sel = null; advance(); };
  addEventListener('keydown', e => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    // čísla 1-7 sú vrstvy mapy (všade rovnaké), preto počty pruhov menia šípky
    const step = (k, s) => () => { if (sel) setN(k, eff(sel)[k] + s); }, side = e.shiftKey ? 'nout' : 'nin';
    const f = { ArrowLeft: step(side, -1), ArrowRight: step(side, 1), ArrowUp: step('L', 5), ArrowDown: step('L', -5), Space: ok, Enter: ok, Tab: e.shiftKey ? back : advance, KeyG: streetView, KeyV: camTo, KeyZ: reset }[e.code];
    if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); }
  }, true);
  // ---------- myš: klik na šípku, ťahanie žltej gule
  const rc = new THREE.Raycaster(), v = new THREE.Vector3(); let down = null, drag = false;
  const ray = e => { const r = canvas.getBoundingClientRect(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera); };
  function onHandle(e) { if (!handle) return false; const r = canvas.getBoundingClientRect(); v.copy(handle.position).project(camera); return v.z < 1 && Math.hypot((v.x + 1) / 2 * r.width + r.left - e.clientX, (1 - v.y) / 2 * r.height + r.top - e.clientY) < (e.pointerType === 'touch' ? 34 : 22); }
  canvas.addEventListener('pointerdown', e => { if (e.button !== 0) return; down = { x: e.clientX, y: e.clientY }; if (e.isPrimary && onHandle(e)) { drag = true; window.__grab = true; controls.enabled = false; } }, true);
  addEventListener('pointercancel', () => { drag = false; down = null; window.__grab = false; controls.enabled = true; });
  addEventListener('pointermove', e => {
    if (!drag) { if (e.target === canvas) { ray(e); canvas.style.cursor = onHandle(e) ? 'grab' : rc.intersectObjects(arrows)[0] ? 'pointer' : ''; } return; }
    const p = A.pick(e); if (!p) return; const a = ITEMS.get(sel), total = len(a); let best = 0, bd = Infinity;
    for (let s = 0; s <= total; s += 1) { const q = ptAt(a, s), d = Math.hypot(q[0] - p.x, q[1] + p.z); if (d < bd) { bd = d; best = s; } }
    setN('L', Math.round(best));
  });
  addEventListener('pointerup', e => {
    const d = down; down = null;
    if (drag) { drag = false; window.__grab = false; controls.enabled = true; return; }
    if (!d || e.target !== canvas || Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 12 : 6)) return;
    ray(e); const h = rc.intersectObjects(arrows)[0]; if (h) cycle(h.object.userData.lane, 1);
  });
  canvas.addEventListener('dblclick', e => e.stopImmediatePropagation(), true);
  if (window.__gps) window.__gps.register({
    nearest: q => {                  // príjazd ku križovatke, na ktorom (alebo pri ktorom) stojíš
      let best = null, bd = Infinity;
      for (const [id, a] of ITEMS) { const max = Math.min(60, len(a)); for (let s = 8; s <= max; s += 4) { const t = ptAt(a, s), d = Math.hypot(t[0] - q.x, t[1] - q.y); if (d < bd) { bd = d; best = id; } } }
      if (!best) return; if (sel && sel !== best) history.push(sel); select(best); window.__gps.say(`príjazd ${Math.round(bd)} m od teba`);
    },
    data: () => ({ name: 'pruhy_opravy.json', text: JSON.stringify(OPR) })
  });
  setInterval(() => { window.__orto = true; A.ortUpdate(); }, 700);
  window.__pr = { OPR, ITEMS, eff, select, get sel() { return sel; } };
  advance();
})();
