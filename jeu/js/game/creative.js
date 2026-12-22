// ============================================================
//  MODE CRÉATIF SDG — fait par math_0235
//  Ton île à toi : vol, objets à poser où tu vises, sauvegarde auto.
//  N : catalogue · clic : poser · R : tourner · X : supprimer
//  Double appui sur Saut : voler (Saut monte, Ctrl descend)
// ============================================================
(function () {
  const U = G.U;
  const CR = G.Creative = { active: false, open: false, sel: null, rot: 0, props: [], flying: false, color: 0 };
  const KEY = 'sdg_creatif_v1';
  const COLORS = [0xff5a5a, 0xffb020, 0xffe040, 0x5ad06a, 0x40b8ff, 0x8a5aff, 0xff6ad0, 0xffffff, 0x555560, 0x2a2a30];
  const mats = {};
  const mat = (c, o) => { const k = c + JSON.stringify(o || {}); return mats[k] || (mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.7, metalness: 0.05 }, o || {}))); };

  // ---------- catalogue ----------
  // chaque objet : nom, catégorie, taille de la boîte de collision, fabrication du modèle
  const box = (w, h, d, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.y = h / 2; m.castShadow = m.receiveShadow = true; return m; };
  const CAT = {
    cube: { n: 'Cube 2 m', c: 'Blocs', sz: [2, 2, 2], color: true, make: (c) => box(2, 2, 2, c) },
    grandcube: { n: 'Grand cube 4 m', c: 'Blocs', sz: [4, 4, 4], color: true, make: (c) => box(4, 4, 4, c) },
    plaque: { n: 'Plaque 4×4', c: 'Blocs', sz: [4, 0.4, 4], color: true, make: (c) => box(4, 0.4, 4, c) },
    plaque8: { n: 'Grande plaque 8×8', c: 'Blocs', sz: [8, 0.4, 8], color: true, make: (c) => box(8, 0.4, 8, c) },
    mur: { n: 'Mur 4 m', c: 'Blocs', sz: [4, 3.6, 0.4], color: true, make: (c) => box(4, 3.6, 0.4, c) },
    pilier: { n: 'Pilier', c: 'Blocs', sz: [0.8, 4, 0.8], color: true, make: (c) => box(0.8, 4, 0.8, c) },
    rampe: { n: 'Rampe', c: 'Blocs', sz: [4, 3.6, 4], color: true, ramp: true, make: (c) => {
      const g = new THREE.BufferGeometry();
      const v = [-2, 0, 2, 2, 0, 2, 2, 3.6, -2, -2, 0, 2, 2, 3.6, -2, -2, 3.6, -2, -2, 0, 2, -2, 3.6, -2, -2, 0, -2, 2, 0, 2, 2, 0, -2, 2, 3.6, -2, -2, 0, -2, -2, 3.6, -2, 2, 3.6, -2, -2, 0, -2, 2, 3.6, -2, 2, 0, -2, -2, 0, 2, -2, 0, -2, 2, 0, -2, -2, 0, 2, 2, 0, -2, 2, 0, 2];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat(c, { side: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; return m;
    } },
    sapin: { n: 'Sapin', c: 'Décor', sz: [1.2, 6, 1.2], make: () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2, 7), mat(0x6b4a2e)); t.position.y = 1; g.add(t); [[2, 2.6, 2.4], [1.5, 2.2, 3.8], [1, 1.8, 5]].forEach((q) => { const c = new THREE.Mesh(new THREE.ConeGeometry(q[0], q[1], 8), mat(0x2f7a3a)); c.position.y = q[2]; c.castShadow = true; g.add(c); }); return g; } },
    rocher: { n: 'Rocher', c: 'Décor', sz: [2.4, 1.8, 2.4], make: () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 0), mat(0x8a8680, { flatShading: true })); m.scale.set(1, 0.7, 1); m.position.y = 0.8; m.castShadow = true; return m; } },
    cactus: { n: 'Cactus', c: 'Décor', sz: [0.8, 4, 0.8], make: () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 4, 9), mat(0x3f8f3c)); t.position.y = 2; g.add(t); for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 8), mat(0x3f8f3c)); a.position.set(s * 0.8, 2.2 + s * 0.3, 0); g.add(a); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 8), mat(0x3f8f3c)); b.rotation.z = Math.PI / 2; b.position.set(s * 0.5, 1.7 + s * 0.3, 0); g.add(b); } g.traverse((o) => { o.castShadow = true; }); return g; } },
    palmier: { n: 'Palmier', c: 'Décor', sz: [0.8, 6, 0.8], make: () => { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 6, 7), mat(0x9a7a4a)); t.position.y = 3; g.add(t); for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 2.6), mat(0x3a9a3a)); l.position.set(Math.sin(i) * 1.1, 5.9, Math.cos(i) * 1.1); l.rotation.y = i; l.rotation.x = 0.35; g.add(l); } return g; } },
    tremplin: { n: 'Tremplin', c: 'Jeu', sz: [2.4, 0.4, 2.4], pad: true, make: () => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.3, 20), mat(0x333340)); b.position.y = 0.15; g.add(b); const t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.12, 20), mat(0xffb020, { emissive: 0x7a4000, emissiveIntensity: 0.5 })); t.position.y = 0.36; g.add(t); return g; } },
    lampe: { n: 'Lampe', c: 'Jeu', sz: [0.5, 3, 0.5], light: true, color: true, make: (c) => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3, 6), mat(0x333340)); p.position.y = 1.5; g.add(p); const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: c })); s.position.y = 3.1; g.add(s); return g; } },
    depart: { n: 'Point de départ', c: 'Jeu', sz: [2, 0.2, 2], spawn: true, make: () => { const g = new THREE.Group(); const d = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.2, 24), mat(0x9a40ff, { emissive: 0x4a1080, emissiveIntensity: 0.6 })); d.position.y = 0.1; g.add(d); return g; } },
  };
  CR.CAT = CAT;

  // ---------- objets posés ----------
  function build(p) {
    const def = CAT[p.t]; if (!def) return null;
    const color = COLORS[p.c || 0] || COLORS[0];
    const m = def.make(color);
    m.position.set(p.x, p.y, p.z); m.rotation.y = p.r * Math.PI / 2;
    G.scene.add(m);
    const e = G.World.ent('prop', 'stone', 9999, { structural: true });
    e.invulnerable = true; e.creative = p; e.meshes.push(m); e.noPickaxe = true;
    const sw = (p.r % 2) ? def.sz[2] : def.sz[0], sd = (p.r % 2) ? def.sz[0] : def.sz[2];
    const P = G.Phys;
    if (def.ramp) G.World.addCol(e, P.ramp(p.x - 2, p.y, p.z - 2, p.x + 2, p.y + 3.6, p.z + 2, [3, 2, 1, 0][p.r % 4]));
    else if (def.sz[1] > 0) G.World.addCol(e, P.box(p.x - sw / 2, p.y, p.z - sd / 2, p.x + sw / 2, p.y + def.sz[1], p.z + sd / 2));
    if (def.light && CR.lights < 12) { const l = new THREE.PointLight(color, 4, 14, 1.6); l.position.set(p.x, p.y + 3.1, p.z); G.scene.add(l); e.light = l; CR.lights++; }
    p.e = e; p.m = m;
    return e;
  }
  function unbuild(p) {
    const e = p.e; if (!e) return;
    for (const c of e.cols) G.Phys.remove(c);
    G.scene.remove(p.m);
    if (e.light) { G.scene.remove(e.light); CR.lights--; }
    const i = G.World.ents.indexOf(e); if (i >= 0) G.World.ents.splice(i, 1);
    e.dead = true; p.e = null; p.m = null;
  }
  const multi = () => !!(G.Net && G.Net.match);
  const host = () => !multi() || G.Net.isHost();
  const pack = (p) => ({ t: p.t, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: p.r, c: p.c || 0 });
  function save() {
    if (!host()) return; // à plusieurs, c'est l'île de l'hôte
    try { localStorage.setItem(KEY, JSON.stringify(CR.props.map((p) => ({ t: p.t, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: p.r, c: p.c || 0 })))); } catch (e) {}
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }

  // ---------- entrer / sortir ----------
  CR.enter = function () {
    if (CR.active) CR.leave();
    CR.active = true; CR.lights = 0; CR.flying = false; CR.lastJump = -9;
    CR.props = host() ? load() : []; CR.props.forEach(build);
    const pl = G.player;
    pl.infiniteMats = true; pl.infiniteAmmo = true; pl.invulnerable = !multi(); // à plusieurs : on peut s'affronter (1v1, 2v2…)
    CR.syncT = 1;
    pl.mats = { wood: 999, stone: 999, metal: 999 };
    const sp = CR.props.find((p) => p.t === 'depart');
    if (sp) { pl.pos.set(sp.x, sp.y + 0.3, sp.z); pl.vel.set(0, 0, 0); }
    ensureUI();
    setTimeout(() => G.HUD.notify('MODE CRÉATIF : ' + G.Input.actName('creative') + ' = catalogue · double ' + G.Input.actName('jump') + ' = voler', 6), 1500);
  };
  CR.leave = function () {
    if (!CR.active) return;
    save();
    for (const p of CR.props) unbuild(p);
    CR.props = []; CR.active = false; CR.flying = false; CR.sel = null; CR.close();
    if (CR.ghost) { G.scene.remove(CR.ghost); CR.ghost = null; }
  };

  // ---------- catalogue (fenêtre) ----------
  function ensureUI() {
    if (document.getElementById('cr-panel')) return;
    const el = document.createElement('div'); el.id = 'cr-panel'; el.className = 'hidden';
    document.getElementById('hud').appendChild(el);
    const bar = document.createElement('div'); bar.id = 'cr-bar'; document.getElementById('hud').appendChild(bar);
  }
  CR.render = function () {
    const el = document.getElementById('cr-panel'); if (!el) return;
    const cats = {};
    for (const k in CAT) (cats[CAT[k].c] = cats[CAT[k].c] || []).push(k);
    let h = '<div class="cr-box"><div class="cr-h fn">CATALOGUE CRÉATIF</div><div class="cr-sub">Choisis un objet, puis vise et clique pour le poser. R : tourner · X : supprimer l\'objet visé.</div>';
    for (const c in cats) h += `<div class="cr-cat fn">${c}</div><div class="cr-grid">` + cats[c].map((k) => `<div class="cr-it ${CR.sel === k ? 'sel' : ''}" data-k="${k}">${CAT[k].n}</div>`).join('') + '</div>';
    h += '<div class="cr-cat fn">Couleur</div><div class="cr-cols">' + COLORS.map((c, i) => `<span class="cr-col ${CR.color === i ? 'sel' : ''}" data-c="${i}" style="background:#${c.toString(16).padStart(6, '0')}"></span>`).join('') + '</div>';
    h += `<div class="cr-foot"><span>${CR.props.length} objet${CR.props.length > 1 ? 's' : ''} sur ton île</span><button class="btn red" id="cr-clear">Tout effacer</button><button class="btn" id="cr-close">Fermer</button></div></div>`;
    el.innerHTML = h;
    el.querySelectorAll('[data-k]').forEach((d) => d.onclick = () => { CR.select(d.dataset.k); CR.close(); });
    el.querySelectorAll('[data-c]').forEach((d) => d.onclick = () => { CR.color = +d.dataset.c; if (CR.ghost && CR.sel) CR.select(CR.sel); CR.render(); G.Audio.play('ui_click'); });
    document.getElementById('cr-close').onclick = () => CR.close();
    document.getElementById('cr-clear').onclick = () => { if (!confirm('Effacer tous les objets de ton île ?')) return; for (const p of CR.props) unbuild(p); CR.props = []; save(); CR.render(); };
  };
  CR.toggle = function () { ensureUI(); if (CR.open) CR.close(); else { CR.open = true; G.Game.ignoreUnlock = true; G.Input.exitLock(); CR.render(); document.getElementById('cr-panel').classList.remove('hidden'); G.Audio.play('ui_click'); setTimeout(() => { G.Game.ignoreUnlock = false; }, 300); } };
  CR.close = function () { if (!CR.open) return; CR.open = false; const el = document.getElementById('cr-panel'); if (el) el.classList.add('hidden'); G.Input.requestLock(); };
  CR.select = function (k) {
    CR.sel = k;
    if (CR.ghost) G.scene.remove(CR.ghost);
    CR.ghost = CAT[k].make(COLORS[CR.color]);
    CR.ghost.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.5; o.material.depthWrite = false; o.castShadow = false; } });
    G.scene.add(CR.ghost);
    G.player.exitBuild && G.player.exitBuild();
    G.player.equip(-1);
  };
  CR.deselect = function () { CR.sel = null; if (CR.ghost) { G.scene.remove(CR.ghost); CR.ghost = null; } };

  // ---------- chaque image ----------
  const tmpV = new THREE.Vector3();
  CR.update = function (dt) {
    if (CR.active && multi() && G.Net.isHost()) { CR.syncT -= dt; if (CR.syncT <= 0) { CR.syncT = 5; G.Net.mSend({ t: 'cp', a: 'all', list: CR.props.slice(0, 400).map(pack) }); } }
    if (!CR.active) return;
    const pl = G.player, In = G.Input;
    const modal = G.HUD.modalOpen() || CR.open;
    const bar = document.getElementById('cr-bar');
    if (bar) bar.innerHTML = `<b class="fn">CRÉATIF</b> ${CR.flying ? '✈ vol' : ''} · ${CR.sel ? 'Objet : ' + CAT[CR.sel].n + ' (clic : poser · R : tourner · clic droit : annuler)' : esc(In.actName('creative')) + ' : catalogue'} · X : supprimer`;
    if (!modal && In.locked) {
      if (In.hit('creative')) { CR.toggle(); return; }
      // vol : double appui sur Saut
      if (In.hit('jump')) { const t = G.Game.time; if (t - CR.lastJump < 0.3) { CR.flying = !CR.flying; G.HUD.notify(CR.flying ? 'VOL ACTIVÉ' : 'VOL DÉSACTIVÉ', 1); } CR.lastJump = t; }
      if (In.wasPressed('KeyR') && CR.sel) { CR.rot = (CR.rot + 1) % 4; G.Audio.play('ui_hover'); }
      if (pl.control.firePressed && CR.sel && CR.ghost && CR.ghost.visible) place();
      if (In.mouse.rightPressed && CR.sel) CR.deselect();
      if (In.hit('drop') || In.wasPressed('Delete')) remove();
    }
    if (CR.flying && !pl.dead) {
      const fx = -Math.sin(pl.camYaw), fz = -Math.cos(pl.camYaw), rx = Math.cos(pl.camYaw), rz = -Math.sin(pl.camYaw);
      const sp = (In.down('sprint') ? 26 : 12) * dt;
      const f = modal ? 0 : In.forward(), s = modal ? 0 : In.strafe();
      const up = modal ? 0 : (In.down('jump') ? 1 : 0) - (In.down('crouchHold') || In.down('crouch') ? 1 : 0);
      pl.pos.x += (fx * f + rx * s) * sp; pl.pos.z += (fz * f + rz * s) * sp; pl.pos.y = Math.max(G.Terrain.height(pl.pos.x, pl.pos.z) - 1, pl.pos.y + up * sp);
      pl.vel.set(0, 0, 0); pl.noFallT = 1; pl.airT = 0; pl.fallStartY = pl.pos.y;
    }
    // tremplins
    for (const p of CR.props) if (CAT[p.t].pad && Math.abs(pl.pos.x - p.x) < 1.2 && Math.abs(pl.pos.z - p.z) < 1.2 && Math.abs(pl.pos.y - (p.y + 0.4)) < 0.5 && pl.vel.y <= 0.5) { pl.vel.y = 22; pl.grounded = false; pl.noFallT = 4; G.Audio.play('launchpad', { pos: [p.x, p.y, p.z] }); }
    // aperçu de l'objet là où l'on vise
    if (CR.ghost) {
      const hit = aim();
      CR.ghost.visible = !!hit && !modal;
      if (hit) { CR.ghost.position.set(hit.x, hit.y, hit.z); CR.ghost.rotation.y = CR.rot * Math.PI / 2; }
    }
  };
  function aim() {
    const r = G.player.aimRay();
    const h = G.Phys.raycast(r.o.x, r.o.y, r.o.z, r.d.x, r.d.y, r.d.z, 60, { mask: 3 });
    const tH = (x, z) => G.Terrain.height(x, z);
    let x, y, z;
    if (h) { x = h.x + (h.nx || 0) * 0.01; y = h.y; z = h.z; if (h.ny != null && h.ny < 0.5 && h.nx != null) { x += h.nx * (CAT[CR.sel].sz[0] / 2); z += (h.nz || 0) * (CAT[CR.sel].sz[2] / 2); } }
    else { x = r.o.x + r.d.x * 14; z = r.o.z + r.d.z * 14; y = tH(x, z); }
    // grille de 0,5 m (objets bien alignés)
    x = Math.round(x * 2) / 2; z = Math.round(z * 2) / 2; y = Math.round(y * 4) / 4;
    return { x, y, z };
  }
  function place() {
    const g = CR.ghost.position;
    const p = { t: CR.sel, x: g.x, y: g.y, z: g.z, r: CR.rot, c: CAT[CR.sel].color ? CR.color : 0 };
    if (CAT[CR.sel].spawn) { for (const q of CR.props.filter((q) => q.t === 'depart')) { unbuild(q); CR.props.splice(CR.props.indexOf(q), 1); } }
    if (CR.props.length >= 1500) { G.HUD.notify('Limite de 1500 objets atteinte', 2); return; }
    build(p); CR.props.push(p); save();
    if (multi()) G.Net.mSend({ t: 'cp', a: 'add', p: pack(p) });
    G.Audio.play('build', { mat: 'stone', pos: [g.x, g.y + 1, g.z] });
  }
  function remove() {
    const r = G.player.aimRay();
    const h = G.Phys.raycast(r.o.x, r.o.y, r.o.z, r.d.x, r.d.y, r.d.z, 60, { mask: 3 });
    if (!h || !h.ent || !h.ent.creative) { // les objets sans collision (lampes, tremplins…) : le plus proche du point visé
      let best = null, bd = 2.5; const pt = h ? tmpV.set(h.x, h.y, h.z) : null;
      if (pt) for (const p of CR.props) { const d = Math.hypot(p.x - pt.x, p.y - pt.y, p.z - pt.z); if (d < bd) { bd = d; best = p; } }
      if (!best) return;
      unbuild(best); CR.props.splice(CR.props.indexOf(best), 1); save(); if (multi()) G.Net.mSend({ t: 'cp', a: 'del', p: pack(best) }); G.Audio.play('destroy', { mat: 'wood' }); return;
    }
    const p = h.ent.creative;
    unbuild(p); CR.props.splice(CR.props.indexOf(p), 1); save();
    if (multi()) G.Net.mSend({ t: 'cp', a: 'del', p: pack(p) });
    G.Audio.play('destroy', { mat: 'stone', pos: [h.x, h.y, h.z] });
  }
  // objets posés par les autres joueurs de la partie
  const same = (a, b) => a.t === b.t && Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05 && Math.abs(a.z - b.z) < 0.05;
  CR.netProp = function (m) {
    if (!CR.active) return;
    if (m.a === 'add' && m.p && !CR.props.some((q) => same(q, m.p))) { const p = Object.assign({}, m.p); build(p); CR.props.push(p); save(); }
    else if (m.a === 'del' && m.p) { const q = CR.props.find((x) => same(x, m.p)); if (q) { unbuild(q); CR.props.splice(CR.props.indexOf(q), 1); save(); } }
    else if (m.a === 'all' && !host() && Array.isArray(m.list)) {
      // l'île de l'hôte : on ajoute ce qui manque
      for (const p0 of m.list) if (!CR.props.some((q) => same(q, p0))) { const p = Object.assign({}, p0); build(p); CR.props.push(p); }
    }
  };
  const esc = (s) => String(s || '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
})();
