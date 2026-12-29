// Režim „Čiary na ceste“: ručné označenie druhu stredovej čiary na cestách, pre ktoré nie sú údaje z CDB.
// Sieť úsekov: ciary_siet.json (praca/122_ciary_siet.py). Zverejnené opravy: ciary_opravy.json, vlastné: localStorage ciary_moje.
// Oprava = [druh, x0, y0, x1, y1] v dm; druh: 1 plná, 2 dvojitá, 3/4 dvojitá s prerušovanou vpravo/vľavo v smere od bodu 0 k bodu 1, 5 prerušovaná, 6 bez čiary, 0 = zrušiť zverejnené.
// Do mapy ich natrvalo zapracuje praca/123_ciary_opravy.py.
window.__ciaryInit = function (X) {
  const { $, scene, camera, canvas, heightAt, target } = X, T = THREE, KROK = 2, REPO = 'https://github.com/matodroid/matodroid.github.io';
  const F = { sed: 0x9aa39e, ora: 0xff8a1f, mod: 0x6fb7ff, zel: 0x2fe07a, zlt: 0xffe600, fia: 0xb57bff, ruz: 0xff6fae, bie: 0xffffff };
  const DR = [[5, 'Prerušovaná', '<path d="M2 13h11M20 13h11M38 13h8" stroke-width="3"/>'], [1, 'Plná', '<path d="M2 13h44" stroke-width="3"/>'], [2, 'Dvojitá plná', '<path d="M2 9h44M2 17h44" stroke-width="3"/>'], [3, 'Dvojitá, jedna strana prerušovaná', '<path d="M2 9h44M2 17h11M20 17h11M38 17h8" stroke-width="3"/>'], [6, 'Bez čiary', '<path d="M17 6l14 14M31 6L17 20" stroke-width="3"/>']];
  const opak = k => k === 3 ? 4 : k === 4 ? 3 : k, cis = v => v.toFixed(1).replace('.', ',');
  let ON = false, U = null, G = new Map(), druh = 5, foto = true, skry = false, ugkk = false, cast = false, zac = null, tah = null, hl = null, dot = null, HIST = [], videne = new Set(), vrstvy = [], posl = null, blizke = [], nac = null, akt = null, kr = null;   // kr = práve posudzovaná križovatka

  // ------------------------------------------------------------- dáta
  const gk = (x, y) => Math.floor(x / 16) * 65536 + Math.floor(y / 16);
  function usek([hw, R, q], n) {
    let x = q[0], y = q[1], z = q[2]; const P = [[x / 10, y / 10, z / 10]]; for (let i = 3; i < q.length; i += 3) { x += q[i]; y += q[i + 1]; z += q[i + 2]; P.push([x / 10, y / 10, z / 10]); }
    const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = s[s.length - 1], N = Math.max(1, Math.round(L / KROK)), u = { n, hw: hw / 10, P, s, L, N, d: L / N, cur: new Int8Array(N), man: new Uint8Array(N), pub: new Uint8Array(N), nav: new Uint8Array(N), ist: new Uint8Array(N), B: [] };
    for (let i = 0; i < N; i++) { const m = (i + .5) * u.d; let k = R[R.length - 1][2]; for (const r of R) if (m < r[1]) { k = r[2]; break; } u.cur[i] = k; }
    for (let i = 0; i <= N; i++) { const b = bod(u, i * u.d); u.B.push(b); const k = gk(b.x, b.y); let g = G.get(k); if (!g) G.set(k, g = []); g.push([u, i]); }
    return u;
  }
  function bod(u, m) { let a = 1, b = u.s.length - 1; while (a < b) { const c = (a + b) >> 1; if (u.s[c] < m) a = c + 1; else b = c; } const p = u.P[a - 1], q = u.P[a], l = u.s[a] - u.s[a - 1] || 1, t = Math.max(0, Math.min(1, (m - u.s[a - 1]) / l)); return { x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, z: p[2] + (q[2] - p[2]) * t, nx: -(q[1] - p[1]) / l, ny: (q[0] - p[0]) / l }; }
  const blizko = (x, y) => { const M = new Map(); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [u, k] of G.get(gk(x + i * 16, y + j * 16)) || []) { const d = Math.hypot(u.B[k].x - x, u.B[k].y - y), o = M.get(u); if (d < 4 && (!o || d < o[1])) M.set(u, [k, d]); } return M; };
  function pouzi([k, x0, y0, x1, y1], pole) {
    const A = blizko(x0 / 10, y0 / 10), C = blizko(x1 / 10, y1 / 10); let n = null; for (const [u, a] of A) { const c = C.get(u); if (c && a[0] !== c[0] && (!n || a[1] + c[1] < n.d)) n = { u, a: a[0], b: c[0], d: a[1] + c[1] }; }
    if (!n) return false; if (n.a > n.b) { [n.a, n.b] = [n.b, n.a]; k = opak(k); } for (let i = n.a; i < n.b; i++) if (n.u.cur[i] > 0) for (const p of pole) n.u[p][i] = k; return true;
  }
  const getJ = async (f, d) => { try { const r = await fetch(f + '?v=' + Date.now()); return r.ok ? await r.json() : d; } catch (e) { return d; } };
  const nacitaj = () => nac || (nac = (async () => {
    const S = await getJ('ciary_siet.json', null); if (!S) { nac = null; throw new Error('sieť ciest sa nenačítala'); } U = S.map(usek);
    for (const u of U) { u.tr = new Uint8Array(u.N); for (let i = 0; i < u.N;) { const f = k => u.cur[k] > 0 && u.cur[k] !== 6; if (!f(i)) { i++; continue; } let j = i; while (j < u.N && f(j)) j++; if ((j - i) * u.d >= 15 || j - i === u.N) u.tr.fill(1, i, j); i = j; } }   // treba označiť; zvyšky do 15 m pri CDB nie
    for (const o of await getJ('ciary_opravy.json', [])) pouzi(o, ['pub', 'man']);
    for (const o of await getJ('ciary_navrhy.json', [])) { pouzi(o, ['nav']); pouzi([o[5], ...o.slice(1, 5)], ['ist']); }   // návrhy z ortofota (praca/124-126), platia až po schválení
    let m = []; try { m = JSON.parse(localStorage.getItem('ciary_moje') || '[]'); } catch (e) { } for (const o of m) pouzi(o, ['man']);
  })());
  function moje() {   // rozdiel oproti zverejneným opravám
    const O = []; for (const u of U) for (let i = 0; i < u.N;) { if (u.man[i] === u.pub[i]) { i++; continue; } let j = i + 1; while (j < u.N && u.man[j] === u.man[i] && u.man[j] !== u.pub[j]) j++; const a = u.B[i], b = u.B[j]; O.push([u.man[i], ...[a.x, a.y, b.x, b.y].map(v => Math.round(v * 10))]); i = j; } return O;
  }
  let plno = false; function uloz() { try { localStorage.setItem('ciary_moje', JSON.stringify(moje())); } catch (e) { if (!plno) alert('Prehliadač neuložil označené čiary. Stiahni si súbor, aby si o ne neprišiel.'); plno = true; } }

  // ------------------------------------------------------------- kreslenie
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, depthTest: false, depthWrite: false, transparent: true, fog: false }); mat.toneMapped = false;
  const M1 = new T.Mesh(new T.BufferGeometry(), mat), M2 = new T.Mesh(new T.BufferGeometry(), mat.clone()); M2.material.opacity = .5; for (const m of [M1, M2]) { m.frustumCulled = false; m.renderOrder = 60; m.visible = false; scene.add(m); } M2.renderOrder = 59; M1.name = 'Ciary_uprava'; M2.name = 'Ciary_vyber';
  function pas(b, u, a, c, t, w, f) {   // pás pozdĺž úseku od a po c metrov, posun t vľavo
    const S = [a]; for (const s of u.s) if (s > a + .05 && s < c - .05) S.push(s); S.push(c); const r = (f >> 16) / 255, g = (f >> 8 & 255) / 255, l = (f & 255) / 255;
    S.forEach((m, i) => { const q = bod(u, m), k = b.p.length / 3; for (const o of [t + w / 2, t - w / 2]) { b.p.push(q.x + q.nx * o, q.z + .12, -(q.y + q.ny * o)); b.c.push(r, g, l); } if (i) b.i.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); });
  }
  const prer = (b, u, a, c, t, w, f) => { for (let k = Math.floor(a / 9); k * 9 < c; k++) { const p = Math.max(a, k * 9), q = Math.min(c, k * 9 + 3); if (q - p > .3) pas(b, u, p, q, t, w, f); } };
  function ciara(b, u, a, c, k, f, w, v = 0) {   // v = posun celej čiary vľavo
    const o = Math.max(.17, w * 1.1); if (k === 1) pas(b, u, a, c, v, w, f); else if (k === 5) prer(b, u, a, c, v, w, f); else if (k === 2) { pas(b, u, a, c, v + o, w, f); pas(b, u, a, c, v - o, w, f); }
    else if (k === 3 || k === 4) { const s = k === 3 ? 1 : -1; pas(b, u, a, c, v + s * o, w, f); prer(b, u, a, c, v - s * o, w, f); }
  }
  const vloz = (m, b) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); m.geometry.dispose(); m.geometry = g; m.visible = b.i.length > 0 && !skry; };
  const nova = () => ({ p: [], c: [], i: [] }), vyska = () => camera.position.distanceTo(target);
  function kresli() {
    if (!U) return; const d = vyska(), R = Math.max(180, Math.min(1600, d * 1.7)), x = target.x, y = -target.z, z = Math.max(1, d / 110); posl = { x, y, d }; blizke = U.filter(u => u.B.some((b, i) => (i % 8 === 0 || i === u.N) && Math.abs(b.x - x) < R && Math.abs(b.y - y) < R)); const b = nova();
    for (const u of blizke) for (let i = 0; i < u.N;) {
      let j = i + 1; while (j < u.N && u.man[j] === u.man[i] && u.cur[j] === u.cur[i] && (u.man[i] || u.nav[j] === u.nav[i] && u.ist[j] === u.ist[i])) j++; const a = i * u.d, c = j * u.d, m = u.man[i], k = u.cur[i], v = !m && k > 0 && u.nav[i], f = k < 0 ? F.sed : m ? F.zel : v ? u.ist[i] ? F.fia : F.ruz : u.tr[i] ? F.ora : F.mod, w = .3 * z;
      for (const s of [1, -1]) pas(b, u, a, c, s * (u.hw - .15), w, f);
      if (k < 0) ciara(b, u, a, c, -k, F.sed, .14 * z); else if (m && m !== 6) ciara(b, u, a, c, m, F.zlt, .16 * z); else if (v && v !== 6) ciara(b, u, a, c, v, f, .2 * z, u.hw + .8 * z); i = j;
    }
    vloz(M1, b); if (kr) M1.visible = false; stav();
  }
  function vyber() { const b = nova(), q = tah || hl; if (akt && !tah) for (const m of [akt.a * akt.u.d, akt.b * akt.u.d]) pas(b, akt.u, Math.max(0, m - .5), Math.min(akt.u.L, m + .5), 0, akt.u.hw * 2 + 3, F.zlt); if (q) { const u = q.u, a = tah ? Math.min(tah.a, tah.b) : 0, c = tah ? Math.max(tah.a, tah.b) : u.N; pas(b, u, a * u.d, Math.max(c * u.d, a * u.d + .5), 0, u.hw * 2, F.bie); } if (zac) pas(b, zac.u, Math.max(0, zac.i * zac.u.d - .6), Math.min(zac.u.L, zac.i * zac.u.d + .6), 0, zac.u.hw * 2, F.zlt); vloz(M2, b); }

  // ------------------------------------------------------------- výber myšou alebo prstom
  const _v = new T.Vector3();
  function trafil(ev, len) {
    const r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, ppm = r.height / (2 * Math.tan(camera.fov * Math.PI / 360) * Math.max(1, vyska())); let n = null, bd = 1e9; camera.updateMatrixWorld();
    for (const u of len ? [len] : blizke) for (let i = 0; i <= u.N; i++) { const b = u.B[i]; _v.set(b.x, b.z, -b.y).project(camera); if (_v.z > 1) continue; const d = Math.hypot((_v.x + 1) / 2 * r.width - mx, (1 - _v.y) / 2 * r.height - my); if (d < bd) { bd = d; n = { u, i }; } }
    return n && (len || bd < Math.max(ev.pointerType === 'touch' ? 24 : 14, n.u.hw * ppm + 4)) ? n : null;
  }
  function zapis(u, a, b, k) { const old = u.man.slice(a, b); let z = 0; for (let i = a; i < b; i++) if (u.cur[i] > 0) { if (u.man[i] !== k) z++; u.man[i] = k; } if (z) { HIST.push([{ u, a, old }]); if (HIST.length > 200) HIST.shift(); uloz(); } kresli(); return z; }
  const volny = (u, i) => u.cur[i] > 0 && !u.man[i];
  // ------------------------------------------------------------- križovatky (krizovatky.js): schváliť alebo „nesedí“
  const K = () => window.__kriz, NAZ = m => { const Z = K().zoznam(); return `Križovatka ${Z.findIndex(k => k.m === m) + 1} z ${Z.length}`; };
  async function krizovatka() {   // ďalšia neposúdená, potom znova od začiatku
    try { await K().nacitaj(); } catch (e) { return sprava('Križovatky sa nepodarilo načítať.'); } if (!ON) return; const Z = K().zoznam(), i = kr ? Z.findIndex(k => k.m === kr) : -1, P = Z.map((_, j) => Z[(i + 1 + j) % Z.length]); if (!P.length) return;
    const k = P.find(k => !K().verdikt(k.m)) || P[0]; akt = null; kr = k.m; if (skry) navrh(false); X.stop(); const h = heightAt(k.x, -k.y); target.set(k.x, h === h ? h : target.y, -k.y); X.setCam({ d: Math.max(70, k.r * 2.6) / Math.min(1, camera.aspect * 1.2), az: 0, pol: .02 }); kresli(); vyber(); K().krok(); orto(); tlac(); const v = K().verdikt(kr);
    sprava(`${NAZ(kr)}${v ? v.ok ? ' (už schválená)' : ' (označená, že nesedí)' : ''}: ružové je navrhnuté značenie. „Letecká fotka“ alebo F prepína fotku a výsledok. Enter schváli.`, 1);
  }
  function posud(ok) {
    let p = ''; if (!ok) { p = prompt('Čo na križovatke nesedí? (môžeš nechať prázdne)', (K().verdikt(kr) || {}).p || ''); if (p === null) return; p = p.replace(/[`\s]+/g, ' ').trim().slice(0, 300); }
    HIST.push({ kr, old: K().moje()[kr] || null }); K().nastav(kr, ok ? { ok: 1 } : { ok: 0, p }); const Z = K().zoznam(), zb = Z.filter(k => !K().verdikt(k.m)).length; if (zb) return krizovatka(); kresli(); sprava('Všetky križovatky sú posúdené. Pošli ich cez „Odoslať“.', 1);
  }
  const krText = () => Object.entries(K() ? K().moje() : {}).map(([m, v]) => `${m}=${v.ok}${v.p ? ' ' + v.p : ''}`).join('\n');
  function schval() {   // Enter: prijme návrh aktuálneho kusu a ide na ďalší
    if (kr) return posud(true); if (akt && vidno()) { const { u, a, b } = akt; if (u.nav[a] && !u.man[a]) zapis(u, a, b, u.nav[a]); } dalsi();
  }
  function schvalIste() { const H = []; let l = 0; for (const u of U) for (let i = 0; i < u.N;) { const f = j => volny(u, j) && u.nav[j] && u.ist[j]; if (!f(i)) { i++; continue; } let j = i; while (j < u.N && f(j)) j++; H.push({ u, a: i, old: u.man.slice(i, j) }); for (let k = i; k < j; k++) u.man[k] = u.nav[k]; l += (j - i) * u.d; i = j; } if (H.length) { HIST.push(H); uloz(); } kresli(); sprava(H.length ? `Schválené isté návrhy: ${H.length} (${cis(l / 1000)} km). Späť ich vráti naraz.` : 'Žiadne isté návrhy už nezostali.'); }
  const vidno = () => { const m = akt.u.B[(akt.a + akt.b) >> 1]; return Math.hypot(m.x - target.x, m.y + target.z) < Math.max(40, vyska() * .5); };
  function typ(k) { if (kr) return; nastav(k); if (!akt || !vidno()) return; const { u, a, b } = akt, m = u.man[a]; zapis(u, a, b, k === 3 && (m === 3 || m === 4) ? opak(m) : k); sprava(DR.find(d => d[0] === k)[1] + (k === 3 ? ': znova 4 prehodí stranu.' : ': zapísané.') + ' Enter ide na ďalší.'); }
  function klik(h) {
    akt = null; if (kr) return; const { u } = h, i = Math.min(u.N - 1, h.i);
    if (cast) { if (!zac || zac.u !== u) { zac = h; sprava('Teraz klikni na koniec časti (na tom istom úseku).'); return vyber(); } const a = Math.min(zac.i, h.i), b = Math.max(zac.i, h.i); zac = null; vyber(); if (b > a) zapis(u, a, b, druh); return; }
    if (u.cur.every(k => k < 0)) return sprava('Táto čiara je z cestnej databanky (CDB), netreba ju označovať.');
    const m = u.man[i]; if (druh === 3 && (m === 3 || m === 4)) { let a = i, b = i + 1; while (a > 0 && u.man[a - 1] === m) a--; while (b < u.N && u.man[b] === m) b++; zapis(u, a, b, opak(m)); return sprava('Strana prerušovanej čiary je prehodená.'); }
    zapis(u, 0, u.N, druh); if (druh === 3) sprava('Ak má byť prerušovaná na druhej strane, klikni na úsek znova.');
  }
  const nase = e => ON && !kr && !X.walk() && e.target === canvas, stop = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  addEventListener('pointerdown', e => {
    if (!nase(e)) return; if (e.pointerType === 'touch') { dot = dot || !e.isPrimary ? { viac: 1 } : { x: e.clientX, y: e.clientY, t: performance.now() }; return; }
    if (e.button) return; const h = trafil(e); if (!h) return; stop(e); X.stop(); tah = { u: h.u, a: h.i, b: h.i, x: e.clientX, y: e.clientY, h, pohyb: false };
  }, true);
  addEventListener('pointermove', e => {
    if (!ON || e.pointerType === 'touch') return; if (tah) { stop(e); if (Math.hypot(e.clientX - tah.x, e.clientY - tah.y) > 6) tah.pohyb = true; if (tah.pohyb) { const h = trafil(e, tah.u); if (h) tah.b = h.i; vyber(); } return; }
    if (e.buttons || !nase(e)) return; const h = trafil(e); if ((h && h.u) !== (hl && hl.u)) { hl = h; vyber(); } canvas.style.cursor = h ? 'pointer' : '';
  }, true);
  addEventListener('pointerup', e => {
    if (!ON) return; if (e.pointerType === 'touch') { const d = dot; if (e.isPrimary) dot = null; if (!d || d.viac || !nase(e) || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 9 || performance.now() - d.t > 400) return; const h = trafil(e); if (h) klik(h); return; }
    if (!tah) return; stop(e); const q = tah; tah = null; if (!q.pohyb) klik(q.h); else if (q.a !== q.b) { zapis(q.u, Math.min(q.a, q.b), Math.max(q.a, q.b), druh); } vyber();
  }, true);
  addEventListener('pointercancel', () => { tah = dot = null; if (ON) vyber(); }, true);
  addEventListener('dblclick', e => { if (nase(e)) stop(e); }, true);
  addEventListener('keydown', e => {
    if (!ON || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !/checkbox|radio|range/.test(e.target.type)) return; const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (n && !e.ctrlKey && !e.metaKey) { stop(e); if (DR[n[1] - 1]) typ(DR[n[1] - 1][0]); } else if (e.code === 'Enter' || e.code === 'NumpadEnter') { stop(e); if (!e.repeat) schval(); } else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) { stop(e); spat(); } else if (e.code === 'KeyN' && !e.ctrlKey && !e.metaKey) { stop(e); preskoc(); } else if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey) { stop(e); if (!e.repeat) fotka(); } else if (e.code === 'KeyU' && !e.ctrlKey && !e.metaKey) { stop(e); if (!e.repeat) ktora(); } else if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey) { stop(e); if (!e.repeat) navrh(); } else if (e.code === 'Escape') { stop(e); if (zac) { zac = null; vyber(); } else if (kr) { kr = null; tlac(); kresli(); sprava(NAVOD); } else koniec(); }
  }, true);

  // ------------------------------------------------------------- lišta
  const css = document.createElement('style'); css.textContent = `
#ciary{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);width:max-content;max-width:calc(100% - 24px);box-sizing:border-box;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;z-index:4;display:none;font-size:13px}
#ciary.on{display:block}#ciary .r{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}#ciary .r+.r{margin-top:8px}
#ciary button{min-height:40px}#ciary [hidden]{display:none}#ciary button:not(.d) b{font:600 11px monospace;opacity:.7;margin-left:6px}#ciary .d{padding:4px 8px;line-height:0}#ciary .d b{font:600 12px monospace;opacity:.75;margin-right:5px;vertical-align:9px}#ciary .d svg{width:48px;height:26px;stroke:currentColor;fill:none}
#ciary button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#1a0f08}
#ciary .s{text-align:center;color:var(--muted);margin-top:8px;line-height:1.5}#ciary .s i{display:inline-block;width:14px;height:4px;border-radius:2px;margin:0 5px 3px 10px;vertical-align:middle}
#ciary .m{text-align:center;margin-top:6px;min-height:18px}body.ciary .hint{display:none}
@media (max-width:600px){#ciary{padding:8px;width:calc(100% - 16px);max-width:none;bottom:8px}#ciary .r{gap:5px}#ciary .d{padding:4px}#ciary .d b{display:none}#ciary .d svg{width:44px}#ciary button:disabled{display:none}#ciary button{min-height:36px}#ciary button:not(.d){padding:8px 9px;font-size:12px}#ciary .lg,#ciary button:not(.d) b{display:none}}`; document.head.appendChild(css);
  const L = document.createElement('div'); L.id = 'ciary'; L.setAttribute('role', 'region'); L.setAttribute('aria-label', 'Čiary na ceste');
  L.innerHTML = `<div class="r">${DR.map(([k, n, s], i) => `<button class="d" data-k="${k}" title="${n} (kláves ${i + 1})" aria-label="${n}"><b>${i + 1}</b><svg viewBox="0 0 48 26">${s}</svg></button>`).join('')}</div>
<div class="r"><button data-a="schval" class="primary" title="Enter">Schváliť a ďalší</button><button data-a="nesedi" hidden>Nesedí</button><button data-a="kriz" title="Značenie križovatiek prečítané z fotiek">Križovatky</button><button data-a="iste" title="Prijme naraz všetky fialové návrhy">Schváliť isté</button><button data-a="cast" title="Označí len časť úseku: klikni na začiatok a na koniec. Myšou stačí po ceste potiahnuť.">Len časť</button><button data-a="spat" title="Ctrl+Z">Späť</button><button data-a="dalsi" title="Kláves N">Preskočiť</button><button data-a="foto" title="Zapne alebo vypne leteckú fotku (kláves F)">Letecká fotka<b>F</b></button><button data-a="ugkk" title="Prepne mestskú fotku a fotku ÚGKK (kláves U)">Fotka ÚGKK<b>U</b></button><button data-a="skry" title="Skryje alebo ukáže návrh (kláves H)">Skryť návrh<b>H</b></button><button data-a="posli">Odoslať</button><button data-a="subor">Stiahnuť</button><button data-a="koniec" title="Esc">Zavrieť</button></div>
<div class="m" aria-live="polite"></div><div class="s"><span class="k"></span><span class="lg"><br><i style="background:#ff8a1f"></i>treba označiť<i style="background:#2fe07a"></i>označené<i style="background:#b57bff"></i>návrh istý<i style="background:#ff6fae"></i>návrh neistý<i style="background:#6fb7ff"></i>netreba, dá sa pridať<i style="background:#9aa39e"></i>údaj z CDB</span></div>`;
  document.body.appendChild(L); const q = s => L.querySelector(s); let mt = 0;
  const NAVOD = 'Enter schváli návrh a ide ďalej, 1–5 ho zmení. Inak vyber čiaru a klikni na cestu, časť označíš potiahnutím. H skryje návrh, U prepne mestskú fotku a ÚGKK.', NAVODT = 'Vyber čiaru a ťukni na cestu. Kratší kus: „Len časť“, začiatok, koniec.';
  let trv = ''; function sprava(t, drz) { q('.m').textContent = t; clearTimeout(mt); if (drz) trv = t; else mt = setTimeout(() => { q('.m').textContent = (akt || kr) && trv ? trv : X.touch() ? NAVODT : NAVOD; }, akt || kr ? 2500 : 6000); }   // po krátkej správe sa vráti text k posudzovanému návrhu
  function stav() { let a = 0, b = 0; for (const u of U) for (let i = 0; i < u.N; i++) if (u.cur[i] > 0) { if (u.man[i]) a += u.d; else if (u.tr[i]) b += u.d; } const zk = K() ? Object.keys(K().moje()).length : 0, n = moje().length + zk; q('.k').textContent = `Označené ${cis(a / 1000)} km, zostáva ${cis(b / 1000)} km` + (n ? `, na odoslanie ${n}` : ''); q('[data-a=posli]').disabled = q('[data-a=subor]').disabled = !n; q('[data-a=spat]').disabled = !HIST.length; for (const e of L.querySelectorAll('button')) e.style.opacity = e.disabled ? .45 : 1; }
  function tlac() { for (const b of L.querySelectorAll('.d')) b.setAttribute('aria-pressed', +b.dataset.k === druh); q('[data-a=cast]').setAttribute('aria-pressed', cast); q('[data-a=foto]').setAttribute('aria-pressed', foto); q('[data-a=ugkk]').setAttribute('aria-pressed', foto && ugkk); q('[data-a=skry]').setAttribute('aria-pressed', skry); q('[data-a=kriz]').setAttribute('aria-pressed', !!kr); q('[data-a=nesedi]').hidden = !kr; q('[data-a=iste]').hidden = q('[data-a=cast]').hidden = !!kr; q('.r').style.display = kr ? 'none' : ''; }
  const preskoc = () => kr ? krizovatka() : dalsi(), fotka = () => { foto = !foto; tlac(); orto(); };
  function ktora() {   // mestská fotka (pod ňou ÚGKK, kde mesto nie je) <-> len ÚGKK; obe sú v pamäti
    const zap = !foto; ugkk = zap || !ugkk; foto = true; window.__ortoUgkk = ugkk; tlac(); if (zap) orto(); else if (window.__ortoZloz) window.__ortoZloz(); hlasFoto();
  }
  function hlasFoto() { sprava(!ugkk ? 'Mestská fotka (ostrejšia).' : window.__ortoStavU === 'ok' ? 'Fotka ÚGKK (novšia, 2025).' : window.__ortoStavU === 'chyba' ? 'Fotka ÚGKK sa nenačítala. Posuň mapu a skús znova.' : 'Fotka ÚGKK sa načítava…'); }
  window.__ortoHlas = () => { if (ON && foto && ugkk) hlasFoto(); };
  function navrh(v) { skry = window.__navrhSkry = v === undefined ? !skry : v; tlac(); kresli(); vyber(); if (K()) K().obrys(); }
  function nastav(k) { druh = k; tlac(); }
  function spat() { const h = HIST.pop(); if (!h) return; if (h.kr) { K().nastav(h.kr, h.old); kresli(); return sprava(`${NAZ(h.kr)}: rozhodnutie je vrátené.`); } for (const o of h) o.u.man.set(o.old, o.a); uloz(); kresli(); }
  function dalsi() {   // najbližší neoznačený kus: najprv návrhy z fotiek, potom ostatné
    const K = []; for (const u of U) for (let i = 0; i < u.N;) { const v = volny(u, i) && (u.nav[i] || u.tr[i]) ? u.nav[i] * 2 + u.ist[i] + 1 : 0; let j = i + 1; const w = k => volny(u, k) && (u.nav[k] || u.tr[k]) ? u.nav[k] * 2 + u.ist[k] + 1 : 0; while (j < u.N && w(j) === v) j++; if (v) { const b = u.B[(i + j) >> 1]; K.push({ u, a: i, b: j, m: b, n: u.nav[i], id: u.n + ':' + i, d: Math.hypot(b.x - target.x, b.y + target.z) + (u.nav[i] ? 0 : 1e6) }); } i = j; }
    if (!K.length) { akt = null; vyber(); return sprava('Všetko je označené.'); } let Z = K.filter(k => !videne.has(k.id)); if (!Z.length) { videne.clear(); Z = K; } akt = Z.reduce((x, y) => y.d < x.d ? y : x); videne.add(akt.id);
    if (skry) navrh(false); const { u, a, b, m, n } = akt; X.stop(); target.set(m.x, m.z, -m.y); X.setCam({ d: Math.max(60, Math.min(180, (b - a) * u.d * 1.35)), az: X.camState().az, pol: .02 }); kresli(); vyber(); orto();
    sprava(n ? `Návrh: ${n === 4 ? DR[3][1] : DR.find(d => d[0] === n)[1]} (${u.ist[a] ? 'istý' : 'neistý'}). Enter schváli, 1–5 zmení.` : 'Bez návrhu: vyber typ 1–5.', 1);
  }
  function orto() { window.__orto = window.__ortoTop = window.__ortoOba = ON && foto; X.ortUpdate(ON && foto); if (K()) K().obrys(); }
  const text = () => moje().map(o => o.join('.')).join('_'), datum = () => new Date().toLocaleDateString('sk-SK');
  async function posli() {
    const t = text(), n = moje().length, kt = krText(), uvod = `Označené čiary: ${n}\n\n`; let telo = uvod + '```\nciary1 ' + t + (kt ? '\nkrizovatky1\n' + kt : '') + '\n```';
    if (telo.length > 6500) { try { await navigator.clipboard.writeText(telo); telo = 'Sem vlož text cez Ctrl+V (je skopírovaný) a odošli.'; } catch (e) { return subor(), sprava('Označení je veľa na odkaz. Stiahol sa súbor, pošli ho do chatu.'); } }
    open(`${REPO}/issues/new?title=${encodeURIComponent('Čiary na ceste ' + datum())}&body=${encodeURIComponent(telo)}`, '_blank', 'noopener'); sprava('Otvoril sa GitHub, tam potvrď odoslanie. Označenia ostávajú uložené aj tu.');
  }
  function subor() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ ciary: moje(), krizovatky: K() ? K().moje() : {} })], { type: 'application/json' })); a.download = 'ciary_opravy.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); sprava('Súbor ciary_opravy.json je stiahnutý, pošli ho do chatu.'); }
  L.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; b.blur(); if (b.dataset.k) return typ(+b.dataset.k); ({ schval, iste: schvalIste, cast: () => { cast = !cast; zac = null; vyber(); tlac(); if (cast) sprava('Klikni na začiatok časti.'); }, spat, dalsi: preskoc, foto: fotka, ugkk: ktora, skry: () => navrh(), kriz: () => { if (kr) { kr = null; tlac(); kresli(); sprava(NAVOD); } else krizovatka(); }, nesedi: () => posud(false), posli, subor, koniec })[b.dataset.a](); });

  async function zacni() {
    if (ON) return koniec(); B.disabled = true; try { await nacitaj(); } catch (e) { alert('Čiary sa nepodarilo načítať: ' + e.message); return; } finally { B.disabled = false; }
    if (X.walk()) X.exitWalk(); ON = true; document.body.classList.add('ciary'); L.classList.add('on'); if (!$('panel').classList.contains('min')) $('btnMin').click();
    vrstvy = ['lTree', 'lBus', 'lLamp', 'lStop', 'lDz', 'lVed', 'lPlot'].filter(k => $(k) && $(k).checked); for (const k of vrstvy) $(k).click();
    const s = X.camState(); X.stop(); const h = heightAt(target.x, target.z); if (h === h) target.y = h; X.setCam({ d: Math.min(s.d, 160), az: s.az, pol: .02 }); tlac(); kresli(); orto(); sprava(X.touch() ? NAVODT : NAVOD);
  }
  function koniec() { skry = window.__navrhSkry = ugkk = window.__ortoUgkk = false; ON = false; tah = zac = hl = akt = kr = null; document.body.classList.remove('ciary'); L.classList.remove('on'); canvas.style.cursor = ''; M1.visible = M2.visible = false; for (const k of vrstvy) if (!$(k).checked) $(k).click(); vrstvy = []; orto(); if (K()) K().krok(); }
  setInterval(() => { if (!ON || tah) return; if (X.walk()) return koniec(); const d = vyska(); if (!posl || Math.hypot(target.x - posl.x, -target.z - posl.y) > Math.max(40, posl.d * .4) || d / posl.d > 1.25 || d / posl.d < .8) kresli(); }, 300);
  const B = document.createElement('button'); B.id = 'btnCiary'; B.textContent = 'Čiary na ceste'; B.style.marginTop = '8px'; B.title = 'Označovanie prerušovaných, plných a dvojitých čiar'; $('btnCar').parentNode.after(B); B.onclick = () => { B.blur(); zacni(); };
  try { for (const k of Object.keys(localStorage)) if (/^kontrola_(t\d+|ok)$/.test(k)) localStorage.removeItem(k); } catch (e) { }   // zvyšky zrušenej kontroly prejdených ciest
  return window.__ciary = { zacni, koniec, moje, klik, nastav, dalsi, text, kresli, schval, schvalIste, get akt() { return akt; }, get U() { return U; }, get ON() { return ON; } };
};
