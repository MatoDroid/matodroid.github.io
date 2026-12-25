// vyhľadávanie, odchody zo zastávky, informácie o autobuse a jeho sledovanie, odkaz na miesto
window.__infoInit = X => {
  const { $, scene, camera, tiles, heightAt, target, BUS, MLOAD, canvas } = X, T = THREE, p2 = n => String(n).padStart(2, '0');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const EDITOR = /[?&](znacky|lampy|pruhy|semafor|budov)/i.test(location.search), auto = () => X.CAR.on;
  const css = document.createElement('style'); css.textContent = `
#hlad{position:relative;margin-top:10px}#hladI{width:100%;box-sizing:border-box;font:15px "Segoe UI",system-ui,sans-serif;padding:9px 34px 9px 11px;border-radius:5px;border:1px solid var(--line);background:#101714;color:var(--fg);outline:none}#hladI:focus{border-color:var(--accent)}
#hladX{position:absolute;right:2px;top:2px;width:34px;height:34px;padding:0;border:0;color:var(--muted);display:none}
#hladV{margin-top:4px;max-height:46vh;overflow:auto}#hladV button{display:block;width:100%;text-align:left;border:0;border-top:1px solid var(--line);border-radius:0;padding:8px 6px;font:14px "Segoe UI",system-ui,sans-serif}#hladV button.on,#hladV button:hover{background:#26342d}#hladV small,#ik small{color:var(--muted)}#hladV small{display:block;font-size:12px}
#ik{position:absolute;right:70px;bottom:12px;width:310px;max-height:62vh;overflow:auto;box-sizing:border-box;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:12px 14px;z-index:4;display:none}
#ik h3{margin:0 30px 4px 0;font-size:17px}#ikX{position:absolute;right:6px;top:6px;width:32px;height:32px;padding:0;border:0;color:var(--muted);font-size:16px}#ik table{width:100%;border-collapse:collapse;margin-top:6px}#ik td{padding:5px 0;border-top:1px solid var(--line);vertical-align:top}#ik td:first-child{width:42px}#ik td:last-child{text-align:right;white-space:nowrap;padding-left:8px}
#ik .l{display:inline-block;min-width:22px;text-align:center;font-weight:700;color:#fff;border-radius:4px;padding:1px 4px;text-shadow:0 1px 2px #000}#ik .t{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#pin{position:absolute;left:0;top:0;display:none;pointer-events:none;z-index:1;will-change:transform}#pin div{transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center}#pin b{background:var(--accent);color:#1a0f08;padding:4px 9px;border-radius:5px;font-size:13px;white-space:nowrap;box-shadow:0 1px 5px rgba(0,0,0,.5)}#pin i{width:0;height:0;border:7px solid transparent;border-top:12px solid var(--accent);border-bottom:0}
#sprava{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:var(--accent);color:#1a0f08;padding:8px 14px;border-radius:5px;z-index:9;display:none;max-width:90vw;box-sizing:border-box}
@media (max-width:600px){#ik{left:12px;right:12px;width:auto;max-height:46vh;bottom:12px}}body.auto #ik,body.auto #pin{display:none!important}`; document.head.append(css);
  const el = (tag, id, html) => { const e = document.createElement(tag); e.id = id; if (html) e.innerHTML = html; return e; };
  const ik = el('div', 'ik'), pin = el('div', 'pin', '<div><b></b><i></i></div>'), sprava = el('div', 'sprava'); sprava.setAttribute('role', 'status'); document.body.append(pin, ik, sprava);
  const say = t => { sprava.textContent = t; sprava.style.display = 'block'; clearTimeout(say.t); say.t = setTimeout(() => sprava.style.display = 'none', 2600); };

  // ---------------------------------------------------------------- špendlík a prelet
  let P = null; const v = new T.Vector3();
  const zem = (x, z) => { const h = heightAt(x, z); return h === h ? h : 0; };
  function spendlik(x, z, text) { P = x === null ? null : { x, z }; pin.style.display = 'none'; if (P) pin.querySelector('b').textContent = text; }
  function let_(x, z, d) {
    koniecSledovania(); if (X.walk()) X.exitWalk(); X.stop(); const s = X.camState(), y = zem(x, z), daleko = Math.hypot(x - target.x, z - target.z) > 6000;
    if (daleko) { target.set(x, y, z); X.setCam({ d, az: s.az, pol: 0.9 }); } else X.anim({ t0: performance.now(), dur: 1100, s, d1: d, az1: s.az, pol1: Math.max(0.75, Math.min(1.05, s.pol)), from: target.clone(), to: new T.Vector3(x, y, z) });
  }

  // ---------------------------------------------------------------- vyhľadávanie
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
  let H = null, nac = null, vys = [], sel = 0;
  const nacitaj = () => nac || (nac = fetch('hladanie.json?v=20261224').then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => {
    H = []; for (const [n, o, x, y, dl, a] of d.u) H.push({ n: n || o, s: n ? 'ulica · ' + o : 'obec', q: norm(n || o), o: norm(o), x, z: -y, d: Math.max(160, Math.min(900, dl * 0.9)), a, w: n ? (o === 'Spišská Nová Ves' ? 0 : 0.4) : 1, ul: 1 });
    for (const [n, dr, x, y, ad] of d.m) if (dr !== 'obec' || !d.u.some(q => !q[0] && q[1] === n)) H.push({ n, s: dr + (ad ? ' · ' + ad : ''), q: norm(n), o: norm(dr), x, z: -y, d: dr === 'miesto' ? 500 : 170, w: dr === 'miesto' ? 6 : 2 });
    const vid = new Set(); ((BUS.data && BUS.data.st) || []).forEach((s, i) => { const k = norm(s[0]); if (vid.has(k)) return; vid.add(k); H.push({ n: s[0].replace(/,(?=\S)/g, ', '), s: 'zastávka MHD', q: k, o: 'zastavka mhd', x: s[1], z: -s[2], d: 130, w: 1.5, st: i }); });
  }).catch(e => { nac = null; throw e; }));
  function hladaj(t) {
    const m = norm(t).match(/^(.*?)(?:\s+(\d[\d/ ]*[a-z]?))?$/), cele = norm(t), slova = (m[1] || cele).split(' ').filter(Boolean), cis = m[1] ? (m[2] || '').replace(/ /g, '') : ''; if (!slova.length) return [];
    const zhoda = (e, sl) => { let b = 0; const Q = ' ' + e.q, O = ' ' + e.o; for (const w of sl) { if (Q.includes(' ' + w)) b += 0; else if (Q.includes(w)) b += 3; else if (O.includes(' ' + w)) b += 2; else return null; } return b + e.w + (e.q.startsWith(sl.join(' ')) ? 0 : 1.5) + (e.q === sl.join(' ') ? -2 : 0) + e.q.length / 100; };
    const R = [];
    for (const e of H) {
      const cb = cis ? zhoda(e, cele.split(' ')) : null; if (cb !== null) R.push([cb - 1, e]);
      const b = zhoda(e, slova); if (b === null) continue; if (!cis) { R.push([b, e]); continue; } if (!e.ul) continue;
      let k = 0; for (let i = 0; i < e.a.length && k < 5; i += 3) { const c = e.a[i].toLowerCase(), or = c.split('/').pop(); const z = or === cis ? -4.5 : c === cis || c.split('/')[0] === cis ? -4 : c.split('/').some(q => q.startsWith(cis)) ? -1 : null; if (z === null) continue; k++; R.push([b + z, { n: e.n + ' ' + e.a[i], s: 'adresa' + e.s.slice(e.s.indexOf(' · ') < 0 ? 99 : e.s.indexOf(' · ')), x: e.a[i + 1], z: -e.a[i + 2], d: 110 }]); }
      if (!k) R.push([b + 2, e]);
    }
    return R.sort((a, b) => a[0] - b[0]).slice(0, 9).map(r => r[1]);
  }
  const box = el('div', 'hlad', '<input id="hladI" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Hľadaj ulicu, adresu, miesto…" aria-label="Hľadať v mape"><button id="hladX" aria-label="Vymazať">✕</button><div id="hladV"></div>');
  $('pbody').prepend(box); const I = $('hladI'), V = $('hladV');
  function ukaz() { V.innerHTML = vys.length ? vys.map((e, i) => `<button data-i="${i}" class="${i === sel ? 'on' : ''}">${esc(e.n)}<small>${esc(e.s)}</small></button>`).join('') : I.value.trim() ? '<small style="display:block;padding:8px 6px">Nič som nenašiel.</small>' : ''; $('hladX').style.display = I.value ? 'block' : 'none'; }
  function obnov() { const t = I.value; if (!t.trim()) { vys = []; return ukaz(); } nacitaj().then(() => { if (I.value !== t) return; vys = hladaj(t); sel = 0; ukaz(); }).catch(() => { V.innerHTML = '<small style="display:block;padding:8px 6px">Zoznam sa nepodarilo načítať, skús znova.</small>'; }); }
  function chod(e) { if (!e) return; I.blur(); if (innerWidth <= 600 && !$('panel').classList.contains('min')) $('btnMin').click(); vys = []; I.value = e.n; ukaz(); V.innerHTML = ''; let_(e.x, e.z, e.d); zavri(); if (e.st !== undefined) zastavka(e.st); else spendlik(e.x, e.z, e.n); }
  I.addEventListener('focus', () => { nacitaj().catch(() => { }); I.select(); }); I.addEventListener('input', obnov); $('hladX').onclick = () => { I.value = ''; vys = []; ukaz(); spendlik(null); I.focus(); };
  I.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (vys.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : vys.length - 1)) % vys.length; ukaz(); V.querySelector('.on').scrollIntoView({ block: 'nearest' }); } } else if (e.key === 'Enter') chod(vys[sel]); else if (e.key === 'Escape') { I.blur(); } });
  I.addEventListener('keyup', e => e.stopPropagation()); V.addEventListener('click', e => { const b = e.target.closest('button'); if (b) chod(vys[+b.dataset.i]); });

  // ---------------------------------------------------------------- karta: zastávka a autobus
  let K = null;   // {typ:'st', i} | {typ:'bus', k}
  const farba = l => '#' + (X.LCOL[l] || 0x607d8b).toString(16).padStart(6, '0'), hod = t => p2(Math.floor(t / 60) % 24) + ':' + p2(t % 60), nazov = s => s.replace(/,(?=\S)/g, ', ');
  function zavri() { K = null; ik.style.display = 'none'; koniecSledovania(); spendlik(null); }
  function karta(html) { const sc = ik.scrollTop; ik.innerHTML = '<button id="ikX" aria-label="Zavrieť">✕</button>' + html; ik.style.display = 'block'; ik.scrollTop = sc; $('ikX').onclick = zavri; }
  function odchody(st, kolko) {
    const d = BUS.data, now = X.busClock(), m = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60, out = [];
    for (let den = 0; den < 8 && out.length < kolko; den++) { const D = new Date(now); D.setDate(D.getDate() + den); D.setHours(12); const L = []; for (const [k, zi] of st[3]) { const tr = d.trips[k]; if (zi === tr.t.length - 1 || !X.premava(tr, D)) continue; const t = tr.t[zi]; if (!den && t < m - 0.4) continue; L.push({ k, tr, t, den, D }); } L.sort((a, b) => a.t - b.t); if (den && out.length) break; out.push(...L); }
    return out.slice(0, kolko);
  }
  function kresli() {
    if (!K || !BUS.data) return; const d = BUS.data;
    if (K.typ === 'st') {
      const st = d.st[K.i], O = odchody(st, 8), c = X.busClock(), m = c.getHours() * 60 + c.getMinutes() + c.getSeconds() / 60, den = O.length && O[0].den;
      karta(`<h3>🚏 ${esc(nazov(st[0]))}</h3><small>Odchody podľa cestovného poriadku · v mape je ${p2(c.getHours())}:${p2(c.getMinutes())}</small>` + (O.length ? (den ? `<div style="margin-top:8px">Dnes už nič nejde. Najbližšie ${den === 1 ? 'zajtra' : O[0].D.toLocaleDateString('sk', { weekday: 'long', day: 'numeric', month: 'numeric' })}:</div>` : '') + '<table>' + O.map(o => { const z = Math.max(0, Math.floor(o.t - m)); return `<tr><td><span class="l" style="background:${farba(o.tr.l)}">${esc(o.tr.l)}</span></td><td>${esc(nazov(o.tr.k))}</td><td><b>${hod(o.t)}</b>${o.den ? '' : `<br><small>${z < 1 ? 'teraz' : z < 60 ? 'o ' + z + ' min' : 'o ' + Math.floor(z / 60) + ' h ' + z % 60 + ' min'}</small>`}</td></tr>`; }).join('') + '</table>' : '<div style="margin-top:8px">Odtiaľto v najbližších dňoch nič neodchádza (konečná zastávka).</div>'));
    } else {
      const tr = d.trips[K.k], g = BUS.act.get(K.k); if (!g && !(tr._ls >= 0)) { zavri(); return say('Autobus dorazil na konečnú.'); }
      const s = tr._ls === undefined ? 0 : tr._ls; let i = tr.s.findIndex(q => q > s + 3); const c = X.busClock(), e = X.tripEcv(tr, c), typ = { urbanway: 'Iveco Urbanway 12M', rosero: 'Iveco Rošero First', crossway: 'Iveco Crossway LE', sor: 'SOR NB 12 City' }[d.typy && d.typy[e]];
      const dalsie = i < 0 ? [] : tr.t.map((t, j) => j).slice(i, i + 5);
      karta(`<h3><span class="l" style="background:${farba(tr.l)}">${esc(tr.l)}</span> smer ${esc(nazov(tr.k))}</h3><small>${typ ? typ + ' · ' : ''}poloha podľa cestovného poriadku</small>` + (dalsie.length ? '<table>' + dalsie.map((j, n) => `<tr><td>${n ? '' : '<small>ďalšia</small>'}</td><td>${n ? '' : '<b>'}${esc(nazov(d.z[tr.z[j]]))}</td><td>${hod(tr.t[j])}</td></tr>`).join('') + '</table>' : '') + `<div class="t"><button class="primary" id="ikS">${sled ? 'Prestať sledovať' : 'Zviezť sa s ním'}</button></div>`);
      $('ikS').onclick = () => { if (sled) koniecSledovania(); else sleduj(K.k); kresli(); };
    }
  }
  function zastavka(i) { zavri(); K = { typ: 'st', i }; const s = BUS.data.st[i]; spendlik(s[1], -s[2], nazov(s[0])); ik.scrollTop = 0; kresli(); }
  function autobus(k) { zavri(); K = { typ: 'bus', k }; ik.scrollTop = 0; kresli(); }
  setInterval(() => { if (K && !ik.matches(':active')) kresli(); }, 1000);

  // ---------------------------------------------------------------- sledovanie autobusu: kamera ide s ním a otáča sa podľa cesty
  let sled = null;
  function koniecSledovania() { sled = null; }
  function sleduj(k) {
    const g = BUS.act.get(k); if (!g) return say('Autobus je teraz príliš ďaleko.'); if (X.walk()) X.exitWalk(); X.stop();
    const h = g.rotation.y, c = Math.cos(h), s = -Math.sin(h); target.set(g.position.x + c * 6, g.position.y + 2, g.position.z + s * 6); X.setCam({ d: 26, az: Math.atan2(-c, -s), pol: 1.2 }); sled = { k, x: target.x, z: target.z, y: target.y, h };
  }
  function krok() {
    if (sled) {
      const g = BUS.act.get(sled.k);
      if (!g || X.walk() || auto()) koniecSledovania();
      else {
        const h = g.rotation.y, c = Math.cos(h), s = -Math.sin(h), nx = g.position.x + c * 6, nz = g.position.z + s * 6, dx = nx - sled.x, dz = nz - sled.z, y = sled.y + (g.position.y + 2 - sled.y) * 0.2, dy = y - sled.y;
        target.x += dx; target.y += dy; target.z += dz; camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
        const da = Math.atan2(Math.sin(h - sled.h), Math.cos(h - sled.h)) * 0.06, ox = camera.position.x - target.x, oz = camera.position.z - target.z, ca = Math.cos(da), sa = Math.sin(da);
        camera.position.x = target.x + ox * ca + oz * sa; camera.position.z = target.z - ox * sa + oz * ca; camera.lookAt(target); camera.updateMatrixWorld(); Object.assign(sled, { x: nx, y, z: nz, h: sled.h + da });
        const zh = heightAt(camera.position.x, camera.position.z); if (zh === zh && camera.position.y < zh + 2) camera.position.y = zh + 2;
      }
    }
    if (P && !auto()) {
      v.set(P.x, zem(P.x, P.z) + 4, P.z); const dl = v.distanceTo(camera.position); v.project(camera); const ok = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && dl > 3; pin.style.display = ok ? 'block' : 'none';
      if (ok) pin.style.transform = `translate(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - v.y) / 2 * innerHeight).toFixed(1)}px)`;
    }
  }

  // ---------------------------------------------------------------- ťuknutie do mapy
  const rc = new T.Raycaster(), n2 = new T.Vector2(); let dole = null;
  function luc(x, y) { const r = canvas.getBoundingClientRect(); n2.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); rc.setFromCamera(n2, camera); rc.near = 0; rc.far = 5000; }
  function zakryte(p) {   // je medzi kamerou a bodom budova alebo kopec?
    const o = camera.position, d = p.clone().sub(o), L = d.length(); d.normalize(); for (let t = 5; t < L - 6; t += Math.max(3, L / 120)) { const h = heightAt(o.x + d.x * t, o.z + d.z * t); if (h === h && o.y + d.y * t < h - 0.5) return true; }
    const S = []; tiles.forEach(t => { if (t.obj && t.obj.visible) t.obj.traverse(m => { if (m.isMesh && m.visible && /^Budova/.test(m.material.name || '')) S.push(m); }); }); for (const n in MLOAD) if (MLOAD[n] && MLOAD[n].isObject3D && MLOAD[n].visible) S.push(MLOAD[n]);
    rc.set(o, d); rc.near = 0; rc.far = Math.max(1, L - 4); return rc.intersectObjects(S, true).length > 0;
  }
  function tuk(x, y, dotyk) {
    if (!BUS.data) return; const r = canvas.getBoundingClientRect(), px = p => { v.copy(p).project(camera); return v.z < 1 ? Math.hypot((v.x + 1) / 2 * r.width + r.left - x, (1 - v.y) / 2 * r.height + r.top - y) : 1e9; }, tol = dotyk ? 30 : 18; let b = null;
    if (BUS.on) { luc(x, y); BUS.act.forEach((g, k) => { if (!g.visible) return; const h = rc.intersectObject(g, true); let q = h.length ? 0 : 1e9; if (q) { const c = g.rotation.y; q = px(new T.Vector3(g.position.x + Math.cos(c) * 6, g.position.y + 1.6, g.position.z - Math.sin(c) * 6)); } const dl = g.position.distanceTo(camera.position); if (q < tol && (!b || q < b.q || q === b.q && dl < b.dl)) b = { q, dl, k, p: new T.Vector3(g.position.x, g.position.y + 2, g.position.z) }; }); }
    if (b && !zakryte(b.p)) return autobus(b.k); b = null;
    if ($('lStop').checked) (BUS.data.st || []).forEach((s, i) => { const dx = s[1] - camera.position.x, dz = -s[2] - camera.position.z; if (dx * dx + dz * dz > 640000) return; const g = zem(s[1], -s[2]); for (const h of [0.6, 1.6, 2.6]) { const p = new T.Vector3(s[1], g + h, -s[2]), q = px(p); if (q < tol && (!b || q < b.q)) b = { q, i, p }; } });
    if (!b && $('lStop').checked) {   // klik na prístrešok: najbližší stĺpik do 18 m
      luc(x, y); rc.far = 800; const S = []; tiles.forEach(t => { if (t.st && t.st.isObject3D && t.st.visible) S.push(t.st); }); const h = rc.intersectObjects(S, true)[0];
      if (h) { let d = 18; BUS.data.st.forEach((s, i) => { const e = Math.hypot(s[1] - h.point.x, -s[2] - h.point.z); if (e < d) { d = e; b = { i, p: h.point.clone() }; } }); }
    }
    if (b && !zakryte(b.p)) return zastavka(b.i);
    if (K && !sled) zavri();
  }
  if (!EDITOR) {
    canvas.addEventListener('pointerdown', e => { dole = dole && e.pointerType === 'touch' && !e.isPrimary ? { viac: 1 } : { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', e => { const d = dole; if (!e.isPrimary) return; dole = null; if (!d || d.viac || e.button > 0 || auto() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 400) return; tuk(e.clientX, e.clientY, e.pointerType === 'touch'); });
    addEventListener('keydown', e => { if (e.code === 'Escape' && (K || P)) zavri(); });
  }

  // ---------------------------------------------------------------- odkaz na miesto: #m=x,z,vzdialenosť,smer,náklon  alebo  #p=x,y,z,smer,náklon (pešo)
  const r1 = n => Math.round(n * 10) / 10, r3 = n => Math.round(n * 1000) / 1000;
  function odkaz() { let h; if (X.walk()) { const w = X.view, p = camera.position; h = 'p=' + [r1(p.x), r1(p.y), r1(p.z), r3(w.yaw), r3(w.pitch)]; } else { const s = X.camState(); h = 'm=' + [r1(target.x), r1(target.z), r1(s.d), r3(s.az), r3(s.pol)]; } return location.origin + location.pathname + (/[?&]realita/i.test(location.search) ? '?realita' : '') + '#' + h; }
  function otvor() {
    const m = location.hash.match(/^#([mp])=([-\d.,]+)$/); if (!m) return false; const a = m[2].split(',').map(Number); if (a.length !== 5 || !a.every(isFinite) || Math.abs(a[0]) > 6000 || heightAt(a[0], m[1] === 'm' ? a[1] : a[2]) !== heightAt(a[0], m[1] === 'm' ? a[1] : a[2])) return false;
    zavri(); X.stop(); if (m[1] === 'm') { if (X.walk()) X.exitWalk(); target.set(a[0], zem(a[0], a[1]), a[1]); X.setCam({ d: Math.max(3, Math.min(16000, a[2])), az: a[3], pol: Math.max(0.02, Math.min(1.555, a[4])) }); }
    else { if (!X.enterWalk(a[0], a[2], a[3], a[1] - X.EYE)) return false; X.view.pitch = Math.max(-1.3, Math.min(1.3, a[4])); X.look(); }
    window.__pohladDany = true; history.replaceState(null, '', location.pathname + location.search); return true;
  }
  async function zdielaj() {
    const u = odkaz(); if (X.touch() && navigator.share) { try { await navigator.share({ title: 'Spišská Nová Ves 3D', url: u }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(u); say('Odkaz na toto miesto je skopírovaný.'); } catch (e) { prompt('Skopíruj odkaz:', u); }
  }
  const bO = el('button', 'btnOdkaz', '🔗 Odkaz na miesto'); $('btnHome').after(bO); bO.onclick = zdielaj; addEventListener('hashchange', otvor); otvor();
  window.__info = { hladaj: async t => { await nacitaj(); return hladaj(t); }, chod, zastavka, autobus, odchody, odkaz, tuk, sleduj, stav: () => ({ K, sled, P }) };
  return { krok };
};
