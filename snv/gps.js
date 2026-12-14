// Úpravy v teréne: poloha mobilu na mape, kompas a spodná lišta pre všetky editory (?lampy ?znacky ?pruhy ?semafory ?budovy).
// Editor sa prihlási cez __gps.register({ nearest(), moveHere(pos), face(uhol), data() }); čo nevie, to vynechá.
(function () {
  if (!/[?&](znacky|lampy|pruhy|semafor|budov)/i.test(location.search)) return;
  const G = window.__gps = { pos: null, on: false, follow: false, hooks: {} };
  const DECL = 6;                    // magnetická deklinácia v SNV (°, východná): kompas mobilu ukazuje na magnetický sever
  const touch = matchMedia('(pointer: coarse)').matches;
  let A = null, bar, info, toast, btn = {}, mark, ring, cone, watch = null, fixes = [], first = true, lastCenter = null, lock = null, heads = [];

  const css = document.createElement('style');
  css.textContent = `
#gpsbar{position:absolute;left:50%;transform:translateX(-50%);bottom:8px;display:flex;flex-direction:column;align-items:center;gap:4px;z-index:6;max-width:100%}
#gpsbar .row{display:flex;gap:4px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:4px}
#gpsbar button{min-width:74px;min-height:44px;padding:4px 8px;font-size:12px;line-height:1.25}
#gpsbar button.on{background:var(--accent);border-color:var(--accent);color:#1a0f08}
#gpsinfo,#gpstoast{background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:2px 8px;font-size:12px;text-align:center}
#gpsinfo:empty,#gpstoast:empty{display:none}
#gpstoast{color:var(--accent)}
#btnEdit,#btnSem{bottom:66px!important}
@media (max-width:800px), (max-height:500px){
  .edpanel{left:0!important;right:0!important;top:auto!important;bottom:62px!important;width:auto!important;max-height:40vh!important;border-radius:12px 12px 0 0!important;font-size:14px!important;z-index:5!important}
  .edpanel button{min-height:40px;font-size:14px}
  .edpanel select,.edpanel input{font-size:16px}
  .edpanel .kbdhelp{display:none}
  .edpanel .edbody{display:flex;flex-direction:column}
  .edpanel .edset{order:9;border-top:1px solid var(--line);margin-top:6px;padding-top:6px}
  .hint,#tiltwrap{display:none!important}
  .edpanel .edbody div[style*="grid-template-columns:1fr 1fr"]{grid-template-columns:1fr 1fr 1fr!important}
  #gpsbar{width:100%;bottom:4px;left:0;transform:none}
  #gpsinfo{position:fixed;left:12px;top:78px}
  #gpstoast{position:fixed;left:12px;right:68px;top:104px}
  #gpsbar button{min-width:0;flex:1}
  #gpsbar .row{width:calc(100% - 8px);box-sizing:border-box}
  #edit,#sem{bottom:62px!important}
}
@media (max-width:800px) and (orientation:landscape), (max-height:500px){
  .edpanel{left:auto!important;width:320px!important;top:0!important;max-height:none!important;border-radius:0!important}
  #gpsbar{left:0;transform:none;width:calc(100% - 320px)}
}`;
  document.head.appendChild(css);

  // ---------- prevod súradníc
  const N = 256 * 1048576;
  const toPx = (lat, lon) => { const f = lat * Math.PI / 180; return [(lon + 180) / 360 * N, (1 - Math.asinh(Math.tan(f)) / Math.PI) / 2 * N]; };
  function jac(x, y) { const m = A.merc(x, y), mx = A.merc(x + 10, y), my = A.merc(x, y + 10); return { m, a: (mx[0] - m[0]) / 10, b: (my[0] - m[0]) / 10, c: (mx[1] - m[1]) / 10, d: (my[1] - m[1]) / 10 }; }
  function toLocal(lat, lon) {       // Newtonova metóda nad A.merc (lokálne metre -> pixel)
    const [px, py] = toPx(lat, lon); let x = 820, y = -1700;
    for (let i = 0; i < 6; i++) { const J = jac(x, y), det = J.a * J.d - J.b * J.c, ex = px - J.m[0], ey = py - J.m[1]; x += (J.d * ex - J.b * ey) / det; y += (J.a * ey - J.c * ex) / det; }
    return [x, y];
  }
  function angleOf(head, x, y) {     // azimut (° od severu v smere hodín) -> uhol v lokálnej sústave, aký používajú dáta
    const J = jac(x, y), det = J.a * J.d - J.b * J.c, h = head * Math.PI / 180, ex = Math.sin(h), ey = -Math.cos(h);
    return Math.atan2((J.a * ey - J.c * ex) / det, (J.d * ex - J.b * ey) / det);
  }
  G.toLocal = toLocal; G.angleOf = angleOf;

  // ---------- správy
  let tt = 0;
  G.say = s => { toast.textContent = s; clearTimeout(tt); tt = setTimeout(() => toast.textContent = '', 4500); };

  // ---------- poloha
  function fix(lat, lon, acc) {
    const [x, y] = toLocal(lat, lon), now = Date.now();
    // keď stojíš, priemeruj posledné merania (presnejšie vážia viac); po pohybe začni odznova
    fixes = fixes.filter(f => now - f.t < 8000 && Math.hypot(f.x - x, f.y - y) < Math.max(3, acc)); fixes.push({ x, y, acc, t: now });
    let w = 0, sx = 0, sy = 0, best = acc; for (const f of fixes) { const k = 1 / Math.max(1, f.acc * f.acc); w += k; sx += f.x * k; sy += f.y * k; best = Math.min(best, f.acc); }
    G.pos = { x: sx / w, y: sy / w, acc: best };
    const out = !isFinite(A.heightAt(G.pos.x, -G.pos.y));
    info.textContent = `poloha ±${Math.round(best)} m` + (out ? ' · si mimo mapy' : '');
    if (out) return;
    if (hold && G.on && Math.hypot(G.pos.x - hold[0], G.pos.y - hold[1]) < 15) { hold = null; G.follow = true; lastCenter = null; paint(); }   // došiel si k položke
    if (first) { first = false; center(true); if (G.hooks.nearest) G.hooks.nearest(G.pos); }
    else if (G.follow && (!lastCenter || Math.hypot(G.pos.x - lastCenter[0], G.pos.y - lastCenter[1]) > 3)) center(false);
    draw();
  }
  G.fix = fix;
  // editor posunul mapu na položku: ak je ďalej od teba, nestrhávaj pohľad späť, kým k nej neprídeš
  let hold = null;
  G.look = (x, y) => {
    if (!G.on || !G.pos) return;
    const far = Math.hypot(G.pos.x - x, G.pos.y - y) > 15;
    if (far) { if (G.follow || hold) { hold = [x, y]; G.follow = false; paint(); } }
    else if (hold) { hold = null; G.follow = true; lastCenter = null; paint(); }
  };
  function center(zoom) {
    const p = G.pos; if (!p) return; const h = A.heightAt(p.x, -p.y); if (!isFinite(h)) return;
    lastCenter = [p.x, p.y];
    const t = A.controls.target, cam = A.camera.position;
    if (zoom || cam.distanceTo(t) > 250) { t.set(p.x, h, -p.y); cam.set(p.x, h + 70, -p.y + 18); }
    else { const d = new THREE.Vector3(p.x, h, -p.y).sub(t); t.add(d); cam.add(d); }
    A.controls.update();
  }
  function draw() {
    const p = G.pos; if (!p) return; const h = A.heightAt(p.x, -p.y); if (!isFinite(h)) { mark.visible = false; return; }
    mark.visible = true; mark.position.set(p.x, h + 0.5, -p.y);
    const k = Math.min(3, Math.max(0.25, A.camera.position.distanceTo(mark.position) / 80));
    mark.children[0].scale.setScalar(k); ring.scale.setScalar(Math.max(1, p.acc));
    const hd = heading(); cone.visible = hd !== null;
    if (hd !== null) { const a = angleOf(hd, p.x, p.y); cone.rotation.y = Math.atan2(Math.cos(a), -Math.sin(a)); cone.scale.setScalar(k); }
  }
  async function wake() { try { if (G.on && navigator.wakeLock && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) { } }
  document.addEventListener('visibilitychange', wake);
  function start() {
    if (!navigator.geolocation) return G.say('Prehliadač nepodporuje polohu.');
    G.on = G.follow = true; first = true; fixes = []; compass();
    info.textContent = 'zisťujem polohu…';
    watch = navigator.geolocation.watchPosition(q => fix(q.coords.latitude, q.coords.longitude, q.coords.accuracy),
      e => { if (e.code === 1) { stop(); G.say('Prístup k polohe je zakázaný – povoľ ho v nastaveniach prehliadača.'); } else info.textContent = 'poloha nedostupná, skúšam ďalej…'; },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    try { localStorage.setItem('gps_on', '1'); } catch (e) { }
    wake(); paint();
  }
  function stop() {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null; G.on = G.follow = false; G.pos = null; mark.visible = false; info.textContent = '';
    try { localStorage.setItem('gps_on', '0'); } catch (e) { }
    if (lock) { lock.release().catch(() => { }); lock = null; }
    paint();
  }
  const paint = () => { btn.loc.classList.toggle('on', G.on && G.follow); btn.loc.innerHTML = !G.on ? '📍<br>Poloha' : G.follow ? '📍<br>Sledujem' : '📍<br>Vycentruj'; };
  // ---------- kompas
  let listening = false, granted = false;
  function compass() {
    const D = window.DeviceOrientationEvent; if (!D) return;
    if (D.requestPermission && !granted) D.requestPermission().then(s => { granted = s === 'granted'; }).catch(() => { });   // iOS: povolenie len po ťuknutí
    if (listening) return;
    const on = e => {
      let hd = null;
      if (typeof e.webkitCompassHeading === 'number') hd = e.webkitCompassHeading;           // iOS
      else if ((e.absolute || e.type === 'deviceorientationabsolute') && e.alpha !== null) {
        const r = Math.PI / 180, a = e.alpha * r, b = e.beta * r, c = e.gamma * r;
        // vodorovné zložky: horná hrana mobilu a smer zadnej kamery - mobil naplocho aj zdvihnutý pred sebou
        const top = [-Math.cos(b) * Math.sin(a), Math.cos(a) * Math.cos(b)];
        const back = [-Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c), -Math.sin(a) * Math.sin(c) + Math.cos(a) * Math.sin(b) * Math.cos(c)];
        const v = Math.hypot(back[0], back[1]) > 0.5 ? back : top;
        hd = Math.atan2(v[0], v[1]) / r;
      }
      if (hd === null) return;
      const now = Date.now(); heads.push([now, (hd + DECL + 360) % 360]); heads = heads.filter(q => now - q[0] < 1000);
    };
    listening = true; addEventListener('deviceorientationabsolute', on); addEventListener('deviceorientation', on);
  }
  function heading() {               // kruhový priemer posledných meraní, null = kompas nedostupný
    const now = Date.now(), h = heads.filter(q => now - q[0] < 1500); if (!h.length) return null;
    let s = 0, c = 0; for (const [, d] of h) { s += Math.sin(d * Math.PI / 180); c += Math.cos(d * Math.PI / 180); }
    return (Math.atan2(s, c) * 180 / Math.PI + 360) % 360;
  }
  G.heading = heading;

  // ---------- lišta
  const need = () => { if (G.pos) return true; G.say(G.on ? 'Ešte nepoznám polohu.' : 'Najprv zapni 📍 Poloha.'); return false; };
  function buttons() {
    const h = G.hooks; if (!bar) return;
    btn.near.style.display = h.nearest ? '' : 'none'; btn.move.style.display = h.moveHere ? '' : 'none';
    btn.face.style.display = h.face ? '' : 'none'; btn.send.style.display = h.data && canShare ? '' : 'none';
  }
  G.register = h => { Object.assign(G.hooks, h); buttons(); };
  let canShare = false;
  try { canShare = touch && !!navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'a.txt', { type: 'text/plain' })] }); } catch (e) { }

  (async function () {
    while (!window.__app || !window.__app.pick) await new Promise(r => setTimeout(r, 200));
    A = window.__app;
    bar = document.createElement('div'); bar.id = 'gpsbar';
    bar.innerHTML = '<div id="gpstoast"></div><div id="gpsinfo"></div><div class="row"></div>';
    document.body.appendChild(bar);
    toast = bar.children[0]; info = bar.children[1];
    const mk = (k, label, fn) => { const b = btn[k] = document.createElement('button'); b.innerHTML = label; b.onclick = () => { b.blur(); fn(); }; bar.children[2].appendChild(b); };
    mk('loc', '📍<br>Poloha', () => { if (!G.on) start(); else if (!G.follow) { hold = null; G.follow = true; center(false); paint(); } else stop(); });
    mk('near', '◎<br>Najbližšia', () => { if (need()) { G.hooks.nearest(G.pos); } });
    mk('move', '⤓<br>Ku mne', () => { if (need()) G.hooks.moveHere(G.pos); });
    mk('face', '🧭<br>Natočiť', () => {
      compass(); const hd = heading(); if (hd === null) return G.say('Kompas nedostupný – zapni 📍 Poloha a chvíľu hýb mobilom.');
      const p = G.pos || { x: A.controls.target.x, y: -A.controls.target.z }; G.hooks.face(angleOf(hd, p.x, p.y));
    });
    mk('send', '📤<br>Odoslať', async () => { const d = G.hooks.data(); try { await navigator.share({ files: [new File([d.text], d.name.replace(/\.json$/, '.txt'), { type: 'text/plain' })], title: d.name }); } catch (e) { if (e.name !== 'AbortError') G.say('Odoslanie zlyhalo, použi „Stiahnuť opravy“.'); } });
    buttons();
    // značka polohy: bod, kruh presnosti a kužeľ smeru mobilu
    const m = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, side: THREE.DoubleSide });
    mark = new THREE.Group(); mark.visible = false;
    const dot = new THREE.Group(); const d0 = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 12), m(0xffffff, 1)), d1 = new THREE.Mesh(new THREE.SphereGeometry(0.65, 18, 12), m(0x1a73e8, 1)); d0.renderOrder = 1001; d1.renderOrder = 1002; dot.add(d0, d1);
    const rg = new THREE.RingGeometry(0.94, 1, 48); rg.rotateX(-Math.PI / 2); ring = new THREE.Mesh(rg, m(0x1a73e8, 0.8)); ring.renderOrder = 1000;
    const cg = new THREE.CircleGeometry(5, 16, Math.PI * 1.5 - 0.35, 0.7); cg.rotateX(-Math.PI / 2); cone = new THREE.Mesh(cg, m(0x1a73e8, 0.45)); cone.renderOrder = 1000;
    mark.add(dot, ring, cone); A.scene.add(mark);
    setInterval(() => { if (G.pos) draw(); }, 300);
    // posunutie mapy prstom alebo myšou vypne sledovanie, aby ťa mapa netrhala späť
    let down = null;
    const canvas = document.getElementById('c');
    addEventListener('pointerdown', e => { down = e.target === canvas ? [e.clientX, e.clientY] : null; }, true);
    addEventListener('pointermove', e => { if (down && G.follow && !window.__grab && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 15) { G.follow = false; hold = null; paint(); } }, true);
    addEventListener('pointerup', () => { down = null; }, true);
    // na mobile: stred mapy posuň nad panel (inak by poloha aj vybraná položka boli pod ním) a skry z tlačidiel klávesové skratky
    let off = 0;
    setInterval(() => {
      const el = [...document.querySelectorAll('.edpanel')].find(e => e.offsetHeight), r = el && el.getBoundingClientRect();
      const h = r && r.width > innerWidth - 40 ? Math.round((innerHeight - r.top) / 2) : 0;       // len keď je panel dole cez celú šírku
      if (h !== off) { off = h; if (h) A.camera.setViewOffset(innerWidth, innerHeight, 0, h, innerWidth, innerHeight); else A.camera.clearViewOffset(); A.camera.updateProjectionMatrix(); }
      if (touch) document.querySelectorAll('.edpanel button').forEach(b => { const s = b.textContent.replace(/\s*\((medzerník|Tab|Shift\+Tab|Del|[A-Z])\)$/, ''); if (s !== b.textContent) b.textContent = s; });
    }, 300);
    addEventListener('resize', () => { off = -1; });
    // semafory a modely budov sú priamo v app.js
    if (/semafor/i.test(location.search)) { while (!A.smGps) await new Promise(r => setTimeout(r, 200)); G.register(A.smGps); }
    else if (/budov/i.test(location.search)) { while (!A.edGps) await new Promise(r => setTimeout(r, 200)); G.register(A.edGps); }
    let was = '0'; try { was = localStorage.getItem('gps_on'); } catch (e) { }
    if (was === '1') start();
  })();
})();
