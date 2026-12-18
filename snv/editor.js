// Editor na kontrolu a opravu polohy/natočenia: ?znacky (dopravné značky), ?lampy (verejné osvetlenie) alebo ?lampy&znacky (oboje naraz).
// Opravy sa ukladajú vždy oddelene (znacky_opravy / lampy_opravy), aj keď sa upravuje spolu.
// Dáta: znacky.json / lampy_body.json + *_kontrola.json (upozornenia) + *_opravy.json (publikované opravy) + localStorage.
// Výstup: súbor znacky_opravy.json / lampy_opravy.json; do mapy ho zapracuje praca/20_znacky.py resp. praca/15_lampy.py.
(async function () {
  const KINDS = ['znacky', 'lampy'].filter(k => new RegExp('[?&]' + k, 'i').test(location.search));
  if (!KINDS.length) return;
  const BOTH = KINDS.length === 2, HAS_L = KINDS.includes('lampy'), HAS_S = KINDS.includes('znacky');
  while (!window.__app || !window.__app.pick) await new Promise(r => setTimeout(r, 200));
  const A = window.__app, { scene, camera, controls, heightAt } = A;
  const canvas = document.getElementById('c');
  const getJ = async (u, d) => { try { const r = await fetch(u + '?v=' + Date.now()); return r.ok ? await r.json() : d; } catch (e) { return d; } };
  const ITEMS = new Map(), OPR = {}, PUB = {}, KON = {}, KOF = new Map();     // KOF: id -> 'znacky' | 'lampy'
  for (const kind of KINDS) {
    const base = await getJ(kind === 'znacky' ? 'znacky.json' : 'lampy_body.json', []);
    Object.assign(KON, await getJ(kind + '_kontrola.json', {}));
    const pub = await getJ(kind + '_opravy.json', {});
    let local = {}; try { local = JSON.parse(localStorage.getItem(kind + '_opravy') || '{}'); } catch (e) { }
    base.forEach(o => { ITEMS.set(o.id, o); KOF.set(o.id, kind); });
    if (kind === 'lampy') (await getJ('stlpy.json', [])).forEach(o => { ITEMS.set(o.id, { id: o.id, x: o.x, y: o.y, a: 0, c: o.cislo, ul: o.ul, pole: 1 }); KOF.set(o.id, kind); });   // stĺpy el. vedenia (bez svietidla)
    if (kind === 'lampy') for (const id in local) { const q = pub[id], l = local[id]; if (q && q.s && !l.s && !l.del && l.x === q.x && l.y === q.y) delete local[id]; }
    // novšie zverejnená oprava prekryje staršiu kópiu v prehliadači (pôvodné ostanú v *_opravy_zaloha)
    if (Object.keys(pub).length) try {
      const seen = JSON.parse(localStorage.getItem(kind + '_pub') || 'null');
      const old = Object.keys(local).filter(id => pub[id] && (!seen || JSON.stringify(pub[id]) !== JSON.stringify(seen[id])));
      if (old.some(id => JSON.stringify(pub[id]) !== JSON.stringify(local[id]))) localStorage.setItem(kind + '_opravy_zaloha', JSON.stringify(local));
      for (const id of old) delete local[id];
      localStorage.setItem(kind + '_pub', JSON.stringify(pub));
    } catch (e) { }
    const all = Object.assign({}, pub, local);
    for (const id in all) { KOF.set(id, kind); if (id[0] === 'n' && !ITEMS.has(id) && all[id].x !== undefined) ITEMS.set(id, Object.assign({ id }, all[id])); }
    Object.assign(OPR, all); Object.assign(PUB, pub);
  }
  const isSign = id => KOF.get(id) === 'znacky';
  const KRI = HAS_S ? await getJ('krizovatky.json', { j: [], g: {} }) : null;   // križovatky pre značku 510 (praca/27_krizovatky510.py)
  const LAMPB = HAS_S && !HAS_L ? (await getJ('lampy_body.json', [])).filter(b => !b.off) : [];   // na pripínanie značiek v ?znacky
  const eff = id => Object.assign({}, ITEMS.get(id), OPR[id]);
  const oprOf = kind => Object.fromEntries(Object.entries(OPR).filter(([id]) => KOF.get(id) === kind));
  const save = () => { try { for (const k of KINDS) localStorage.setItem(k + '_opravy', JSON.stringify(oprOf(k))); } catch (e) { alert('Nepodarilo sa uložiť v prehliadači – stiahni si súbor.'); } };
  // ?lampy&sada / ?znacky&sada: kalibračná sada (*_sada.json) - položky po poradí, "hotové" = natočené alebo potvrdené (príznak s)
  // súbor sady: [id, ...] alebo {kolo: 2, ids: [...]} - pri novom kole sa skôr potvrdené položky rátajú znova ako nevybavené
  const SF = !BOTH && /[?&]sada/i.test(location.search) ? await getJ(KINDS[0] + '_sada.json', []) : null;
  const SADA = SF ? (SF.ids || SF).filter(id => ITEMS.has(id)) : null, KOLO = SF && SF.kolo || 1;
  const reviewed = id => !!OPR[id] && (!SADA || OPR[id].s === KOLO || !!OPR[id].del);

  // vrstvy: skry pôvodné značky/lampy a stromy, nech nezavadzajú
  const uncheck = id => { const c = document.getElementById(id); if (c && c.checked) { c.checked = false; c.dispatchEvent(new Event('change')); } };
  if (HAS_S) uncheck('lDz'); if (HAS_L) uncheck('lLamp'); uncheck('lTree'); uncheck('lBus');
  const bm = document.getElementById('btnMin'); if (bm && !document.getElementById('panel').classList.contains('min')) bm.click();

  // ---------- kreslenie
  const root = new THREE.Group(); scene.add(root);
  const shown = new Map();
  const RING = new THREE.RingGeometry(0.45, 0.9, 28); RING.rotateX(-Math.PI / 2);
  const EDGE = new THREE.RingGeometry(0.33, 1.04, 28); EDGE.rotateX(-Math.PI / 2);   // tmavý lem, nech kruh vidno aj na svetlom ortofote
  const MAT = {}; const mat = c => MAT[c] || (MAT[c] = new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 1 }));
  const colorOf = id => reviewed(id) ? (OPR[id].del ? 0x777777 : 0x00e640) : ITEMS.get(id) && ITEMS.get(id).pole ? 0xff8a00 : (SADA ? SADA.includes(id) : KON[id]) ? 0xff1414 : 0x0057ff;   // stĺpy nekontrolované = oranžová; po kontrole zelená, zmazané sivá
  const POLEG = new THREE.CylinderGeometry(0.07, 0.11, 1, 8); POLEG.translate(0, 0.5, 0);
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const POLEM = new THREE.MeshLambertMaterial({ color: 0x55585c }), HEADM = new THREE.MeshLambertMaterial({ color: 0xd8d8c8, emissive: 0x555540 });
  function lamp(p) {
    const g = new THREE.Group(), H = Math.min(Math.max(+p.h || 6, 3), 16), arm = +p.l >= 0.3 ? +p.l : 0;
    const pole = new THREE.Mesh(POLEG, POLEM); pole.scale.y = H; g.add(pole);
    if (arm) { const b = new THREE.Mesh(BOX, POLEM); b.scale.set(0.07, 0.07, arm); b.position.set(0, H, arm / 2); g.add(b); }
    const hd = new THREE.Mesh(BOX, HEADM); hd.scale.set(0.24, 0.12, 0.7); hd.position.set(0, H + 0.08, arm + (arm ? 0.2 : 0.1)); g.add(hd);
    const pa = +p.a || 0; g.rotation.y = Math.atan2(Math.cos(pa), -Math.sin(pa));   // stĺpy nemajú smer (a) -> 0, inak by bola NaN a nedali sa vybrať
    return g;
  }
  function make(id) {
    const p = eff(id), g = new THREE.Group();
    if (!p.del) g.add(isSign(id) ? A.makePost(p) : lamp(p));
    const e = new THREE.Mesh(EDGE, mat(0x101010)); e.renderOrder = 996; e.position.y = 0.19; g.add(e);
    const r = new THREE.Mesh(RING, mat(colorOf(id))); r.renderOrder = 997; r.position.y = 0.2; g.add(r);
    g.traverse(o => { if (o.isMesh && o.renderOrder < 20) o.renderOrder = 20; });   // stĺpiky kresliť až po ortofote
    g.userData.id = id; return g;
  }
  function place(g, p) { const h = heightAt(p.x, -p.y); g.position.set(p.x, h === h ? h : 0, -p.y); g.visible = h === h; }
  function redraw(id) { const o = shown.get(id); if (o) { root.remove(o); shown.delete(id); } const p = eff(id); if (p.x === undefined) return; const g = make(id); place(g, p); root.add(g); shown.set(id, g); }
  const arrow = new THREE.Group();
  { const m = mat(0xffd400);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 5), m); b.position.z = 2.5;
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 12), m); c.rotation.x = Math.PI / 2; c.position.z = 5.5;
    const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.1, 28), m); r.rotation.x = -Math.PI / 2;
    arrow.add(b, c, r); arrow.traverse(o => o.renderOrder = 999); scene.add(arrow); }
  const KNOB = 6.4;                 // vzdialenosť otočného gombíka od stĺpika (pri mierke 1)
  const knobM = new THREE.MeshBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true, opacity: 0.95 });
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 14), knobM); knob.position.z = KNOB; knob.renderOrder = 1000; arrow.add(knob);
  // gombík na kruhu kolmo na výložník (nie na strane, kde je číslo lampy): klik = výložník sa otočí o 180°
  const flip = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), knobM); flip.position.x = 2.4; flip.renderOrder = 1000; arrow.add(flip);
  // číslo vybranej lampy priamo na mape; hneď za plátnom, aby ho panely prekryli
  const tag = document.createElement('div'); tag.id = 'edTag';
  tag.style.cssText = 'position:fixed;left:0;top:0;display:none;pointer-events:none;white-space:nowrap;font:bold 17px system-ui,sans-serif;color:#ffd400;background:rgba(0,0,0,.82);border:2px solid #ffd400;border-radius:8px;padding:2px 9px';
  canvas.after(tag);
  const tv = new THREE.Vector3(), tk = new THREE.Vector3();
  function placeTag() {             // na opačnú stranu od šípky, nech nezakrýva otočný gombík
    tv.copy(arrow.position).project(camera);
    if (!arrow.visible || !tag.textContent || tv.z > 1) { tag.style.display = 'none'; return; }
    knob.getWorldPosition(tk).project(camera); tag.style.display = 'block';
    const W = innerWidth / 2, H = innerHeight / 2, x = (tv.x + 1) * W, y = (1 - tv.y) * H;
    let dx = x - (tk.x + 1) * W, dy = y - (1 - tk.y) * H; const n = Math.hypot(dx, dy);
    if (n < 1) { dx = 0; dy = -1; } else { dx /= n; dy /= n; }
    const r = 26 + Math.abs(dx) * tag.offsetWidth / 2 + Math.abs(dy) * tag.offsetHeight / 2;
    tag.style.transform = `translate(${Math.round(x + dx * r - tag.offsetWidth / 2)}px,${Math.round(y + dy * r - tag.offsetHeight / 2)}px)`;
  }
  // veľkosť šípky podľa vzdialenosti kamery, aby sa dala vždy chytiť
  // miniatúra tabule vedľa značky v pohľade zhora (tabuľa je zvislá, zhora ju nevidno)
  const thumb = document.createElement('div');
  thumb.style.cssText = 'position:fixed;left:0;top:0;display:none;pointer-events:none;flex-direction:column;gap:4px;background:rgba(0,0,0,.7);border:2px solid #ffd400;border-radius:6px;padding:3px';
  canvas.after(thumb);
  let thumbKey = '';
  function placeThumb() {
    const ok = arrow.visible && sel && isSign(sel) && view === 'top' && !mode;
    if (!ok) { thumb.style.display = 'none'; thumbKey = ''; return; }
    const codes = eff(sel).k || [], key = sel + '|' + codes.join(';');
    if (key !== thumbKey) {
      thumbKey = key; thumb.innerHTML = '';
      for (const c of codes) {
        const m = A.dzMaterial(c), src = m && m.front && m.front.map && m.front.map.image;
        if (!src || !src.width) continue;
        const cv = document.createElement('canvas'), w = 64, h = Math.max(16, Math.round(64 * m.h / m.w));
        cv.width = w; cv.height = h; cv.style.cssText = `display:block;width:${w}px;height:${h}px`;
        cv.getContext('2d').drawImage(src, 0, 0, w, h); thumb.appendChild(cv);
      }
      if (!thumb.childNodes.length) { thumb.style.display = 'none'; return; }
    }
    const v = arrow.position.clone().project(camera);
    if (v.z > 1) { thumb.style.display = 'none'; return; }
    thumb.style.display = 'flex';
    const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
    thumb.style.transform = `translate(${Math.round(x + 34)}px,${Math.round(y - thumb.offsetHeight / 2)}px)`;
  }
  function fit() { if (arrow.visible) arrow.scale.setScalar(Math.min(4, Math.max(0.35, camera.position.distanceTo(arrow.position) / 34))); placeTag(); placeThumb(); requestAnimationFrame(fit); }
  requestAnimationFrame(fit);   // až po deklarácii sel (inak TDZ chyba zastaví celý editor)

  // ---------- výber a poradie
  let sel = null, mode = '', view = 'top', history = [];
  const minScore = () => +$('edMin').value;
  const inQueue = id => { if (BOTH && $('edKind').value && KOF.get(id) !== $('edKind').value) return false; const f = $('edFilter').value; if (f === 'all') return true; if (reviewed(id)) return false; return f === 'new' || (KON[id] && KON[id].s >= minScore()); };
  function nextId(from, skip = new Set(history)) {     // navštívené sa preskočia, kým ostáva niečo nenavštívené
    if (SADA) { const i = SADA.indexOf(from); for (let n = 1; n <= SADA.length; n++) { const id = SADA[(i + n) % SADA.length]; if (id !== from && !reviewed(id)) return id; } return null; }
    const G = window.__gps;           // v teréne sa berie najbližšia k tebe, nie k predošlej položke
    const p = G && G.pos ? G.pos : from ? eff(from) : { x: controls.target.x, y: -controls.target.z };
    let best = null, bd = Infinity;
    const worst = $('edOrder').value === 'worst';
    for (const id of ITEMS.keys()) {
      if (id === from || !inQueue(id) || skip.has(id)) continue;
      const q = eff(id); let d = Math.hypot(q.x - p.x, q.y - p.y);
      if (worst) d -= (KON[id] ? KON[id].s : 0) * 1e6;
      if (d < bd) { bd = d; best = id; }
    }
    return best || (skip.size ? nextId(from, new Set()) : null);
  }
  function camTo() {
    if (!sel) return; const p = eff(sel); let h = heightAt(p.x, -p.y); if (h !== h) h = controls.target.y;
    const SIGN = isSign(sel);
    if (view === 'top') { controls.target.set(p.x, h, -p.y); camera.position.set(p.x, h + (SIGN ? 32 : 45), -p.y + 6); }
    else { const d = SIGN ? 13 : 24, e = SIGN ? 2.2 : 3.5; controls.target.set(p.x, h + (SIGN ? 2.2 : 4), -p.y); camera.position.set(p.x + Math.cos(p.a) * d, h + e + 0.3 + (SIGN ? 0 : 1), -(p.y + Math.sin(p.a) * d)); }
    controls.update();
  }
  function panTo() {                 // len posunie mapu; priblíženie a uhol pohľadu ostanú, ako si ich nastavil
    if (view !== 'top' || camera.position.distanceTo(controls.target) > 150) return camTo();
    const p = eff(sel); let h = heightAt(p.x, -p.y); if (h !== h) h = controls.target.y;
    const d = new THREE.Vector3(p.x, h, -p.y).sub(controls.target); controls.target.add(d); camera.position.add(d); controls.update();
  }
  function select(id, move) { sel = id; mode = ''; if (HAS_S) armsG.clear(); render(); if (!move) return; if (window.__gps && window.__gps.look) { const q = eff(id); window.__gps.look(q.x, q.y); } const go = move === 'pan' ? panTo : camTo; go(); setTimeout(() => { if (sel === id) go(); }, 1200); }
  function advance() { const prev = sel, first = !prev && !history.length; if (prev) history.push(prev); const n = nextId(prev); if (n) select(n, first ? true : 'pan'); else { sel = null; render(); } }
  const autoNext = () => $('edAuto').checked;

  // ---------- úpravy
  const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(Math.atan2(Math.sin(v), Math.cos(v)) * 1000) / 1000;
  const gid = q => q.g || q.id;       // svietidlá (ramená) jedného stĺpa majú spoločné g; osamelá lampa je sama sebou
  const mates = p => [...ITEMS.values()].filter(q => !isSign(q.id) && gid(q) === gid(p)).map(q => q.id);
  const dead = id => !!(OPR[id] && OPR[id].del);
  const keep = q => Object.fromEntries(['h', 'l', 'g', 'c', 'ul', 'rvo'].filter(f => q[f] !== undefined).map(f => [f, q[f]]));   // údaje pridaného ramena
  // poradie svietidla na stĺpe; zmazané („Neexistuje“) sa nerátajú, len sa na ne upozorní
  function arms(id, p) {
    const all = mates(p), live = all.filter(i => !dead(i)), gone = Math.max(p.n || 0, all.length) - live.length;
    return (live.length > 1 && live.includes(id) ? ' (' + (live.indexOf(id) + 1) + '/' + live.length + ')' : '') + (gone > 0 ? ' · zmazané svietidlá: ' + gone : '');
  }
  function armChips() {              // prepínanie medzi výložníkmi stĺpa
    if (!sel || isSign(sel)) return ''; const live = mates(eff(sel)).filter(i => !dead(i)); if (live.length < 2) return '';
    return '<div>Výložník ' + live.map((i, n) => `<button data-arm="${esc(i)}" style="padding:1px 9px${i === sel ? ';background:var(--accent)' : ''}">${n + 1}${reviewed(i) ? ' ✓' : ''}</button>`).join(' ') + '</div>';
  }
  function edit(patch, keepOpen) {
    if (!sel) return; const p = eff(sel), SIGN = isSign(sel);
    const o = { x: p.x, y: p.y, a: p.a }; if (SIGN) o.k = p.k;
    if (SIGN && p.lp !== undefined) o.lp = 'x' in patch && !('lp' in patch) ? '' : p.lp;
    if (sel[0] === 'n' && !SIGN) Object.assign(o, keep(p));
    Object.assign(o, patch, { ok: 1 }); delete o.del;
    if (OPR[sel] && OPR[sel].s) o.s = OPR[sel].s;
    if ((!SIGN || SADA) && (o.s && !SADA || 'a' in patch || !Object.keys(patch).length)) o.s = KOLO;
    OPR[sel] = o; redraw(sel);
    if (!SIGN && ('x' in patch)) for (const id of mates(p)) if (id !== sel && !dead(id)) {   // presun = celý stĺp
      const q = eff(id); OPR[id] = Object.assign({ x: o.x, y: o.y, a: q.a, ok: 1 }, q.s ? { s: q.s } : {}, id[0] === 'n' ? keep(q) : {}); redraw(id);
    }
    if (!SIGN && HAS_S && 'x' in patch) { const on = new Set(mates(p));      // pripnuté značky idú so stĺpom
      for (const id of ITEMS.keys()) if (isSign(id) && on.has(eff(id).lp) && !(OPR[id] && OPR[id].del)) { const q = eff(id); OPR[id] = { x: o.x, y: o.y, a: q.a, k: q.k, lp: q.lp, ok: 1 }; redraw(id); } }
    save(); render();
  }
  const rotate = deg => sel && edit({ a: r3(eff(sel).a + deg * Math.PI / 180) });
  function nudge(dx, dy) {           // posun v smere obrazovky (dx doprava, dy dopredu)
    if (!sel) return; const p = eff(sel), f = new THREE.Vector3(); camera.getWorldDirection(f);
    let fx = f.x, fy = -f.z; const n = Math.hypot(fx, fy); if (n < 0.05) { fx = 0; fy = 1; } else { fx /= n; fy /= n; }
    edit({ x: r2(p.x + fx * dy + fy * dx), y: r2(p.y + fy * dy - fx * dx) });
  }
  const confirmOk = () => { if (!sel) return; if (!reviewed(sel) || OPR[sel].del) edit({}); if (autoNext()) advance(); else render(); };
  function drop(id) {                // zmaže položku; ešte nezverejnenú pridanú úplne, ostatné označí
    if (id[0] === 'n' && !PUB[id] && !KON[id]) { delete OPR[id]; ITEMS.delete(id); const g = shown.get(id); if (g) root.remove(g); shown.delete(id); }
    else { OPR[id] = { del: 1 }; redraw(id); }
    save();
  }
  const del = () => { if (!sel) return; const id = sel; drop(id); if (!ITEMS.has(id)) sel = null; if (autoNext()) advance(); else render(); };
  function addArm() {                // ďalší výložník na tom istom stĺpe, natočený oproti vybranému
    if (!sel || isSign(sel) || dead(sel)) return; const p = eff(sel), id = 'n' + Date.now().toString(36);
    const o = Object.assign(keep(p), { x: p.x, y: p.y, a: r3(p.a + Math.PI), h: p.h || 6, l: +p.l >= 0.3 ? p.l : 1.5, g: gid(p), ok: 1, s: KOLO });
    KOF.set(id, 'lampy'); OPR[id] = o; ITEMS.set(id, Object.assign({ id }, o)); save(); redraw(id); select(id, false);
  }
  function removeArm() {             // zmaže vybraný výložník a ostane na stĺpe
    if (!sel || isSign(sel) || dead(sel)) return; const rest = mates(eff(sel)).filter(i => i !== sel && !dead(i));
    if (!rest.length) return alert('Na stĺpe je len jeden výložník. Ak celá lampa neexistuje, použi Neexistuje (Del).');
    drop(sel); select(rest[0], false);
  }
  // ---------- hľadanie lampy podľa čísla z pasportu (opakovaný Enter = ďalšia s rovnakým číslom)
  function find() {
    const t = $('edFind').value.trim().toLowerCase(); if (!t) return;
    const cx = controls.target.x, cy = -controls.target.z, dist = id => { const q = eff(id); return Math.hypot(q.x - cx, q.y - cy); };
    const hits = [...ITEMS.keys()].filter(id => !isSign(id) && !dead(id) && eff(id).x !== undefined && (String(eff(id).c).toLowerCase() === t || id.toLowerCase() === t));
    if (!hits.length) { $('edFound').textContent = 'nenašla sa'; return; }
    if (t !== find.last) { find.last = t; find.list = hits.sort((a, b) => dist(a) - dist(b)); find.i = 0; } else find.i = (find.i + 1) % find.list.length;
    const id = find.list[find.i]; if (!ITEMS.has(id)) { find.last = null; return find(); }
    if (BOTH && $('edKind').value === 'znacky') $('edKind').value = '';
    if (sel && sel !== id) history.push(sel);
    $('edFound').textContent = find.list.length > 1 ? (find.i + 1) + '/' + find.list.length : '';
    select(id, 'pan');
  }
  const reset = () => { if (!sel || sel[0] === 'n') return; delete OPR[sel]; if (PUB[sel]) OPR[sel] = PUB[sel]; save(); redraw(sel); render(); };
  const suggest = () => { const k = sel && KON[sel]; if (k && k.fix) { edit(Object.assign({}, k.fix)); camTo(); } };
  function latlon(x, y) { const [px, py] = A.merc(x, y), n = 256 * 1048576; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * py / n))) * 180 / Math.PI, px / n * 360 - 180]; }
  function streetView() {
    if (!sel) return; const p = eff(sel), d = isSign(sel) ? 10 : 12, fx = p.x + Math.cos(p.a) * d, fy = p.y + Math.sin(p.a) * d;
    const [la, lo] = latlon(fx, fy), m0 = A.merc(fx, fy), m1 = A.merc(p.x, p.y);
    const hd = (Math.atan2(m1[0] - m0[0], -(m1[1] - m0[1])) * 180 / Math.PI + 360) % 360;
    window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)},${lo.toFixed(6)}&heading=${hd.toFixed(0)}&fov=80`, 'sv');
  }
  let addKind = HAS_L ? 'lampy' : 'znacky';
  // ---------- značka 510: priebeh hlavnej cesty podľa križovatky
  const has510 = id => !!id && isSign(id) && (eff(id).k || []).some(c => c.split('|')[0] === '51000');
  let jn = null, pick2 = [];                       // vybraná križovatka [x, y, [smery]] a kliknuté hlavné ramená
  const armsG = new THREE.Group(); scene.add(armsG);
  const rad = d => d * Math.PI / 180, diff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  function nearJn(x, y, p) {                       // bez p: najbližšia k bodu; s p: pred vodičom, ktorý vidí značku
    let best = null, bd = 60;
    for (const j of KRI.j) {
      const dx = j[0] - x, dy = j[1] - y, d = Math.hypot(dx, dy);
      if (p && d > 8 && diff(Math.atan2(dy, dx), p.a + Math.PI) > rad(50)) continue;
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  function drawArms() {
    armsG.clear(); if (mode !== 'main' || !jn) return;
    const s = eff(sel);                        // ostatné križovatky v okolí značky: modrý krúžok, klikom sa na ne prepne
    for (const j of KRI.j) if (j !== jn && Math.hypot(j[0] - s.x, j[1] - s.y) < 70) {
      const h = heightAt(j[0], -j[1]), r = new THREE.Mesh(RING, mat(0x2f9bff)); r.scale.set(3, 1, 3); r.position.set(j[0], (h === h ? h : controls.target.y) + 0.6, -j[1]); r.renderOrder = 999; armsG.add(r);
    }
    jn[2].forEach((deg, i) => {
      const on = pick2.includes(i), a = rad(deg), h0 = heightAt(jn[0], -jn[1]), x = jn[0] + Math.cos(a) * 7, y = jn[1] + Math.sin(a) * 7;
      const m = new THREE.Mesh(new THREE.BoxGeometry(on ? 1.6 : 0.7, 0.05, 14), mat(on ? 0xffd400 : 0xffffff));
      m.position.set(x, (h0 === h0 ? h0 : controls.target.y) + 0.5, -y); m.rotation.y = Math.atan2(Math.cos(a), -Math.sin(a)); m.renderOrder = 998; armsG.add(m);
    });
  }
  function shape(p, pair) {                        // otočenie tak, že rameno vodiča je dole (270°), zaokrúhlené na 45°
    const arms = jn[2].map(rad), own = arms.reduce((b, a, i) => diff(a, p.a) < diff(arms[b], p.a) ? i : b, 0);
    const exact = arms.map(a => (((a - arms[own]) * 180 / Math.PI + 270) % 360 + 360) % 360);
    let sn = exact.map(d => Math.round(d / 45) * 45 % 360);
    if (new Set(sn).size < sn.length) sn = exact.map(d => Math.round(d / 15) * 15 % 360);
    return pair.map(i => sn[i]).join('+') + '/' + sn.filter((d, i) => !pair.includes(i)).join('+');
  }
  function plateClick(e) {                         // ručná úprava tabule, nezávislá od križovatky v mape
    const r = e.currentTarget.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = r.top + r.height / 2 - e.clientY;
    const d = (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) * 45 + 360) % 360, p = eff(sel);
    const cur = (p.k.find(c => c.startsWith('51000')) || '').split('|')[1] || '';
    let [main, side] = (cur.includes('/') ? cur : '/').split('/').map(s => s.split('+').filter(Boolean).map(Number));
    const near = a => Math.abs(((a - d) % 360 + 540) % 360 - 180) < 23;
    if (main.some(near)) main = main.filter(a => !near(a));
    else if (side.some(near)) { side = side.filter(a => !near(a)); main.push(d); if (main.length > 2) side.push(main.shift()); }
    else side.push(d);
    edit({ k: p.k.map(c => c.split('|')[0] === '51000' ? '51000|' + main.join('+') + '/' + side.join('+') : c) });
  }
  function setShape(pair) { const p = eff(sel); edit({ k: p.k.map(c => c.split('|')[0] === '51000' ? '51000|' + shape(p, pair) : c) }); }
  function mainMode() {
    if (!has510(sel)) return;
    if (mode === 'main') { mode = ''; drawArms(); render(); return; }
    const p = eff(sel), g = KRI.g[sel]; pick2 = [];
    jn = g ? KRI.j[g[0]] : nearJn(p.x, p.y, p) || nearJn(p.x, p.y);
    if (!jn) { alert('V okolí 60 m nie je križovatka. Klikni po stlačení H do mapy na križovatku.'); jn = null; }
    mode = 'main';
    if (g && !(p.k || []).some(c => c.startsWith('51000|'))) { pick2 = [g[1], g[2]]; setShape(pick2); }
    if (jn) { const h = controls.target.y; controls.target.set(jn[0], h, -jn[1]); camera.position.set(jn[0], h + 55, -jn[1] + 6); controls.update(); }
    drawArms(); render();
  }
  function mainClick(e) {
    const g = A.pick(e); if (!g) return;
    const x = g.x, y = -g.z, d = jn ? Math.hypot(x - jn[0], y - jn[1]) : 1e9;
    const other = KRI.j.filter(j => j !== jn).map(j => [Math.hypot(x - j[0], y - j[1]), j]).sort((a, b) => a[0] - b[0])[0];
    if (other && other[0] < d && (other[0] < 4 || d > 20)) { jn = other[1]; pick2 = []; drawArms(); render(); return; }
    if (d > 20) return;
    const a = Math.atan2(y - jn[1], x - jn[0]), i = jn[2].reduce((b, q, k) => diff(rad(q), a) < diff(rad(jn[2][b]), a) ? k : b, 0);
    if (pick2.length !== 1) pick2 = [i]; else if (pick2[0] !== i) pick2.push(i);
    if (pick2.length === 2) setShape(pick2);
    drawArms(); render();
  }
  // ---------- pripnutie značky na stĺp lampy
  const lampList = () => HAS_L ? [...ITEMS.keys()].filter(id => !isSign(id) && !(OPR[id] && OPR[id].del)).map(eff).filter(q => q.x !== undefined && !q.off) : LAMPB;
  function pinAt(e) {                // lampa s pätou najbližšie ku kliknutiu (do 30 px alebo 2,5 m po zemi)
    const r = canvas.getBoundingClientRect(), g = A.pick(e), list = lampList(); let best = null, bd = Infinity;
    for (const q of list) {
      if (g && Math.hypot(q.x - g.x, q.y + g.z) > 60) continue;
      const h = heightAt(q.x, -q.y); v.set(q.x, h === h ? h : 0, -q.y).project(camera); if (v.z > 1) continue;
      let d = Math.hypot((v.x + 1) / 2 * r.width + r.left - e.clientX, (1 - v.y) / 2 * r.height + r.top - e.clientY) / 30;
      if (g) d = Math.min(d, Math.hypot(q.x - g.x, q.y + g.z) / 2.5);
      if (d < bd) { bd = d; best = q; }
    }
    if (!best || bd > 1) return false;
    edit({ x: best.x, y: best.y, lp: best.id }); return true;
  }
  const pin = () => { if (!sel || !isSign(sel)) return; if (eff(sel).lp) edit({ lp: '' }); else setMode('pin'); };
  function addAt(pt) {
    const id = 'n' + Date.now().toString(36), x = r2(pt.x), y = r2(-pt.z), SIGN = addKind === 'znacky';
    KOF.set(id, addKind);
    const o = { x, y, a: r3(Math.atan2(-camera.position.z - y, camera.position.x - x)), ok: 1 };
    if (SIGN) o.k = $('edCode').value.split(',').map(s => s.trim()).filter(Boolean); else { o.h = 6; o.l = 0; }
    if (SIGN && !o.k.length) o.k = ['32500'];
    OPR[id] = o; ITEMS.set(id, Object.assign({ id }, o)); save(); redraw(id); select(id, false);
  }

  // ---------- panel
  const box = document.createElement('div');
  box.id = 'edBox'; box.className = 'edpanel';
  box.style.cssText = 'position:absolute;right:68px;top:12px;width:330px;max-height:calc(100% - 24px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:10px 12px;font-size:12px;line-height:1.55;z-index:4';
  box.innerHTML = `<div style="display:flex;align-items:center;gap:6px"><b>${BOTH ? 'Značky a lampy' : HAS_S ? 'Kontrola značiek' : 'Kontrola lámp'}</b><span id="edStat" style="color:var(--muted)"></span><button id="edFold" style="margin-left:auto;padding:2px 8px">▾</button></div>
<div id="edBody" class="edbody">
<div class="edset">
${BOTH ? '<div>Typ <select id="edKind"><option value="">značky aj lampy</option><option value="znacky">len značky</option><option value="lampy">len lampy</option></select></div>' : ''}
<div>Prechádzať <select id="edFilter"><option value="sus">podozrivé neskontrolované</option><option value="new">všetky neskontrolované</option><option value="all">všetky</option></select></div>
<div>Závažnosť od <select id="edMin"><option value="1">1 (všetko)</option><option value="2" selected>2</option><option value="3">3 (len vážne)</option></select> <select id="edOrder"><option value="near">po okolí</option><option value="worst">najhoršie prvé</option></select></div>
<div><label><input type="checkbox" id="edAuto"> po „Správne“ / „Neexistuje“ prejsť na najbližšiu</label></div>
${HAS_L ? '<div>Hľadať lampu č. <input id="edFind" style="width:80px" placeholder="číslo"> <button id="bFind" style="padding:2px 8px">Nájsť</button> <span id="edFound" style="color:var(--muted)"></span></div>' : ''}
</div>
<div id="edInfo" style="border-top:1px solid var(--line);margin-top:6px;padding-top:6px;min-height:62px"></div>
${HAS_S ? '<label id="edCodeRow">Kódy <input id="edCode" style="flex:1" placeholder="zhora nadol, čiarkou"></label>' : ''}
<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px">
<button id="bOk" class="primary">✓ Správne (medzerník)</button><button id="bSkip">Ďalšia (Tab)</button>
<button id="bSug">Návrh opravy (A)</button><button id="bBack">← Späť (Shift+Tab)</button>
<button id="bView">Pohľad (V)</button><button id="bSv">Street View (G)</button>
<button id="bRotL">⟲ (Q)</button><button id="bRotR">⟳ (E)</button>
<button id="bFlip">Otočiť o 180° (R)</button><button id="bMove">Presunúť klikom (M)</button><button id="bDir" style="display:none">Šípka: → vpravo</button>
<button id="bDel">Neexistuje (Del)</button><button id="bUndo">Vrátiť zmeny (Z)</button>
${HAS_L ? '<button id="bArmAdd">+ Výložník</button><button id="bArmDel">− Výložník</button>' : ''}${HAS_S ? '<button id="bPin" style="grid-column:1/-1">Pripnúť na lampu (P)</button><button id="bMain" style="grid-column:1/-1">Hlavná cesta na tabuli 510 (H)</button>' : ''}<button id="bAdd">${BOTH ? '+ Lampa' : '+ Pridať (N)'}</button>${BOTH ? '<button id="bAddS">+ Značka</button>' : ''}<button id="bOrt" style="grid-column:1/-1">Ortofoto: mesto 10 cm</button><button id="bSave">Stiahnuť opravy</button></div>
<div id="edMode" style="color:var(--accent)"></div><div id="edPrev"></div>
<div class="kbdhelp" style="color:var(--muted);margin-top:6px"><b style="color:#fff">Myš:</b> ťahaj stĺpik = posun · ťahaj <span style="color:#ffd400">žltý gombík</span> = otočenie (Shift po 15°) · koliesko nad stĺpikom = otočenie po 5° · inde mapa ako zvyčajne. V bočnom pohľade ťahanie za tabuľu otáča.<br>Krúžok: červený = podozrivý, modrý = bez upozornenia, zelený = skontrolovaný. Klávesy: medzerník (Enter) = správne a ďalšia, Tab = ďalšia bez potvrdenia, Shift+Tab = späť, G = Street View, Q/E = otočenie, šípky = posun. Žltá šípka = ${BOTH ? 'pri lampe kam mieri rameno, pri značke kam hľadí líce' : HAS_S ? 'kam hľadí líce (odtiaľ prichádza vodič)' : 'kam mieri výložník'}.</div></div>`;
  document.body.appendChild(box);
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function render() {
    let total = 0, done = 0, nd = 0;
    for (const id in KON) if (ITEMS.has(id) && KON[id].s >= minScore()) { total++; if (reviewed(id)) done++; }
    for (const id in OPR) nd++;
    $('edStat').textContent = SADA ? `sada: ${SADA.filter(reviewed).length}/${SADA.length} hotových` : `${done}/${total} · uložených ${nd}`;
    const q = sel && !isSign(sel) ? eff(sel) : null;          // štítok s číslom len pri lampách
    tag.textContent = q ? (q.c != null && q.c !== '' ? String(q.c) : 'nová') + arms(sel, q).split(' · ')[0] : '';
    if (!sel) { $('edInfo').innerHTML = 'Nič nie je vybrané. Stlač Tab.'; arrow.visible = false; }
    else {
      const p = eff(sel), k = KON[sel], SIGN = isSign(sel);
      const title = SIGN ? esc((p.k || []).join(' + ')) : p.c != null ? 'číslo ' + esc(p.c) + arms(sel, p) + (p.h ? ' · ' + (+p.h) + ' m' : '') : 'nová lampa' + arms(sel, p) + (p.h ? ' · ' + (+p.h) + ' m' : '');
      const sub = SIGN || p.c == null ? '' : `<br>${esc(p.ul || '')}${p.rvo ? ' · RVO ' + esc(p.rvo) : ''}${p.rot ? ' · natočenie ' + (p.rot > 0 ? '+' : '') + p.rot + '°' : ''} <span style="color:var(--muted);font-size:10px">${esc(sel)}</span>`;
      $('edInfo').innerHTML = `<b>${title}</b>${OPR[sel] && (OPR[sel].del || reviewed(sel)) ? (OPR[sel].del ? ' · <span style="color:#aaa">zmazaná</span>' : ' · <span style="color:#27c24c">skontrolovaná</span>') : ''}${sub}${armChips()}<br>`
        + (k ? k.d.map(d => '• ' + esc(d)).join('<br>') + (k.fix ? '<br><span style="color:var(--accent)">má návrh opravy (A)</span>' : '') : '<span style="color:var(--muted)">bez upozornenia</span>');
      if (SIGN && document.activeElement !== $('edCode')) $('edCode').value = (p.k || []).join(', ');
      arrow.visible = true; const h = heightAt(p.x, -p.y); arrow.position.set(p.x, (h === h ? h : 0) + 0.3, -p.y); arrow.rotation.y = Math.atan2(Math.cos(p.a), -Math.sin(p.a));
    }
    if (HAS_L) for (const b of ['bArmAdd', 'bArmDel']) $(b).style.display = sel && !isSign(sel) ? '' : 'none';
    if (HAS_S) { $('edCodeRow').style.display = !sel || isSign(sel) ? '' : 'none';
      $('bPin').style.display = sel && isSign(sel) ? '' : 'none';
      $('bPin').textContent = sel && eff(sel).lp ? 'Odpojiť od lampy (P)' : 'Pripnúť na lampu (P)'; }
    if (HAS_S) {
      $('bMain').style.display = has510(sel) ? '' : 'none';
      const arrowCodes = sel && isSign(sel) ? (eff(sel).k || []).filter(c => /^3(6400|6500|6600|6700)<?$/.test(c.split('|')[0])) : [];
      $('bDir').style.display = arrowCodes.length ? '' : 'none';
      $('bDir').textContent = 'Šípka: ' + (arrowCodes.some(c => c.split('|')[0].endsWith('<')) ? '← vľavo' : '→ vpravo') + ' (zmeniť)';
      const spec = has510(sel) && (eff(sel).k.find(c => c.startsWith('51000')) || ''), pv = $('edPrev'); pv.innerHTML = '';
      if (spec) { const src = A.dzMaterial(spec).front.map.image; if (src && src.width) { const c = document.createElement('canvas'); c.width = c.height = 320; c.style.cssText = 'position:static;display:block;width:160px;height:160px;margin:0 auto;cursor:pointer'; c.getContext('2d').drawImage(src, 0, 0, 320, 320); c.onclick = plateClick; pv.style.marginTop = '6px'; pv.appendChild(c);
        const t = document.createElement('div'); t.style.cssText = 'color:var(--muted);text-align:center'; t.textContent = 'klik do tabule v smere ramena: nič → vedľajšia → hlavná'; pv.appendChild(t); } }
    }
    $('edMode').textContent = mode === 'main' ? 'klikni na dve ramená hlavnej cesty, H = hotovo (iná križovatka = klikni na jej modrý krúžok)' : mode === 'add' ? 'klikni do mapy na miesto novej položky…' : mode === 'move' ? 'klikni na nové miesto…' : mode === 'pin' ? 'klikni na lampu, na ktorej značka visí…' : '';
  }
  const toggleView = () => { view = view === 'top' ? 'drv' : 'top'; window.__ortoTop = view === 'top'; A.ortUpdate(); camTo(); render(); };
  const back = () => { const id = history.pop(); if (id && ITEMS.has(id)) select(id, true); };
  const setMode = m => { mode = mode === m ? '' : m; render(); };
  function fileData() { return { name: BOTH ? 'opravy.json' : KINDS[0] + '_opravy.json', text: JSON.stringify(BOTH ? { znacky: oprOf('znacky'), lampy: oprOf('lampy') } : oprOf(KINDS[0])) }; }
  function nearestTo(p) {            // najbližšia existujúca položka k tvojej polohe (aj už skontrolovaná)
    const kind = BOTH ? $('edKind').value : ''; let best = null, bd = Infinity;
    for (const id of ITEMS.keys()) { if (dead(id) || kind && KOF.get(id) !== kind) continue; const q = eff(id); if (q.x === undefined) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = id; } }
    if (!best) return; if (sel && sel !== best) history.push(sel); select(best, 'pan'); window.__gps.say(`${isSign(best) ? 'značka' : 'lampa'} ${Math.round(bd)} m od teba`);
  }
  function moveHere(p) {
    if (!sel) return window.__gps.say('Najprv vyber položku.'); const q = eff(sel);
    if (!confirm(`Presunúť na tvoju polohu? Posun ${Math.hypot(p.x - q.x, p.y - q.y).toFixed(1)} m, presnosť polohy ±${Math.round(p.acc)} m.`)) return;
    edit({ x: r2(p.x), y: r2(p.y) });
  }
  function faceHere(h) {             // lampa: mobil mieri po výložníku; značka: mobil mieri na jej líce
    if (!sel) return window.__gps.say('Najprv vyber položku.'); const s = isSign(sel);
    edit({ a: r3(s ? h + Math.PI : h) }); window.__gps.say(s ? 'Natočené: mieril si na líce značky. Doladíš ⟲ ⟳.' : 'Natočené: mieril si po výložníku od stĺpa. Doladíš ⟲ ⟳.');
  }
  if (window.__gps) window.__gps.register({ nearest: nearestTo, moveHere, face: faceHere, data: fileData });
  const acts = { bOk: confirmOk, bSkip: advance, bSug: suggest, bBack: back, bView: toggleView, bSv: streetView, bRotL: () => rotate(5), bRotR: () => rotate(-5), bFlip: () => rotate(180), bDir: () => { if (!sel) return; edit({ k: eff(sel).k.map(c => { const [code, ...rest] = c.split('|'); if (!/^3(6400|6500|6600|6700)<?$/.test(code)) return c; return [code.endsWith('<') ? code.slice(0, -1) : code + '<', ...rest].join('|'); }) }); },bMove: () => sel && setMode('move'), bDel: del, bUndo: reset, bAdd: () => { addKind = HAS_L ? 'lampy' : 'znacky'; setMode('add'); },
    bSave: () => { const d = fileData(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d.text], { type: 'application/json' })); a.download = d.name; a.click(); } };
  if (HAS_S) { acts.bPin = pin; acts.bMain = mainMode; }
  if (HAS_L) { Object.assign(acts, { bArmAdd: addArm, bArmDel: removeArm, bFind: find });
    $('edFind').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); find(); } else if (e.key === 'Escape') e.target.blur(); }; }
  $('edInfo').addEventListener('click', e => { const id = e.target.dataset.arm; if (id) select(id, false); });
  if (BOTH) { acts.bAddS = () => { addKind = 'znacky'; setMode('add'); }; }
  acts.bOrt = () => { window.__ortoMesto = window.__ortoMesto === false; $('bOrt').textContent = window.__ortoMesto ? 'Ortofoto: mesto 10 cm' : 'Ortofoto: ÚGKK (štátna mozaika)'; A.ortUpdate(true); };   // prepínač mestské 10 cm / štátna mozaika
  for (const id in acts) $(id).onclick = e => { e.currentTarget.blur(); acts[id](); };
  $('edFold').onclick = () => { const b = $('edBody'); b.style.display = b.style.display === 'none' ? '' : 'none'; };
  // voľby sa pamätajú v prehliadači; predvolene sa prechádzajú všetky neskontrolované po okolí
  const pref = (k, d) => { try { return localStorage.getItem('ed_' + k) || d; } catch (e) { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('ed_' + k, v); } catch (e) { } };
  $('edFilter').value = pref('edFilter', 'new'); $('edOrder').value = pref('edOrder', 'near');
  $('edAuto').checked = pref('edAuto', '1') === '1';
  $('edAuto').onchange = e => { e.target.blur(); setPref('edAuto', e.target.checked ? '1' : '0'); };
  ['edFilter', 'edMin', 'edOrder', ...(BOTH ? ['edKind'] : [])].forEach(id => $(id).onchange = e => { e.target.blur(); if (id === 'edFilter' || id === 'edOrder') setPref(id, e.target.value); history = []; render(); if (autoNext()) advance(); });
  if (HAS_S) $('edCode').onchange = () => { const k = $('edCode').value.split(',').map(s => s.trim()).filter(Boolean); if (sel && isSign(sel) && k.length) edit({ k }); };

  addEventListener('keydown', e => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = e.shiftKey ? 1 : 0.25;
    const m = { Enter: confirmOk, Space: confirmOk, Tab: e.shiftKey ? back : advance, KeyF: advance, KeyA: suggest, KeyB: back, KeyV: toggleView, KeyG: streetView, KeyQ: () => rotate(e.shiftKey ? 45 : 5), KeyE: () => rotate(e.shiftKey ? -45 : -5), KeyR: () => rotate(180), KeyM: acts.bMove, KeyP: pin, KeyH: mainMode, KeyN: acts.bAdd, Delete: del, KeyX: del, KeyZ: reset,
      ArrowUp: () => nudge(0, s), ArrowDown: () => nudge(0, -s), ArrowLeft: () => nudge(-s, 0), ArrowRight: () => nudge(s, 0), Escape: () => { mode = ''; armsG.clear(); render(); } };
    const f = m[e.code]; if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); }
  }, true);

  // ---------- myš: výber, ťahanie, klik na miesto
  const rc = new THREE.Raycaster(), v = new THREE.Vector3();
  function hitId(e) {              // najbližší stĺpik na obrazovke (do 18 px od päty) alebo zásah lúčom
    const r = canvas.getBoundingClientRect(), kind = BOTH ? $('edKind').value : '', hit = [];
    shown.forEach((g, id) => { if (!g.visible || kind && KOF.get(id) !== kind) return; v.copy(g.position).project(camera); if (v.z > 1) return; const d = Math.hypot((v.x + 1) / 2 * r.width + r.left - e.clientX, (1 - v.y) / 2 * r.height + r.top - e.clientY); if (d < (isTouch ? 30 : 18)) hit.push([d, id]); });
    if (hit.length) {            // keď sa prekrývajú: vybraná položka, potom značka (na lampu sa dostaneš cez Typ = len lampy)
      hit.sort((p, q) => p[0] - q[0]); const tie = hit.filter(q => q[0] - hit[0][0] < 3).map(q => q[1]);
      return tie.includes(sel) ? sel : tie.find(isSign) || tie[0];
    }
    rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const h = rc.intersectObjects(root.children, true)[0];
    if (h) { let o = h.object; while (o && !o.userData.id) o = o.parent; if (o) return o.userData.id; }
    return null;
  }
  // lupa nad prstom pri ťahaní stĺpa/lampy (dotyk): zväčšený výrez 3D pohľadu okolo prsta, krížik = prst, zelená bodka = poloha lampy
  const LS = 150, LZ = 2.5;                     // veľkosť lupy v px a zväčšenie
  const LUP = document.createElement('div');
  LUP.style.cssText = `position:fixed;left:0;top:0;display:none;pointer-events:none;z-index:50;width:${LS}px;height:${LS}px;border:2px solid #bbb;border-radius:50%;overflow:hidden;background:#000;box-shadow:0 2px 8px #000`;
  const LC = document.createElement('canvas'); LC.width = LC.height = LS; LC.style.cssText = `display:block;width:${LS}px;height:${LS}px`;
  LUP.append(LC); document.body.appendChild(LUP);
  let loupe = null;                             // {x, y, id} = pozícia prsta v okne a ťahaná položka
  function showLoupe(e) { loupe = { x: e.clientX, y: e.clientY, id: sel }; LUP.style.display = 'block'; }
  function hideLoupe() { loupe = null; LUP.style.display = 'none'; }
  function drawLoupe() {
    if (!loupe) return;
    const r = canvas.getBoundingClientRect(), k = canvas.width / r.width, src = LS / LZ;
    const s = shown.get(loupe.id), q = (s && toScreen(s.position)) || [loupe.x, loupe.y];   // stred lupy = lampa
    const cx = q[0] - r.left, cy = q[1] - r.top;
    const x = LC.getContext('2d');
    // lampa a farebné svetelné kruhy (GLOWM) sa do lupy nekreslia: dočasne ich skryjeme, prekreslíme a vrátime
    // aj výber (žlté/zelené krúžky a šípka gizma, objekt arrow) sa dočasne skryje
    const g = shown.get(loupe.id), gd = window.__glowDisc, gv = g && g.visible, dv = gd && gd.visible, av = arrow.visible;
    if (g) g.visible = false; if (gd) gd.visible = false; arrow.visible = false;
    if (window.__renderNow) window.__renderNow();
    x.fillStyle = '#000'; x.fillRect(0, 0, LS, LS);
    x.drawImage(canvas, (cx - src / 2) * k, (cy - src / 2) * k, src * k, src * k, 0, 0, LS, LS);
    if (g) g.visible = gv; if (gd) gd.visible = dv; arrow.visible = av;
    if (window.__renderNow) window.__renderNow();   // hlavný pohľad späť s lampou
    x.strokeStyle = '#ff2020'; x.lineWidth = 1.5; x.beginPath();
    x.moveTo(LS / 2 - 12, LS / 2); x.lineTo(LS / 2 + 12, LS / 2); x.moveTo(LS / 2, LS / 2 - 12); x.lineTo(LS / 2, LS / 2 + 12); x.stroke();
    let left = loupe.x - LS / 2, top = loupe.y - LS - 70;   // nad prstom, aby ho nezakrýval
    left = Math.max(4, Math.min(innerWidth - LS - 4, left)); top = Math.max(4, top);
    LUP.style.left = left + 'px'; LUP.style.top = top + 'px';
  }
  window.__afterRender = drawLoupe;

  let down = null, drag = null, tap = null, isTouch = false;
  const release = () => { window.__grab = false; controls.enabled = true; canvas.style.cursor = ''; drag = null; hideLoupe(); };
  function toScreen(vec) { const r = canvas.getBoundingClientRect(); v.copy(vec).project(camera); return v.z > 1 ? null : [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top]; }
  function onKnob(e) {
    if (!sel || !arrow.visible) return false;
    const w = knob.getWorldPosition(new THREE.Vector3()), q = toScreen(w);
    return !!q && Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < (isTouch ? 34 : 24);
  }
  function onFlip(e) {
    if (!sel || !arrow.visible) return false;
    const w = flip.getWorldPosition(new THREE.Vector3()), q = toScreen(w);
    return !!q && Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < (isTouch ? 34 : 24);
  }
  function planeAt(e, y) {         // priesečník lúča myši s vodorovnou rovinou vo výške y
    const r = canvas.getBoundingClientRect();
    rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const d = rc.ray.direction, o = rc.ray.origin; if (Math.abs(d.y) < 0.02) return null;
    const t = (y - o.y) / d.y; return t > 0 ? o.clone().addScaledVector(d, t) : null;
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return; isTouch = e.pointerType === 'touch';
    if (!e.isPrimary) { if (drag) release(); down = tap = null; return; }     // druhý prst = gesto mapy
    down = { x: e.clientX, y: e.clientY }; tap = null;
    if (mode) return;
    if (onFlip(e)) { edit({ a: r3(eff(sel).a + Math.PI) }); down = null; return; }   // gombík na druhej strane kruhu = otočenie o 180°
    if (onKnob(e)) drag = { type: 'rot', id: sel, moved: false };
    else {
      const id = hitId(e); if (!id) return;
      if (isTouch && id !== sel) { tap = id; return; }
      const p = eff(id), g = A.pick(e);
      // v bočnom pohľade ťahanie za tabuľu (nad pätou) otáča, ťahanie za pätu posúva
      const base = toScreen(shown.get(id).position), high = view === 'drv' && base && e.clientY < base[1] - 22;
      drag = { type: high ? 'spin' : 'move', id, moved: false, dx: g ? p.x - g.x : 0, dy: g ? p.y + g.z : 0, a: p.a };
    }
    window.__grab = true; controls.enabled = false; canvas.style.cursor = 'grabbing';
  }, true);
  addEventListener('pointermove', e => {
    if (!drag) { if (e.target === canvas) canvas.style.cursor = mode ? 'crosshair' : onFlip(e) ? 'pointer' : onKnob(e) ? 'grab' : hitId(e) ? 'move' : ''; return; }
    if (!e.isPrimary || !drag.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < (isTouch ? 10 : 4)) return;
    if (!drag.moved) { drag.moved = true; sel = drag.id; }
    const p = eff(sel);
    if (drag.type === 'rot') {
      const q = planeAt(e, arrow.position.y); if (!q) return;
      let a = Math.atan2(-q.z - p.y, q.x - p.x);
      if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      edit({ a: r3(a) });
    } else if (drag.type === 'spin') edit({ a: r3(drag.a + (e.clientX - down.x) * 0.012) });
    else { const g = A.pick(e); if (g) edit({ x: r2(g.x + drag.dx), y: r2(-g.z + drag.dy) }); if (isTouch) showLoupe(e); }
  });
  addEventListener('pointerup', e => {
    const d = down; down = null;
    if (drag) { if (!drag.moved && drag.id !== sel) select(drag.id, false); release(); return; }
    const still = d && e.target === canvas && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= (isTouch ? 12 : 6);
    if (tap) { const id = tap; tap = null; if (still) select(id, false); return; }
    if (!still || !mode) return;
    const p = A.pick(e); if (!p) return;
    if (mode === 'main') { mainClick(e); return; }
    if (mode === 'pin') { if (pinAt(e)) mode = ''; } else if (mode === 'add') { addAt(p); mode = ''; } else { edit({ x: r2(p.x), y: r2(-p.z) }); mode = ''; }
    render();
  });
  canvas.addEventListener('dblclick', e => e.stopImmediatePropagation(), true);
  canvas.addEventListener('wheel', e => {          // koliesko nad vybraným stĺpikom (alebo Shift) = otáčanie, inak priblíženie
    if (!sel) return;
    if (!(e.shiftKey || onKnob(e) || hitId(e) === sel)) return;
    e.preventDefault(); e.stopImmediatePropagation(); rotate((e.deltaY || e.deltaX) > 0 ? -5 : 5);
  }, { capture: true, passive: false });

  addEventListener('pointercancel', () => { if (drag) release(); down = tap = null; });
  function refresh() {
    const cx = controls.target.x, cy = -controls.target.z;
    window.__orto = true; window.__ortoTop = view === 'top'; A.ortUpdate();
    for (const id of ITEMS.keys()) {
      const p = eff(id); if (p.x === undefined) continue;
      const near = Math.hypot(p.x - cx, p.y - cy) < 220 || id === sel, g = shown.get(id);
      if (near && !g) redraw(id);
      else if (g && !near) { root.remove(g); shown.delete(id); }
      else if (g) place(g, p);
    }
    if (sel) { const p = eff(sel), h = heightAt(p.x, -p.y); if (h === h) arrow.position.y = h + 0.3; }
  }
  setInterval(refresh, 700);
  window.__ed = { OPR, KON, ITEMS, select, advance, eff, latlon, get sel() { return sel; } };
  if (SADA) { $('edFilter').parentElement.style.display = 'none'; $('edMin').parentElement.style.display = 'none';
    $('edInfo').insertAdjacentHTML('beforebegin', '<div style="color:var(--accent);margin-top:6px">' + (HAS_S
      ? 'Kalibračná sada značiek: 1. ak stĺpik stojí inde, potiahni ho · 2. žltým gombíkom natoč značku tak, aby šípka mierila tam, odkiaľ ju vidí vodič (G = Street View) · 3. medzerník (aj keď sedí). Ak značka neexistuje: Del.'
      : 'Kalibračná sada: 1. ak stĺp stojí inde, potiahni ho na správne miesto · 2. žltým gombíkom natoč rameno podľa skutočnosti (G = Street View) · 3. medzerník. Ak rameno neexistuje: Del.') + '</div>'); }
  render(); advance(); refresh();
})();
