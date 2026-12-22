// ============================================================
//  Menus : titre, salon 3D, passe SDG, défis, casier,
//  carrière, paramètres, écrans de fin
// ============================================================
(function () {
  const U = G.U, C = G.Cosmetics, CH = G.Char;
  const MN = { screen: null, tab: 'salon', passPage: 0, lockerCat: 'skin', lockerEmoteSlot: 0, preview: null };
  G.Menu = MN;
  const esc = (s) => String(s || '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

  // ------------------------------------------------------------
  //  Scène 3D du salon
  // ------------------------------------------------------------
  const LOBBY_SPOTS = [[1.75, -0.6], [-1.75, -0.6], [3.3, -1.4]];
  function buildLobbyScene() {
    const s = new THREE.Scene();
    // fond dégradé
    const bg = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: { time: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float time; varying vec3 vP;
        void main(){ vec3 d = normalize(vP); float h = d.y;
          vec3 top = vec3(0.08,0.25,0.75), mid = vec3(0.2,0.55,1.0), bot = vec3(0.35,0.2,0.75);
          vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.7)) : mix(mid, bot, pow(-h, 0.6));
          float a = atan(d.x, d.z);
          float rays = pow(max(0.0, sin(a * 9.0 + time * 0.15)), 8.0) * smoothstep(-0.1, 0.5, h) * 0.18;
          c += vec3(0.6,0.8,1.0) * rays;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }` }));
    s.add(bg);
    MN.bg = bg;
    // plateforme
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.3, 40), new THREE.MeshLambertMaterial({ color: 0x2a4aa8 }));
    plat.position.y = -0.15; s.add(plat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.04, 8, 60), new THREE.MeshBasicMaterial({ color: 0x9ad8ff }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; s.add(ring);
    const glowM = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), new THREE.MeshBasicMaterial({ map: G.Tex.get('glow'), color: 0x6ab8ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glowM.rotation.x = -Math.PI / 2; glowM.position.y = 0.02; s.add(glowM);
    // îlots flottants décoratifs
    const rockM = new THREE.MeshLambertMaterial({ color: 0x7a8aa0, flatShading: true }), grassM = new THREE.MeshLambertMaterial({ color: 0x5ac040, flatShading: true });
    MN.islands = [];
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const r = U.rand(0.8, 2.2);
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.6, 6), rockM); rock.rotation.x = Math.PI; rock.position.y = -r * 0.8; g.add(rock);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 6), grassM); g.add(top);
      if (Math.random() < 0.7) { const t = new THREE.Mesh(new THREE.ConeGeometry(r * 0.4, r * 1.4, 6), new THREE.MeshLambertMaterial({ color: 0x2f7a35, flatShading: true })); t.position.set(r * 0.3, r * 0.7, 0); g.add(t); }
      const a = i / 7 * Math.PI * 1.4 - Math.PI * 0.7 + Math.PI;
      g.position.set(Math.sin(a) * U.rand(18, 26), U.rand(-2, 3), Math.cos(a) * U.rand(18, 26));
      g.userData.base = g.position.y; g.userData.ph = Math.random() * 6;
      s.add(g); MN.islands.push(g);
    }
    // bus volant au loin
    if (G.Bus.model) {
      const bus = G.Bus.model.clone(true);
      bus.visible = true; bus.scale.setScalar(0.35);
      bus.position.set(-9, 6.5, -22); bus.rotation.y = 0.5;
      s.add(bus); MN.bus = bus;
    }
    s.add(new THREE.HemisphereLight(0xcfe4ff, 0x40306a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 5, 4); s.add(key);
    const rim = new THREE.DirectionalLight(0x9ad0ff, 2.0); rim.position.set(-4, 3, -4); s.add(rim);
    MN.lobbyScene = s;
    MN.lobbyCam = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 200);
    MN.lobbyCam.position.set(0, 1.25, 6.2);
    MN.lobbyCam.lookAt(0, 1.0, 0);
    MN.rotY = 0.35; MN.rotV = 0;
    MN.particles = [];
    // décor du salon SDG : place au coucher du soleil, immeubles stylisés et palmiers (original)
    MN.decor = new THREE.Group();
    {
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(120, 48), new THREE.MeshLambertMaterial({ color: 0x3a2a5a }));
      plaza.rotation.x = -Math.PI / 2; plaza.position.y = -0.62; MN.decor.add(plaza);
      const lines = new THREE.Mesh(new THREE.RingGeometry(6, 6.25, 64), new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.5 }));
      lines.rotation.x = -Math.PI / 2; lines.position.y = -0.6; MN.decor.add(lines);
      const wallC = [0x6a3a9a, 0x4a2a7a, 0x8a4aa8, 0x3a2a6a, 0x5a3a8a];
      const winM = new THREE.MeshBasicMaterial({ color: 0xffc860 });
      const rnd = U.RNG(77);
      for (let i = 0; i < 16; i++) {
        const a = Math.PI + (i / 15 - 0.5) * Math.PI * 1.25;
        const r = 85 + rnd() * 20, w = 9 + rnd() * 8, h = 6 + rnd() * 12;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 4), new THREE.MeshLambertMaterial({ color: wallC[i % wallC.length] }));
        b.position.set(Math.sin(a) * r, h / 2 - 0.6, Math.cos(a) * r); b.lookAt(0, h / 2 - 0.6, 0); MN.decor.add(b);
        for (let k = 0; k < 6; k++) {
          if (rnd() < 0.35) continue;
          const wi = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), winM);
          wi.position.set((rnd() - 0.5) * (w - 1.2), (rnd() - 0.3) * (h - 2), 2.02); b.add(wi);
        }
      }
      const trunkM = new THREE.MeshLambertMaterial({ color: 0x7a5232 }), leafM = new THREE.MeshLambertMaterial({ color: 0x2f9a5a });
      for (const [x, z] of [[-13, -16], [14, -18], [-22, -9], [23, -10]]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 5, 6), trunkM); t.position.set(x, 1.9, z); MN.decor.add(t);
        for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 2.4), leafM); l.position.set(x + Math.sin(k) * 0.9, 4.5, z + Math.cos(k) * 0.9); l.rotation.set(0.35, k, 0); MN.decor.add(l); }
      }
    }
    s.add(MN.decor);
    // socles et rayons de lumière des places du groupe (façon salon SDG)
    MN.pads = [];
    const padM = new THREE.MeshLambertMaterial({ color: 0x2a1650 }), ringM = new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.85 });
    const beamM = new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const sp of LOBBY_SPOTS) {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.14, 32), padM); pad.position.y = -0.07; g.add(pad);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 48), ringM); ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; g.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 3.2, 32, 1, true), beamM); beam.position.y = 1.6; beam.visible = false; g.add(beam);
      g.userData.beam = beam; g.position.set(sp[0], 0, sp[1]); s.add(g); MN.pads.push(g);
    }
  }

  // Personnage d'aperçu
  MN.setPreview = function () {
    const eq = G.Store.data.equipped;
    const skin = MN.previewSkin || eq.skin;
    if (MN.preview) { G.Char.dispose(MN.preview); }
    const c = CH.build(skin, { back: MN.previewBack || eq.back });
    MN.lobbyScene.add(c.root);
    c.anim.hold = 'none';
    MN.preview = c;
    MN.previewHeld = null;
    MN.previewGlider = null;
    MN.updatePreviewExtras();
  };
  // Coéquipiers IA affichés à côté du joueur dans le salon (duo / section)
  MN.lobbyMates = [];
  MN.mateEmotes = {};
  // En groupe : impossible de choisir un mode trop petit (à 2 : pas de solo ; à 3 : pas de duo…)
  const MODE_TAILLE = { solo: 1, duo: 2, trio: 3, squad: 4 };
  MN.partyCount = () => (G.Net && G.Net.party ? G.Net.partySize() : 1);
  MN.modeAllowed = function (mode, n) {
    n = n || MN.partyCount();
    if (n <= 1) return true;
    if (MODE_TAILLE[mode]) return MODE_TAILLE[mode] >= n;
    if (mode === 'duel') return n === 2;
    return true;   // équipe contre équipe, terrain de jeu, créatif
  };
  MN.enforcePartyMode = function () {
    const s = G.Store.data.settings, n = MN.partyCount();
    if (MN.modeAllowed(s.mode, n)) return false;
    s.mode = n <= 2 ? 'duo' : n === 3 ? 'trio' : 'squad';
    G.Store.save();
    G.HUD && G.HUD.notify && G.HUD.notify('Groupe de ' + n + ' : mode ' + (s.mode === 'squad' ? 'escouade' : s.mode), 2.5);
    return true;
  };
  MN.refreshLobbyMates = function () {
    const N = G.Net, inLobby = MN.tab === 'salon' && MN.screen === 'salon';
    const party = inLobby && N && N.party ? N.party.members.filter((m) => m.id !== N.me()).slice(0, 3) : [];
    const sig = inLobby + '|' + party.map((m) => m.id + ':' + (m.skin || '')).join(',');
    if (MN.mateSig === sig) return;
    MN.mateSig = sig;
    if (MN.enforcePartyMode()) setTimeout(() => MN.refreshLobby(), 0);
    for (const m of MN.lobbyMates) G.Char.dispose(m.c);
    MN.lobbyMates = [];
    party.forEach((pm, i) => {
      const skin = C.items[pm.skin] && C.items[pm.skin].cat === 'skin' ? pm.skin : 'skin_recrue';
      const c = CH.build(skin, {});
      c.anim.hold = 'none';
      MN.lobbyScene.add(c.root);
      MN.lobbyMates.push({ c, id: pm.id, x: LOBBY_SPOTS[i][0], z: LOBBY_SPOTS[i][1], ph: Math.random() * 6 });
    });
  };
  MN.onMateEmote = function (id, emote) {
    const m = MN.lobbyMates.find((x) => x.id === id);
    if (m && C.items[emote]) { m.c.anim.emote = emote; m.c.anim.emoteT = 0; }
  };
  // étiquettes HTML au-dessus de chaque place (pseudo + prêt / pas prêt, ou « + » pour inviter)
  const _tv = new THREE.Vector3();
  function updateTags() {
    const box = document.getElementById('lb-tags'); if (!box) return;
    if (MN.screen !== 'salon') { if (box.innerHTML) box.innerHTML = ''; MN.tagSig = ''; return; }
    const N = G.Net, party = N && N.party ? N.party : null;
    const me = { pseudo: (N && N.profile && N.profile.pseudo) || G.Store.data.name || 'Joueur', leader: party && party.leader === N.me(), ready: true, self: true };
    const slots = [me];
    for (let i = 0; i < 3; i++) {
      const m = MN.lobbyMates[i];
      if (m) { const pm = party.members.find((x) => x.id === m.id) || {}; slots.push({ pseudo: pm.pseudo || '?', leader: party.leader === m.id, ready: party.leader === m.id || !!pm.ready, id: m.id }); }
      else slots.push(null);
    }
    const sig = JSON.stringify(slots);
    if (sig !== MN.tagSig) {
      MN.tagSig = sig;
      box.innerHTML = slots.map((sl, i) => sl ? `<div class="lt" data-i="${i}"><div class="lt-n">${sl.leader ? '👑 ' : ''}${MN.esc(sl.pseudo)}</div><div class="lt-s ${sl.ready ? 'ok' : 'no'}">${sl.self && !party ? 'Toi' : sl.leader ? 'Chef du groupe' : sl.ready ? 'Prêt' : 'Pas prêt'}</div></div>`
        : `<button class="lt-plus" data-i="${i}" title="Inviter un ami">+</button>`).join('');
      box.querySelectorAll('.lt-plus').forEach((b) => b.onclick = () => { G.Audio.play('ui_click'); MN.showTab('amis'); });
    }
    const cam = MN.lobbyCam, w = window.innerWidth, h = window.innerHeight;
    box.querySelectorAll('[data-i]').forEach((el) => {
      const i = +el.dataset.i;
      const x = i === 0 ? (MN.previewX || 0) : LOBBY_SPOTS[i - 1][0], z = i === 0 ? 0 : LOBBY_SPOTS[i - 1][1];
      _tv.set(x, el.classList.contains('lt-plus') ? 1.0 : 2.02, z).project(cam);
      el.style.left = ((_tv.x + 1) / 2 * w) + 'px'; el.style.top = ((1 - _tv.y) / 2 * h) + 'px';
    });
    MN.pads.forEach((p, i) => { p.userData.beam.visible = !!MN.lobbyMates[i]; });
  }
  MN.esc = (t) => String(t == null ? '' : t).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  MN.updatePreviewExtras = function () {
    const c = MN.preview;
    if (!c) return;
    if (MN.previewHeld) { MN.previewHeld.parent.remove(MN.previewHeld); MN.previewHeld = null; }
    if (MN.previewGlider) { c.root.remove(MN.previewGlider); MN.previewGlider = null; }
    c.anim.mode = 'ground'; c.anim.hold = 'none';
    const eq = G.Store.data.equipped;
    if (MN.previewMode === 'pickaxe') {
      const m = CH.pickaxeModel(MN.previewPick || eq.pickaxe); m.rotation.x = -Math.PI / 2; m.position.y = 0.05;
      c.J.weapon.add(m); MN.previewHeld = m; c.anim.hold = 'melee';
    } else if (MN.previewMode === 'wrap') {
      const m = G.WModels.weapon('ar', 4, MN.previewWrap || eq.wrap); c.J.weapon.add(m); MN.previewHeld = m; c.anim.hold = 'rifle';
    } else if (MN.previewMode === 'glider') {
      const g = CH.gliderModel(MN.previewGlider2 || eq.glider); g.position.y = 1.9; c.root.add(g); MN.previewGlider = g; c.anim.mode = 'glide';
    }
  };
  MN.stopEmoteSnd = function () { if (MN.emoteSnd) { MN.emoteSnd.stop(); MN.emoteSnd = null; } };
  MN.previewEmote = function (id) {
    if (!MN.preview) return;
    MN.stopEmoteSnd();
    MN.preview.anim.emote = id; MN.preview.anim.emoteT = 0;
    const it = C.items[id];
    // musique déposée sur GitHub (dossier sons/musique-danse-house…) en priorité
    if (it && it.music && G.Audio.hasCustom('emote_' + it.music)) {
      G.Audio.stopMusic(0.2);
      MN.emoteSnd = G.Audio.playCustom('emote_' + it.music, { loop: !!it.loop, maxDur: it.loop ? 0 : 12 });
      MN.emoteMusicId = id;
    } else if (MN.screen !== 'title' && !(G.Audio.music && G.Audio.music.name === 'menu')) MN.menuMusic();
  };
  MN.menuMusic = function () { G.Audio.playMusic('menu'); };

  MN.frame = function (dt) {
    // compteur de FPS aussi dans le salon et les menus
    {
      let el = document.getElementById('fps-menu');
      if (!el) { el = document.createElement('div'); el.id = 'fps-menu'; document.body.appendChild(el); }
      const on = !!G.Store.data.settings.showFps;
      el.style.display = on ? '' : 'none';
      MN.fpsT = (MN.fpsT || 0) - dt;
      if (on && MN.fpsT <= 0) { MN.fpsT = 0.25; const f = G.clock.fps; el.innerHTML = `<b style="color:${f >= 50 ? '#7dff6a' : f >= 30 ? '#ffd83a' : '#ff6a6a'}">${f} FPS</b>`; }
    }

    if (!MN.lobbyScene) return;
    // écran titre : survol de l'île en arrière-plan
    if (MN.screen === 'title') {
      const cam = G.camera, t = G.clock.time * 0.035;
      cam.position.set(Math.sin(t) * 560, 190 + Math.sin(t * 2.3) * 20, Math.cos(t) * 560);
      cam.lookAt(0, 20, 0);
      cam.fov = 60; cam.updateProjectionMatrix();
      // le bus volant fait le tour de l'île
      const bm = G.Bus.model;
      if (bm) {
        const bt = t * 1.6 + 0.9;
        bm.visible = true;
        bm.position.set(Math.sin(bt) * 330, 150 + Math.sin(bt * 3) * 4, Math.cos(bt) * 330);
        bm.rotation.set(0, bt, Math.sin(G.clock.time) * 0.03);
        G.Bus.balloon.rotation.y += dt * 0.3;
      }
      G.Sky.update(dt, cam.position, U.v1.set(0, 0, 0));
      G.Veg.update(dt);
      if (G.Ambient) G.Ambient.update(dt, null);
      G.Post.render(G.scene, cam);
      return;
    }
    MN.bg.material.uniforms.time.value += dt;
    for (const g of MN.islands) { g.userData.ph += dt * 0.6; g.position.y = g.userData.base + Math.sin(g.userData.ph) * 0.3; g.rotation.y += dt * 0.05; }
    if (MN.bus) {
      const t = G.clock.time * 0.12;
      MN.bus.position.set(Math.sin(t) * 22 - 2, 6.5 + Math.sin(t * 3) * 0.4, -48 + Math.cos(t) * 5);
      MN.bus.rotation.y = Math.atan2(Math.sin(t) * 5, Math.cos(t) * 14);
      if (MN.bus.children[MN.bus.children.length - 1]) MN.bus.traverse((o) => { if (o.userData.flame) o.scale.y = 0.8 + Math.random() * 0.5; });
    }
    if (MN.preview) {
      const c = MN.preview;
      if (!MN.dragging) MN.rotV = U.damp(MN.rotV, 0, 3, dt);
      MN.rotY += MN.rotV * dt;
      // au salon le perso reste face à la caméra : on peut le tourner un peu, il revient tout seul
      if (MN.screen === 'salon' || MN.screen === 'amis') {
        MN.rotY = U.clamp(MN.rotY, -0.75, 0.75);
        if (!MN.dragging) { MN.rotY = U.damp(MN.rotY, 0.12, 2.5, dt); MN.rotV = 0; }
      }
      c.root.rotation.y = MN.rotY + (MN.screen === 'title' ? G.clock.time * 0.25 : 0);
      c.root.position.set(MN.previewX || 0, 0, 0);
      c.anim.speed = 0; c.anim.grounded = true;
      if (c.anim.emote && CH.emoteDone(c)) { c.anim.emote = null; }
      if (MN.emoteSnd && (!c.anim.emote || MN.screen !== 'salon' || G.Game.state !== 'menu')) { MN.stopEmoteSnd(); if (G.Game.state === 'menu' && MN.screen !== 'title') MN.menuMusic(); }
      CH.animate(c, dt);
      if (c.anim.mode === 'glide') { c.root.position.y = 0.4 + Math.sin(G.clock.time * 1.5) * 0.08; }
    }
    for (const m of MN.lobbyMates) {
      m.ph += dt;
      m.c.root.position.set(m.x, 0, m.z);
      m.c.root.rotation.y = (m.x > 0 ? -0.3 : 0.3) + Math.sin(m.ph * 0.4) * 0.08;
      m.c.anim.speed = 0; m.c.anim.grounded = true;
      if (m.c.anim.emote && (CH.emoteDone(m.c) || m.c.anim.emoteT > 12)) m.c.anim.emote = null;
      CH.animate(m.c, dt);
    }
    for (const p of MN.pads) p.visible = MN.screen === 'salon';
    for (const g of MN.islands) g.visible = false;
    if (MN.decor) MN.decor.visible = MN.screen === 'salon' || MN.screen === 'amis';
    if (MN.bus) MN.bus.visible = false;
    updateTags();
    // caméra : position selon l'écran
    const cam = MN.lobbyCam;
    const tx = MN.camX || 0;
    cam.position.x = U.damp(cam.position.x, tx, 4, dt);
    const wide = MN.screen === 'salon';
    cam.position.z = U.damp(cam.position.z, wide ? 9.4 : 6.2, 4, dt);
    cam.position.y = U.damp(cam.position.y, wide ? 1.55 : 1.25, 4, dt);
    cam.lookAt(cam.position.x + (wide ? 0.5 : 0), wide ? 1.05 : 1.0, 0);
    // particules
    G.renderer.setClearColor(0x2060d0);
    G.Post.render(MN.lobbyScene, cam);
  };

  // ------------------------------------------------------------
  //  DOM
  // ------------------------------------------------------------
  MN.init = function () {
    buildLobbyScene();
    const root = document.createElement('div');
    root.id = 'menu-root';
    root.innerHTML = `
      <div id="m-title" class="menu-screen hidden">
        <div class="logo-big"><img class="logo-img" src="img/logo.png" alt=""><span class="logo-f">SDG</span><span class="logo-sub">BATTLE ROYALE</span></div>
        <div class="press fn">Cliquez pour commencer</div>
        <div class="version">SDG · fait par math_0235 · 100 % généré par le code</div>
      </div>
      <div id="m-top" class="hidden">
        <div class="mlogo fn"><img src="img/logo.png" alt="">SDG<span>BR</span></div>
        <div class="tabs">
          <div class="tab fn" data-tab="salon">Salon</div>
          <div class="tab fn" data-tab="boutique">Boutique</div>
          <div class="tab fn" data-tab="pass">Passe SDG</div>
          <div class="tab fn" data-tab="defis">Défis <span class="badge" id="chal-badge"></span></div>
          <div class="tab fn" data-tab="casier">Casier</div>
          <div class="tab fn" data-tab="carriere">Carrière</div>
        </div>
        <div class="spacer"></div>
        <div class="vb-box" title="SDG-Coins"><span class="vb">S</span><span class="fn" id="top-vb">0</span></div>
        <div class="lvl-box"><div class="lvl-star fn" id="top-lvl">1</div><div class="lvl-info"><div class="ln fn">NIVEAU <span id="top-lvl2">1</span></div><div class="xpbar"><div id="top-xp"></div></div><div class="ln" style="font-family:Arial;font-size:11px;opacity:.8" id="top-xpt"></div></div></div>
        <div class="icon-btn" id="btn-settings" title="Paramètres">⚙</div>${/launcher=1/.test(location.search) ? '<div class="icon-btn" id="btn-launcher" title="Retour à SDG Launcher" style="margin-left:8px">⏻</div>' : ''}
      </div>
      <div id="m-lobby" class="menu-screen hidden">
        <div class="lb-card" id="lb-card"></div>
        <div class="news hidden" id="lobby-news"><button class="btn" id="news-close" style="float:right">✕</button><h3 class="fn">NOUVEAUTÉS — SAISON 1</h3>
          <p style="color:#ffd070">★ BIENVENUE DANS SDG ! Nouveau nom, nouveau logo, nouvelles couleurs.</p>
          <p style="color:#ffd070">★ SÉRIES D'ÉLIMINATIONS : enchaîne les éliminations en moins de 12 s → DOUBLE, TRIPLE… jusqu'à SDG IMPARABLE, avec XP bonus. Série de 5, 10 et 15 sans mourir : +50 bouclier.</p>
          <p style="color:#ffd070">★ RÉCOMPENSE DU JOUR : connecte-toi chaque jour pour gagner jusqu'à 750 SDG-Coins (cycle de 7 jours).</p>
          <p style="color:#ffd070">★ NOUVELLE ARME : le Fusil à plasma SDG (épique et légendaire), balles violettes qui font fondre les constructions.</p>
          <p>• Une nouvelle île avec 12 lieux nommés : Cité Verticale, Parc des Pins, Usine Rouillée, Ferme Fatale, Château Royal, Village des Sources, Plage Paradis, Lac Trésor, Galerie Marchande, Chalet du Pic, Docks Délabrés et la nouvelle BASE MILITAIRE — sans oublier le mystérieux TEMPLE PERDU.</p>
          <p>• Passe SDG de ${C.PASS_TIERS} paliers : tenues, emotes, pioches, planeurs, sacs à dos, traînées et revêtements.</p>
          <p>• Modes Solo, Duo, Section, Équipe contre équipe, Terrain de jeu… et le nouveau MODE CLASSÉ (Bronze → Irréel) !</p>
          <p>• AUGMENTATIONS : choisissez des bonus pendant la partie (touche U) — 12 augmentations comme Siphon, Mains agiles, Aérien ou Radar à coffres.</p>
          <p>• NAINS DE JARDIN : 12 nains cachés sur l'île à chaque partie — écoutez-les ricaner !</p>
          <p>• REQUINS et RAPTORS : des requins patrouillent en mer, des meutes de raptors rôdent dans les coins sauvages de l'île.</p>
          <p>• POINTS CHAUDS : 2 lieux par partie, tous les coffres présents et des DRONES DE BUTIN à abattre.</p>
          <p>• CABINES DE DÉGUISEMENT : changez de tenue en pleine partie dans les cabines téléphoniques rouges.</p>
          <p>• LE CUBE : un cube violet géant roule à travers l'île, laisse des runes… et rend le Lac Trésor REBONDISSANT.</p>
          <p>• TORNADES : pendant certains orages, une tornade traverse l'île, aspire les joueurs et les propulse dans le ciel.</p>
          <p>• MÉDAILLONS : chaque boss vaincu lâche son médaillon (bouclier qui se régénère, mais porteur révélé sur la carte).</p>
          <p>• 4 BOSS : le Roi (Château Royal), Oméga, le Colosse d'acier (Usine Rouillée), le Général Tonnerre (Base Militaire) et la Reine des Glaces (Chalet du Pic), avec leurs armes MYTHIQUES.</p>
          <p>• 10 PERSONNAGES : boutiques, quêtes et gardes du corps contre des LINGOTS D'OR. Contrats de chasse et cartes au trésor !</p>
          <p>• Nouvelles armes : arc, arc explosif, sabre lumineux, pistolet à silex. Véhicules : VOITURES et cabriolets de sport, MOTONEIGES, karts (avec radio), bateaux, avions, HÉLICOPTÈRES et MÉCHAS DE COMBAT !</p>
          <p>• Événements en direct : météorite et OVNI. Couronnes de la victoire, ballons, tourelles, barils explosifs, mode ZÉRO CONSTRUCTION, caméra libre (P).</p>
          <p>• Établis, tyroliennes, cachettes, pêche, glissade, escalade, boutique quotidienne, météo dynamique.</p></div>
        <div id="lb-tags"></div>
        <div class="player-tag"><input id="name-input" maxlength="16" spellcheck="false"><div class="ps" id="lobby-skin-name"></div></div>
        <div class="lb-bottom"><button class="btn" id="lb-emote">😃 EMOTES <small>[B]</small></button><button class="btn" id="lb-friends">👥 AMIS</button><button class="btn" id="lb-news">📰 NOUVEAUTÉS</button></div>
        <div id="lb-wheel" class="hidden"></div>
        <div class="play-wrap">
          <div class="mode-card">
            <div class="mc-k">MODE DE JEU</div>
            <div class="mt fn" id="mode-title">SOLO · BATTLE ROYALE</div>
            <div class="ms" id="mode-sub"></div>
            <button class="btn mc-change" id="mc-change">CHANGER DE MODE ▾</button>
            <div class="mc-opts hidden" id="mc-opts">
            <div class="opt-row"><span class="lbl">Mode</span><span class="chip" data-mode="solo">Solo</span><span class="chip" data-mode="duo">Duo</span><span class="chip" data-mode="trio">Trio</span><span class="chip" data-mode="squad">Escouade</span><span class="chip" data-mode="rumble">Équipe contre équipe</span><span class="chip" data-mode="duel">⚔ Duel 1v1</span><span class="chip" data-mode="playground">Terrain de jeu</span><span class="chip" data-mode="creative">🎨 Créatif</span></div>
            <div class="opt-row"><span class="lbl">Construction</span><span class="chip" data-zb="0">Avec construction</span><span class="chip" data-zb="1">Zéro construction</span></div>
            <div class="opt-row" id="rk-row"><span class="lbl">Partie</span><span class="chip" data-rk="0">Normale</span><span class="chip" data-rk="1">Classée</span><span id="rk-mini"></span></div>
            <div class="opt-row"><span class="lbl">Difficulté</span><span class="chip" data-d="0">Facile</span><span class="chip" data-d="1">Normal</span><span class="chip" data-d="2">Difficile</span><span class="chip" data-d="3">Pro</span></div>
            <div class="opt-row"><span class="lbl">Joueurs</span><span class="chip" data-b="29">30</span><span class="chip" data-b="49">50</span><span class="chip" data-b="74">75</span><span class="chip" data-b="99">100</span></div>
            </div>
          </div>
          <button id="btn-play">JOUER</button>
        </div>
      </div>
      <div id="m-shop" class="menu-screen hidden"><div class="panel" id="shop-panel"></div></div>
      <div id="m-pass" class="menu-screen hidden"><div class="panel" id="pass-panel"></div></div>
      <div id="m-defis" class="menu-screen hidden"><div class="panel" id="defis-panel"></div></div>
      <div id="m-casier" class="menu-screen hidden"><div id="m-locker"><div class="lk-slots" id="lk-slots"></div><div class="panel" id="lk-panel"></div></div></div>
      <div id="m-carriere" class="menu-screen hidden"><div class="panel" id="car-panel"></div></div>
      <div id="m-match" class="menu-screen hidden"><div class="mm-box"><div class="mm-head"><span class="mm-dot"></span><span class="mm1 fn">MATCHMAKING</span><span class="mm-time" id="mm-time">0:00</span></div><div class="mm2" id="mm-txt"></div><div class="mm-bar"><i id="mm-bar"></i></div><div class="mm-count" id="mm-count"></div><button class="btn red" id="mm-cancel">ANNULER</button><div class="mm-tip" id="mm-tip"></div></div></div>
      <div id="m-cover" class="hidden"><div class="cv-img" id="cv-img"></div><div class="cv-shade"></div><div class="cv-bottom"><img class="cv-logo" src="img/logo.png" alt=""><div class="cv-t"><div class="cv-mode fn" id="cv-mode">BATTLE ROYALE</div><div class="cv-tip" id="cv-tip"></div><div class="cv-bar"><i id="cv-bar"></i></div></div></div></div>
      <div id="m-results" class="menu-screen hidden"></div>`;
    document.body.appendChild(root);
    MN.root = root;
    const $ = (id) => document.getElementById(id);
    $('m-title').addEventListener('click', () => { G.Audio.resume(); G.Audio.play('ui_play'); MN.showLobby(); });
    root.querySelectorAll('.tab').forEach((t) => {
      t.addEventListener('click', () => { G.Audio.play('ui_click'); MN.showTab(t.dataset.tab); });
      t.addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
    });
    $('btn-play').addEventListener('click', () => MN.startMatchmaking());
    $('mc-change').addEventListener('click', () => { G.Audio.play('ui_click'); $('mc-opts').classList.toggle('hidden'); $('mc-change').textContent = $('mc-opts').classList.contains('hidden') ? 'CHANGER DE MODE ▾' : 'FERMER ▴'; });
    $('lb-news').addEventListener('click', () => { G.Audio.play('ui_click'); $('lobby-news').classList.toggle('hidden'); });
    $('news-close').addEventListener('click', () => { G.Audio.play('ui_back'); $('lobby-news').classList.add('hidden'); });
    $('lb-friends').addEventListener('click', () => { G.Audio.play('ui_click'); MN.showTab('amis'); });
    $('lb-emote').addEventListener('click', () => MN.toggleLobbyWheel());
    document.addEventListener('keydown', (e) => {
      if (MN.screen !== 'salon' || G.Game.state !== 'menu' || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
      if (G.Input.codeIs ? G.Input.codeIs('emote', e.code) : e.code === 'KeyB') MN.toggleLobbyWheel();
      else if (e.code === 'Escape' && !$('lb-wheel').classList.contains('hidden')) MN.toggleLobbyWheel(false);
    });
    $('btn-play').addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
    if ($('btn-launcher')) $('btn-launcher').addEventListener('click', () => { G.Store.save(); location.href = '../index.html'; });
    $('btn-settings').addEventListener('click', () => { G.Audio.play('ui_click'); MN.openSettings(false); });
    root.querySelectorAll('[data-zb]').forEach((c) => c.addEventListener('click', () => { G.Store.data.settings.zeroBuild = c.dataset.zb === '1'; G.Store.save(); MN.refreshLobby(); G.Audio.play('ui_click'); }));
    root.querySelectorAll('[data-rk]').forEach((c) => c.addEventListener('click', () => { G.Store.data.settings.ranked = c.dataset.rk === '1'; G.Store.save(); MN.refreshLobby(); G.Audio.play('ui_click'); }));
    root.querySelectorAll('[data-d]').forEach((c) => c.addEventListener('click', () => { G.Store.data.settings.difficulty = +c.dataset.d; G.Store.save(); MN.refreshLobby(); G.Audio.play('ui_click'); }));
    root.querySelectorAll('[data-mode]').forEach((c) => c.addEventListener('click', () => { if (!MN.modeAllowed(c.dataset.mode)) { G.Audio.play('ui_back'); return; } G.Store.data.settings.mode = c.dataset.mode; G.Store.save(); MN.refreshLobby(); G.Audio.play('ui_click'); }));
    root.querySelectorAll('[data-b]').forEach((c) => c.addEventListener('click', () => { G.Store.data.settings.bots = +c.dataset.b; G.Store.save(); MN.refreshLobby(); G.Audio.play('ui_click'); }));
    const ni = $('name-input');
    ni.addEventListener('change', () => { G.Store.data.name = ni.value.trim().slice(0, 16) || 'Joueur'; G.Store.save(); if (G.player) G.player.name = G.Store.data.name; });
    ni.addEventListener('keydown', (e) => e.stopPropagation());
    // rotation du personnage à la souris
    const cv = document.getElementById('game-canvas');
    let lastX = 0;
    window.addEventListener('mousedown', (e) => { if (G.Game.state === 'menu' && e.target === cv) { MN.dragging = true; lastX = e.clientX; } });
    window.addEventListener('mouseup', () => { MN.dragging = false; });
    window.addEventListener('mousemove', (e) => { if (MN.dragging) { const dx = e.clientX - lastX; lastX = e.clientX; MN.rotY += dx * 0.01; MN.rotV = dx * 0.3; } });
    document.addEventListener('keydown', (e) => { if (MN.screen === 'title' && G.Game.state === 'menu') { G.Audio.resume(); MN.showLobby(); } });
  };

  MN.hideAll = function () {
    if (MN.lobbyMates && MN.lobbyMates.length) { const t = MN.tab; MN.tab = null; MN.refreshLobbyMates(); MN.tab = t; }
    MN.root.querySelectorAll('.menu-screen').forEach((e) => e.classList.add('hidden'));
    document.getElementById('m-top').classList.add('hidden');
    MN.screen = null;
    MN.clearConfetti();
  };
  MN.showTitle = function () {
    if (!MN.lobbyScene) MN.init();
    MN.hideAll();
    MN.screen = 'title';
    document.getElementById('m-title').classList.remove('hidden');
    MN.previewSkin = null; MN.previewMode = null; MN.camX = 0; MN.previewX = 0;
    MN.setPreview();
    G.Game.state = 'menu';
    G.Sky.time = 11.2; G.Sky.speed = 0.01;
    if (G.Weather) { G.Weather.rain = 0; G.Weather.target = 0; G.Weather.events = []; }
  };
  MN.showLobby = function () {
    if (!MN.lobbyScene) MN.init();
    MN.root.style.pointerEvents = '';
    G.Game.state = 'menu';
    G.Input.exitLock();
    MN.hideAll();
    if (G.Bus.model && !G.Bus.active) G.Bus.model.visible = false;
    const got = C.syncUnlocks();
    G.Match.ensureChallenges();
    document.getElementById('m-top').classList.remove('hidden');
    MN.showTab('salon');
    MN.menuMusic();
    G.Audio.stopAllLoops();
    clearTimeout(MN.dailyT); MN.dailyT = setTimeout(MN.dailyReward, 600);
  };

  // ------------------------------------------------------------
  //  RÉCOMPENSE QUOTIDIENNE SDG (cycle de 7 jours)
  // ------------------------------------------------------------
  const DAILY = [100, 150, 200, 250, 300, 400, 750];
  MN.dailyReward = function () {
    const d = G.Store.data;
    const day = (t) => { const x = new Date(t); return x.getFullYear() * 10000 + (x.getMonth() + 1) * 100 + x.getDate(); };
    const today = day(Date.now()), yest = day(Date.now() - 86400000);
    const dl = d.daily || (d.daily = { last: 0, streak: 0 });
    if (dl.last === today || G.Game.state !== 'menu' || document.getElementById('daily-pop')) return;
    dl.streak = dl.last === yest ? (dl.streak % 7) + 1 : 1;
    dl.last = today;
    const gain = DAILY[dl.streak - 1];
    d.vbucks = (d.vbucks || 0) + gain;
    G.Store.save();
    const pop = document.createElement('div');
    pop.id = 'daily-pop';
    pop.innerHTML = `<div class="dp-box"><div class="dp-t fn">RÉCOMPENSE DU JOUR</div><div class="dp-s">Connecte-toi chaque jour pour gagner plus !</div><div class="dp-days">` +
      DAILY.map((v, i) => `<div class="dp-day ${i + 1 < dl.streak ? 'got' : ''} ${i + 1 === dl.streak ? 'now' : ''}"><div class="dn">JOUR ${i + 1}</div><div class="dv"><span class="vb">S</span>${v}</div></div>`).join('') +
      `</div><div class="dp-gain fn">+${gain} SDG-COINS</div><button class="btn big" id="dp-ok">RÉCUPÉRER</button></div>`;
    MN.root.appendChild(pop);
    G.Audio.play('levelup');
    document.getElementById('dp-ok').onclick = () => { G.Audio.play('ui_click'); pop.remove(); MN.refreshTop(); };
  };

  MN.showTab = function (tab) {
    MN.tab = tab;
    MN.root.querySelectorAll('.menu-screen').forEach((e) => e.classList.add('hidden'));
    MN.root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('sel', t.dataset.tab === tab));
    MN.screen = tab;
    MN.previewSkin = null; MN.previewBack = null; MN.previewMode = null; MN.previewPick = null; MN.previewWrap = null; MN.previewGlider2 = null;
    MN.camX = 0; MN.previewX = 0;
    if (tab === 'salon') { document.getElementById('m-lobby').classList.remove('hidden'); MN.refreshLobby(); }
    else if (tab === 'boutique') { document.getElementById('m-shop').classList.remove('hidden'); MN.previewX = -3.1; MN.camX = -1.5; MN.renderShop(); }
    else if (tab === 'pass') { document.getElementById('m-pass').classList.remove('hidden'); MN.previewX = -2.1; MN.camX = -0.8; MN.renderPass(); }
    else if (tab === 'defis') { document.getElementById('m-defis').classList.remove('hidden'); MN.previewX = -2.1; MN.camX = -0.8; MN.renderChallenges(); }
    else if (tab === 'casier') { document.getElementById('m-casier').classList.remove('hidden'); MN.previewX = 2.0; MN.camX = 0.8; MN.lockerOpen = null; MN.renderLocker(); }
    else if (tab === 'carriere') { document.getElementById('m-carriere').classList.remove('hidden'); MN.previewX = -2.1; MN.camX = -0.8; MN.renderCareer(); }
    MN.setPreview();
    MN.refreshTop();
    MN.refreshLobbyMates();
  };
  // roue des emotes du salon (les amis du groupe voient la danse)
  MN.toggleLobbyWheel = function (force) {
    const w = document.getElementById('lb-wheel'); if (!w) return;
    const open = force === undefined ? w.classList.contains('hidden') : force;
    if (!open) { w.classList.add('hidden'); return; }
    const em = (G.Store.data.equipped.emotes || []).filter((id) => id && C.items[id]);
    w.innerHTML = '<div class="lw-c fn">EMOTES</div>' + em.map((id, i) => {
      const a = (i / Math.max(em.length, 1)) * Math.PI * 2 - Math.PI / 2;
      return `<button class="lw-i" data-em="${id}" style="left:${50 + Math.cos(a) * 36}%;top:${50 + Math.sin(a) * 36}%"><img src="${MN.iconFor(C.items[id])}"><span>${MN.esc(C.items[id].name)}</span></button>`;
    }).join('') + (em.length ? '' : '<div class="lw-empty">Équipe des emotes dans le Casier</div>');
    w.querySelectorAll('[data-em]').forEach((b) => b.onclick = () => { MN.lobbyEmote(b.dataset.em); w.classList.add('hidden'); });
    w.classList.remove('hidden');
    G.Audio.play('ui_click');
  };
  MN.lobbyEmote = function (id) {
    MN.previewEmote(id);
    if (G.Net && G.Net.lobbyEmote) G.Net.lobbyEmote(id);
  };
  // carte de gauche : saison, niveau, passe, défis
  MN.renderLobbyCard = function () {
    const el = document.getElementById('lb-card'); if (!el) return;
    const d = G.Store.data, X = G.Store.XP_PER_LEVEL;
    const ch = G.Match.ensureChallenges();
    const list = ch.list.filter((c) => !c.done).slice(0, 3);
    el.innerHTML = `<div class="lc-season fn">SAISON 1</div>
      <div class="lc-lvl"><div class="lc-badge fn">${d.level}</div><div class="lc-l"><div class="lc-t fn">NIVEAU ${d.level}</div><div class="lc-bar"><i style="width:${d.xp / X * 100}%"></i></div><div class="lc-x">${d.xp} / ${X} XP</div></div></div>
      <button class="lc-pass" id="lc-pass"><span class="fn">PASSE SDG</span><small>Palier ${Math.min(d.level, C.PASS_TIERS)} / ${C.PASS_TIERS} ▸</small></button>
      <div class="lc-h fn">DÉFIS DE LA SEMAINE ${ch.week}</div>` +
      (list.length ? list.map((c) => { const def = G.Match.challengeDef(c.id); return def ? `<div class="lc-ch"><div>${MN.esc(def.name)}</div><div class="lc-cb"><div class="lc-bar"><i style="width:${c.progress / def.goal * 100}%"></i></div><b>${c.progress} / ${def.goal}</b></div></div>` : ''; }).join('') : '<div class="lc-ch">Tous les défis sont terminés !</div>');
    document.getElementById('lc-pass').onclick = () => { G.Audio.play('ui_click'); MN.showTab('pass'); };
  };
  MN.refreshTop = function () {
    const d = G.Store.data;
    document.getElementById('top-lvl').textContent = d.level;
    document.getElementById('top-lvl2').textContent = d.level;
    document.getElementById('top-xp').style.width = (d.xp / G.Store.XP_PER_LEVEL * 100) + '%';
    document.getElementById('top-xpt').textContent = d.xp + ' / ' + G.Store.XP_PER_LEVEL + ' XP';
    document.getElementById('top-vb').textContent = fmtVb(d.vbucks || 0);
    const ch = G.Match.ensureChallenges();
    const left = ch.list.filter((c) => !c.done).length;
    const b = document.getElementById('chal-badge'); b.textContent = left; b.style.display = left ? 'inline-block' : 'none';
  };
  MN.refreshLobby = function () {
    MN.enforcePartyMode();
    const s = G.Store.data.settings;
    MN.root.querySelectorAll('[data-d]').forEach((c) => c.classList.toggle('sel', +c.dataset.d === s.difficulty));
    MN.root.querySelectorAll('[data-b]').forEach((c) => c.classList.toggle('sel', +c.dataset.b === s.bots));
    const duo = s.mode === 'duo', trio = s.mode === 'trio', sq = s.mode === 'squad', pg = s.mode === 'playground', rb = s.mode === 'rumble';
    const mode = s.mode === 'duel' ? 'duel' : s.mode === 'creative' ? 'creative' : duo ? 'duo' : trio ? 'trio' : sq ? 'squad' : pg ? 'playground' : rb ? 'rumble' : 'solo';
    const tsize = sq ? 4 : trio ? 3 : duo ? 2 : 1;
    MN.root.querySelectorAll('[data-mode]').forEach((c) => {
      c.classList.toggle('sel', c.dataset.mode === mode);
      const ok = MN.modeAllowed(c.dataset.mode);
      c.classList.toggle('locked', !ok);
      c.title = ok ? '' : 'Ton groupe est trop grand pour ce mode';
    });
    const rk = !!s.ranked && !pg && !rb;
    MN.root.querySelectorAll('[data-zb]').forEach((c) => { c.classList.toggle('sel', (c.dataset.zb === '1') === !!s.zeroBuild); c.style.opacity = pg ? 0.35 : ''; c.style.pointerEvents = pg ? 'none' : ''; });
    document.getElementById('mode-title').textContent = s.mode === 'duel' ? 'DUEL 1V1 · PREMIER À 5' : s.mode === 'creative' ? 'MODE CRÉATIF · TON ÎLE' : pg ? 'TERRAIN DE JEU' : rb ? 'ÉQUIPE CONTRE ÉQUIPE' : (duo ? 'DUO' : trio ? 'TRIO' : sq ? 'ESCOUADE' : 'SOLO') + (rk ? ' · CLASSÉ' : ' · BATTLE ROYALE') + (s.zeroBuild && !pg ? ' · ZÉRO CONSTRUCTION' : '');
    MN.root.querySelectorAll('[data-rk]').forEach((c) => { c.classList.toggle('sel', (c.dataset.rk === '1') === !!s.ranked); c.style.opacity = pg || rb ? 0.35 : ''; c.style.pointerEvents = pg || rb ? 'none' : ''; });
    const ri = G.Ranked.info(G.Ranked.data().pts);
    document.getElementById('rk-mini').innerHTML = pg || rb ? '' : `${G.Ranked.badge(ri, 22)}<span class="rk-mini-t" style="color:${ri.color}">${ri.name}</span>`;
    MN.root.querySelectorAll('[data-d]').forEach((c) => { c.style.opacity = pg || rk ? 0.35 : ''; c.style.pointerEvents = pg || rk ? 'none' : ''; });
    MN.root.querySelectorAll('[data-b]').forEach((c) => { c.style.opacity = pg || rb ? 0.35 : ''; c.style.pointerEvents = pg || rb ? 'none' : ''; });
    if (s.mode === 'duel') document.getElementById('mode-sub').textContent = 'Arène 1 contre 1 · armes et matériaux à fond · manches rapides · premier à 5 (en groupe : contre ton ami)';
    else if (rb) document.getElementById('mode-sub').textContent = '2 équipes de 16 · réapparition · siphon (+50 par élimination) · première équipe à 40 éliminations';
    else if (pg) document.getElementById('mode-sub').textContent = 'Seul sur l\'île · pas de tempête · ressources infinies · touche O : véhicules, objets, événements';
    else if (rk) document.getElementById('mode-sub').textContent = (s.bots + 1) + ' joueurs · Rang ' + ri.name + ' (' + G.Ranked.data().pts + ' pts) · bots adaptés à votre rang';
    else if (MN.partyCount() > 1 && tsize > MN.partyCount()) document.getElementById('mode-sub').textContent = 'Groupe de ' + MN.partyCount() + ' · ' + (tsize - MN.partyCount()) + ' bot' + (tsize - MN.partyCount() > 1 ? 's' : '') + ' coéquipier' + (tsize - MN.partyCount() > 1 ? 's' : '') + ' complète' + (tsize - MN.partyCount() > 1 ? 'nt' : '') + ' ton équipe · ' + (s.bots + 1) + ' joueurs';
    else document.getElementById('mode-sub').textContent = (s.bots + 1) + ' joueurs' + (tsize > 1 ? ' · ' + Math.ceil((s.bots + 1) / tsize) + ' équipes de ' + tsize : '') + ' · Bots ' + ['faciles', 'normaux', 'difficiles', 'pros'][s.difficulty] + ' · Île de 1,6 km';
    document.getElementById('name-input').value = G.Store.data.name;
    MN.refreshLobbyMates();
    MN.renderLobbyCard();
    const sk = C.items[G.Store.data.equipped.skin];
    document.getElementById('lobby-skin-name').textContent = sk ? sk.name + ' · Niveau ' + G.Store.data.level : '';
  };

  // ------------------------------------------------------------
  //  Icônes des cosmétiques
  // ------------------------------------------------------------
  MN.icons = {};
  MN.iconFor = function (it) {
    if (MN.icons[it.id]) return MN.icons[it.id];
    const WM = G.WModels;
    let url;
    if (it.cat === 'skin' && it.custom && G.CustomSkins) {
      // skin 3D : on dessine son vrai modèle dès qu'il est chargé
      G.CustomSkins.icon(it, (u) => { MN.icons[it.id] = u; if (MN.screen === 'casier') MN.renderLocker(); else if (MN.screen === 'boutique') MN.renderShop(); });
      return emptyIcon('…');
    }
    if (it.cat === 'skin' || it.cat === 'emote') {
      const c = CH.build(it.cat === 'skin' ? it.id : G.Store.data.equipped.skin, {});
      if (it.cat === 'emote') { c.anim.emote = it.id; c.anim.emoteT = 0.45; }
      CH.animate(c, 0.016);
      c.root.updateMatrixWorld(true);
      const box = it.cat === 'skin' ? new THREE.Box3(new THREE.Vector3(-0.45, 0.75, -0.3), new THREE.Vector3(0.45, 2.15, 0.3)) : null;
      url = WM.renderIcon(c.root, null, { ry: 0.35, rx: 0.05, zoom: it.cat === 'skin' ? 0.9 : 0.8, box });
    } else if (it.cat === 'back') {
      const m = CH.backModel(it.id);
      url = m ? WM.renderIcon(m, null, { ry: Math.PI + 0.5, rx: 0.2 }) : emptyIcon('∅');
    } else if (it.cat === 'pickaxe') {
      const m = CH.pickaxeModel(it.id); m.rotation.set(-1.2, 0.4, 0.4);
      url = WM.renderIcon(m, null, { ry: 0.8, rx: 0.3 });
    } else if (it.cat === 'glider') {
      const m = CH.gliderModel(it.id);
      url = WM.renderIcon(m, null, { ry: 0.5, rx: 0.5 });
    } else if (it.cat === 'wrap') {
      if (!it.style) url = emptyIcon('∅');
      else { const m = WM.weapon('ar', 4, it.id); url = WM.renderIcon(m, null, { ry: Math.PI / 2, rx: 0.15 }); }
    } else if (it.cat === 'spray') {
      url = G.Sprays.canvas(it.id).toDataURL();
    } else if (it.cat === 'trail') {
      const c = G.Tex.canvas(128, 128), x = c.getContext('2d');
      if (!it.colors) { MN.icons[it.id] = emptyIcon('∅'); return MN.icons[it.id]; }
      for (let i = 0; i < 70; i++) {
        const col = it.colors[i % it.colors.length];
        const t = i / 70;
        x.fillStyle = `rgba(${col[0] * 255 | 0},${col[1] * 255 | 0},${col[2] * 255 | 0},${1 - t * 0.8})`;
        x.beginPath(); x.arc(20 + t * 90 + Math.sin(i) * 6, 108 - t * 90 + Math.cos(i * 1.3) * 6, 6 * (1 - t) + 2, 0, 7); x.fill();
      }
      url = c.toDataURL();
    }
    MN.icons[it.id] = url;
    return url;
  };
  function emptyIcon(ch) {
    const c = G.Tex.canvas(128, 128), x = c.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,0.6)'; x.font = '60px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 64, 64);
    return c.toDataURL();
  }
  function cardHTML(it, o) {
    o = o || {};
    const r = C.RARITY[it.rarity] || C.RARITY.commun;
    const owned = G.Store.isUnlocked(it.id);
    const cls = ['card'];
    if (!owned && !o.noLock) cls.push('locked');
    if (owned) cls.push('owned');
    if (o.equipped) cls.push('equipped');
    if (o.sel) cls.push('sel');
    return `<div class="${cls.join(' ')}" data-id="${it.id}" style="background:${r.bg}">
      ${o.tier ? `<div class="ctier">${o.tier}</div>` : ''}<div class="ccat">${C.CATS[it.cat]}</div>
      <img src="${MN.iconFor(it)}"><div class="cname">${esc(it.name)}</div>${owned && o.check ? '<div class="check">✔</div>' : ''}</div>`;
  }

  // ------------------------------------------------------------
  //  Passe SDG
  // ------------------------------------------------------------
  MN.renderPass = function () {
    const d = G.Store.data;
    const per = 10, pages = Math.ceil(C.PASS_TIERS / per);
    if (MN.passPage == null) MN.passPage = 0;
    const p = document.getElementById('pass-panel');
    let h = `<h2 class="fn">PASSE SDG — SAISON 1</h2>
      <div class="pass-head"><div class="big-lvl fn">${d.level}</div><div class="xpwrap"><div class="fn">NIVEAU ${d.level} — PALIER ${Math.min(d.level, C.PASS_TIERS)} / ${C.PASS_TIERS}</div><div class="xpbar"><div style="width:${d.xp / G.Store.XP_PER_LEVEL * 100}%"></div></div><div class="sub">${d.xp} / ${G.Store.XP_PER_LEVEL} XP avant le prochain niveau · XP total : ${d.totalXp}</div></div></div>
      <div class="pass-grid">`;
    for (let t = MN.passPage * per + 1; t <= Math.min(C.PASS_TIERS, (MN.passPage + 1) * per); t++) {
      const it = C.items[C.PASS[t]];
      if (!it) continue;
      h += cardHTML(it, { tier: t, check: true, sel: MN.passSel === it.id });
    }
    h += `</div><div class="pager"><button class="btn" id="pg-prev">◀</button><span class="pg fn">PAGE ${MN.passPage + 1} / ${pages}</span><button class="btn" id="pg-next">▶</button></div>
      <div class="sub" id="pass-info" style="margin-top:10px"></div>`;
    p.innerHTML = h;
    document.getElementById('pg-prev').onclick = () => { MN.passPage = (MN.passPage + pages - 1) % pages; G.Audio.play('ui_click'); MN.renderPass(); };
    document.getElementById('pg-next').onclick = () => { MN.passPage = (MN.passPage + 1) % pages; G.Audio.play('ui_click'); MN.renderPass(); };
    p.querySelectorAll('.card').forEach((c) => {
      c.addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
      c.addEventListener('click', () => { MN.passSel = c.dataset.id; G.Audio.play('ui_click'); MN.previewItem(C.items[c.dataset.id]); MN.renderPass(); });
    });
    if (MN.passSel) {
      const it = C.items[MN.passSel], t = C.tierOf(MN.passSel);
      document.getElementById('pass-info').innerHTML = `<b style="font-size:18px">${esc(it.name)}</b> — ${C.CATS[it.cat]} ${C.RARITY[it.rarity].name.toLowerCase()} · Palier ${t} ${G.Store.isUnlocked(it.id) ? '· <span style="color:#7dff6a">Débloqué</span>' : '· <span style="color:#ffd83a">Atteignez le niveau ' + t + '</span>'}<br>${esc(it.desc || '')}`;
    }
  };
  // ------------------------------------------------------------
  //  Boutique d'objets (rotation quotidienne, SDG-Coins)
  // ------------------------------------------------------------
  function fmtVb(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  MN.shopItems = function () {
    const day = Math.floor(Date.now() / 86400000);
    const rng = U.RNG(day * 7919 + 17);
    const pool = C.shopPool().slice();
    const shuf = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const big = shuf(pool.filter((i) => i.cat === 'skin' && (i.rarity === 'légendaire' || i.rarity === 'épique')));
    const featured = big.slice(0, 2);
    const rest = shuf(pool.filter((i) => featured.indexOf(i) < 0));
    // variété : au plus 2 objets de la même catégorie dans les objets du jour
    const daily = [], per = {};
    for (const it of rest) { if (daily.length >= 6) break; per[it.cat] = (per[it.cat] || 0) + 1; if (per[it.cat] <= 2) daily.push(it); }
    return { featured, daily };
  };
  function shopCard(it, big) {
    const r = C.RARITY[it.rarity] || C.RARITY.commun;
    const owned = G.Store.isUnlocked(it.id);
    return `<div class="card shop-card ${big ? 'big' : ''} ${owned ? 'owned' : ''} ${MN.shopSel === it.id ? 'sel' : ''}" data-id="${it.id}" style="background:${r.bg}">
      <div class="ccat">${C.CATS[it.cat]}</div><img src="${MN.iconFor(it)}">
      <div class="cname">${esc(it.name)}</div>
      <div class="price">${owned ? '<span class="own">POSSÉDÉ</span>' : `<span class="vb">S</span>${fmtVb(C.price(it))}`}</div></div>`;
  }
  MN.renderShop = function () {
    const d = G.Store.data;
    const { featured, daily } = MN.shopItems();
    const p = document.getElementById('shop-panel');
    const left = 86400000 - (Date.now() % 86400000);
    const hh = Math.floor(left / 3600000), mm = Math.floor(left / 60000) % 60, ss = Math.floor(left / 1000) % 60;
    let h = `<h2 class="fn">BOUTIQUE D'OBJETS</h2><div class="shop-timer sub">Nouveaux objets dans <b id="shop-timer">${hh}:${U.fmt2(mm)}:${U.fmt2(ss)}</b> · Vous avez <span class="vb">S</span><b>${fmtVb(d.vbucks || 0)}</b> SDG-Coins (+100 par niveau, +300 par Victoire SDG)</div>
      <div class="shop-cols"><div class="shop-col1"><div class="shop-sec fn">À LA UNE</div><div class="shop-feat">${featured.map((it) => shopCard(it, true)).join('')}</div></div>
      <div class="shop-col2"><div class="shop-sec fn">OBJETS DU JOUR</div><div class="shop-daily">${daily.map((it) => shopCard(it, false)).join('')}</div></div></div>
      ${(() => { const x = (G.CustomSkins ? G.CustomSkins.list : []).filter((it) => it.shop); return x.length ? `<div class="shop-sec fn">SKINS 3D</div><div class="shop-daily">${x.map((it) => shopCard(it, false)).join('')}</div>` : ''; })()}
      <div class="shop-info" id="shop-info"></div>`;
    p.innerHTML = h;
    p.querySelectorAll('.card').forEach((c) => {
      c.addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
      c.addEventListener('click', () => { MN.shopSel = c.dataset.id; G.Audio.play('ui_click'); MN.previewItem(C.items[c.dataset.id]); MN.renderShop(); });
    });
    if (MN.shopSel && C.items[MN.shopSel]) {
      const it = C.items[MN.shopSel], owned = G.Store.isUnlocked(it.id), price = C.price(it), rich = (d.vbucks || 0) >= price;
      const info = document.getElementById('shop-info');
      info.innerHTML = `<div><b style="font-size:18px">${esc(it.name)}</b> — ${C.CATS[it.cat]} ${C.RARITY[it.rarity].name.toLowerCase()}<br><span class="sub">${esc(it.desc || 'Objet exclusif de la boutique.')}</span></div>
        <button class="btn big ${owned || !rich ? 'dis' : ''}" id="shop-buy">${owned ? 'DÉJÀ POSSÉDÉ' : rich ? 'ACHETER — <span class="vb">S</span>' + fmtVb(price) : 'SDG-COINS INSUFFISANTS'}</button>`;
      document.getElementById('shop-buy').onclick = () => {
        if (owned) return;
        if (!rich) { G.Audio.play('build_fail'); return; }
        d.vbucks -= price; G.Store.unlock(it.id); G.Store.save();
        G.Audio.play('unlock'); G.Audio.play('levelup');
        MN.confetti && MN.confetti(60);
        MN.refreshTop(); MN.renderShop();
      };
    }
    clearInterval(MN.shopTimer);
    MN.shopTimer = setInterval(() => {
      const el = document.getElementById('shop-timer');
      if (!el || MN.tab !== 'boutique') { clearInterval(MN.shopTimer); return; }
      const l = 86400000 - (Date.now() % 86400000);
      el.textContent = Math.floor(l / 3600000) + ':' + U.fmt2(Math.floor(l / 60000) % 60) + ':' + U.fmt2(Math.floor(l / 1000) % 60);
    }, 1000);
  };
  MN.previewItem = function (it) {
    if (!it) return;
    MN.previewMode = null;
    if (it.cat === 'skin') { MN.previewSkin = it.id; MN.setPreview(); }
    else if (it.cat === 'back') { MN.previewBack = it.id; MN.setPreview(); MN.rotY = Math.PI; }
    else if (it.cat === 'pickaxe') { MN.previewMode = 'pickaxe'; MN.previewPick = it.id; MN.setPreview(); }
    else if (it.cat === 'glider') { MN.previewMode = 'glider'; MN.previewGlider2 = it.id; MN.setPreview(); }
    else if (it.cat === 'wrap') { MN.previewMode = 'wrap'; MN.previewWrap = it.id; MN.setPreview(); }
    else if (it.cat === 'emote') { MN.setPreview(); MN.previewEmote(it.id); }
    else if (it.cat === 'trail') { MN.setPreview(); MN.trailPreview = it; }
  };

  // ------------------------------------------------------------
  //  Défis
  // ------------------------------------------------------------
  MN.renderChallenges = function () {
    const ch = G.Match.ensureChallenges();
    let h = `<h2 class="fn">DÉFIS DE LA SEMAINE ${ch.week}</h2><div class="sub">Terminez les défis en partie pour gagner beaucoup d'XP et monter dans le passe SDG.</div>`;
    for (const c of ch.list) {
      const def = G.Match.challengeDef(c.id);
      if (!def) continue;
      h += `<div class="chal ${c.done ? 'done' : ''}"><div class="cname fn">${c.done ? '✔ ' : ''}${esc(def.name)}</div><div class="cprog"><div class="xpbar"><div style="width:${c.progress / def.goal * 100}%"></div></div><div class="pt">${c.progress} / ${def.goal}</div></div><div class="cxp fn">+${def.xp} XP</div></div>`;
    }
    h += '<div class="sub" style="margin-top:14px">Quand tous les défis sont terminés, une nouvelle semaine de défis se débloque.</div>';
    document.getElementById('defis-panel').innerHTML = h;
  };

  // ------------------------------------------------------------
  //  Casier
  // ------------------------------------------------------------
  const LOCKER_SLOTS = [['skin', 'Tenue'], ['back', 'Sac à dos'], ['pickaxe', 'Pioche'], ['glider', 'Planeur'], ['trail', 'Traînée'], ['wrap', 'Revêtement'], ['spray', 'Tag'], ['emote0', 'Emote 1'], ['emote1', 'Emote 2'], ['emote2', 'Emote 3'], ['emote3', 'Emote 4'], ['emote4', 'Emote 5'], ['emote5', 'Emote 6']];
  const LOCKER_GROUPS = [['TENUE', ['skin', 'back', 'pickaxe', 'glider']], ['EFFETS', ['trail', 'wrap', 'spray']], ['EMOTES', ['emote0', 'emote1', 'emote2', 'emote3', 'emote4', 'emote5']]];
  MN.renderLocker = function () {
    const eq = G.Store.data.equipped;
    const name = (k) => LOCKER_SLOTS.find((x) => x[0] === k)[1];
    const tile = (k, big) => {
      const id = k.startsWith('emote') ? eq.emotes[+k.slice(5)] : eq[k];
      const it = id ? C.items[id] : null, r = it ? C.RARITY[it.rarity] : null;
      return `<div class="lk-slot ${big ? 'big' : ''} ${MN.lockerOpen === k ? 'sel' : ''}" data-k="${k}" style="${r ? 'background:' + r.bg + ';--rc:' + r.color : ''}">${it ? `<img src="${MN.iconFor(it)}">` : '<div class="lk-empty">+</div>'}<div class="lt"><b class="fn">${name(k)}</b>${it ? '<span>' + esc(it.name) + '</span>' : '<span>Aucun</span>'}</div></div>`;
    };
    let s = '<div class="lk-title fn">CASIER</div>';
    for (const [g, ks] of LOCKER_GROUPS) s += `<div class="lk-group"><div class="lk-gh fn">${g}</div><div class="lk-row ${g === 'EMOTES' ? 'em' : ''}">${ks.map((k) => tile(k, g === 'TENUE')).join('')}</div></div>`;
    const slotsEl = document.getElementById('lk-slots');
    slotsEl.innerHTML = s;
    slotsEl.classList.toggle('hidden', !!MN.lockerOpen);
    document.getElementById('lk-panel').classList.toggle('hidden', !MN.lockerOpen);
    document.querySelectorAll('#lk-slots .lk-slot').forEach((e) => {
      e.addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
      e.addEventListener('click', () => { MN.lockerOpen = e.dataset.k; MN.lockerSlot = e.dataset.k; G.Audio.play('ui_click'); MN.renderLocker(); });
    });
    if (!MN.lockerOpen) { MN.refreshLobby(); return; }
    const k = MN.lockerSlot || 'skin';
    MN.lockerSlot = k;
    const cat = k.startsWith('emote') ? 'emote' : k;
    const items = C.byCat(cat);
    const curId = k.startsWith('emote') ? eq.emotes[+k.slice(5)] : eq[k];
    let h = `<button class="btn lk-back" id="lk-back">◂ RETOUR</button><h2 class="fn">${LOCKER_SLOTS.find((x) => x[0] === k)[1].toUpperCase()}</h2><div class="sub">${items.filter((i) => G.Store.isUnlocked(i.id)).length} / ${items.length} débloqués — cliquez pour équiper, les objets verrouillés se gagnent dans le passe SDG.</div><div class="lk-grid">`;
    if (cat === 'emote') h += `<div class="card owned" data-id="__none" style="background:linear-gradient(160deg,#555,#222)"><img src="${emptyIcon('∅')}"><div class="cname">Aucune</div></div>`;
    const curBase = C.baseOf(curId);
    for (const it of items) h += cardHTML(it, { equipped: it.id === curBase, check: false });
    h += '</div><div class="lk-styles" id="lk-styles"></div><div class="lk-info" id="lk-info"></div>';
    document.getElementById('lk-panel').innerHTML = h;
    document.getElementById('lk-back').onclick = () => { MN.lockerOpen = null; G.Audio.play('ui_back'); MN.renderLocker(); };
    document.querySelectorAll('#lk-panel .card').forEach((c) => {
      c.addEventListener('mouseenter', () => G.Audio.play('ui_hover'));
      c.addEventListener('click', () => {
        const id = c.dataset.id;
        if (id === '__none') { eq.emotes[+k.slice(5)] = null; G.Store.save(); MN.renderLocker(); return; }
        const it = C.items[id];
        MN.previewItem(it);
        if (!G.Store.isUnlocked(id)) { G.Audio.play('build_fail'); const tr = C.tierOf(id); document.getElementById('lk-info').innerHTML = `<b>${esc(it.name)}</b> — verrouillé · ${tr ? 'Palier ' + tr + ' du passe SDG' : esc(it.desc || 'Objet spécial')}`; return; }
        if (k.startsWith('emote')) eq.emotes[+k.slice(5)] = id; else eq[k] = id;
        G.Store.save();
        G.Audio.play('ui_click');
        MN.renderLocker();
        document.getElementById('lk-info').innerHTML = `<b>${esc(it.name)}</b> équipé(e) — ${C.RARITY[it.rarity].name}. ${esc(it.desc || '')}`;
        if (it.cat === 'emote') MN.previewEmote(it.id);
      });
    });
    // styles de la tenue équipée
    const base = C.items[curBase];
    if (cat === 'skin' && base && base.styles && G.Store.isUnlocked(base.id)) {
      const opts = [base.id].concat(base.styles);
      document.getElementById('lk-styles').innerHTML = '<span class="fn">STYLES :</span>' + opts.map((sid) => `<span class="chip ${sid === curId ? 'sel' : ''}" data-style="${sid}">${esc(C.items[sid].styleName || 'Original')}</span>`).join('');
      document.querySelectorAll('#lk-styles .chip').forEach((c) => c.addEventListener('click', () => {
        eq.skin = c.dataset.style; G.Store.save(); G.Audio.play('ui_click');
        MN.previewItem(C.items[eq.skin]); MN.renderLocker();
        document.getElementById('lk-info').innerHTML = `Style <b>${esc(C.items[eq.skin].styleName || 'Original')}</b> équipé.`;
      }));
    }
    MN.refreshLobby();
  };

  // ------------------------------------------------------------
  //  Carrière
  // ------------------------------------------------------------
  MN.renderCareer = function () {
    const s = G.Store.data.stats, d = G.Store.data;
    const kd = (s.kills / Math.max(1, s.deaths)).toFixed(2);
    const wr = s.matches ? Math.round(s.wins / s.matches * 100) : 0;
    const h = Math.floor(s.playTime / 3600), m = Math.floor(s.playTime % 3600 / 60);
    const box = (v, l) => `<div class="stat"><div class="sv fn">${v}</div><div class="sl">${l}</div></div>`;
    document.getElementById('car-panel').innerHTML = `<h2 class="fn">CARRIÈRE</h2><div class="sub">Statistiques de ${esc(d.name)} — niveau ${d.level}</div><div class="stats-grid">
      ${box(s.wins, 'Victoires SDG')}${box(s.matches, 'Parties jouées')}${box(wr + ' %', 'Taux de victoire')}
      ${box(s.kills, 'Éliminations')}${box(kd, 'Ratio élim./mort')}${box(s.bestKills, 'Record d\'éliminations')}
      ${box(s.top10, 'Top 10')}${box(s.top25, 'Top 25')}${box(Math.round(s.damage), 'Dégâts infligés')}
      ${box(s.chests, 'Coffres ouverts')}${box(s.mats, 'Matériaux récoltés')}${box(h + ' h ' + m + ' min', 'Temps de jeu')}
      ${box(d.gnomes || 0, 'Nains de jardin trouvés')}
      </div>${(() => { const R = G.Ranked, rd = R.data(), ri = R.info(rd.pts), rb = R.info(rd.best || 0); return `<div class="rk-car">${R.badge(ri, 48)}<div><div class="fn" style="font-size:22px;color:${ri.color}">CLASSÉ : ${ri.name.toUpperCase()}</div><div class="sub">${rd.pts} points · meilleur rang : ${rb.name} · ${rd.matches || 0} parties classées</div></div></div>`; })()}<div style="margin-top:16px"><button class="btn red" id="btn-reset">Réinitialiser la progression</button></div>`;
    document.getElementById('btn-reset').onclick = () => { if (confirm('Effacer toute la progression (niveau, casier, statistiques) ?')) { G.Store.reset(); MN.showLobby(); } };
  };

  // ------------------------------------------------------------
  //  Paramètres
  // ------------------------------------------------------------
  MN.openSettings = function (inGame) {
    let el = document.getElementById('m-settings');
    const keepScroll = el && el.querySelector('.set-body') ? el.querySelector('.set-body').scrollTop : 0;
    if (el) el.remove();
    el = document.createElement('div');
    el.id = 'm-settings';
    document.body.appendChild(el);
    const S = G.Store.data.settings, In = G.Input;
    const tabs = ['Jeu', 'Construction', 'Sensibilité', 'Graphismes', 'Audio', 'Touches'];
    if (tabs.indexOf(MN.setTab) < 0) MN.setTab = 'Jeu';
    const help = (t) => t ? `<div class="set-help">${t}</div>` : '';
    const slider = (key, label, min, max, step, fmt, h) => `<div class="set-row"><div class="sl">${label}${help(h)}</div><div class="sc"><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${S[key]}"><div class="val" data-v="${key}">${fmt ? fmt(S[key]) : S[key]}</div></div></div>`;
    const choice = (key, label, opts, h) => `<div class="set-row"><div class="sl">${label}${help(h)}</div><div class="sc">${opts.map((o) => `<span class="chip ${S[key] === o[0] ? 'sel' : ''}" data-ck="${key}" data-cv="${o[0]}">${o[1]}</span>`).join('')}</div></div>`;
    const toggle = (key, label, h) => choice(key, label, [[true, 'Activé'], [false, 'Désactivé']], h);
    const head = (t) => `<div class="set-head fn">${t}</div>`;
    const pct = (v) => Math.round(v * 100) + ' %';
    const f2 = (v) => (+v).toFixed(2);
    let body = '';
    if (MN.setTab === 'Jeu') body = head('Mouvement') +
      toggle('autoSprint', 'Sprint par défaut', 'Vous courez tout le temps. La touche de sprint sert alors à marcher.') +
      toggle('autoPickup', 'Ramassage automatique', 'Les munitions, matériaux et soins sont ramassés en passant dessus.') +
      head('Combat') +
      toggle('adsToggle', 'Visée en bascule', 'Un clic droit pour viser, un autre pour arrêter (au lieu de maintenir).') +
      toggle('damageNumbers', 'Chiffres de dégâts') +
      choice('crosshair', 'Couleur du réticule', [['blanc', 'Blanc'], ['vert', 'Vert'], ['jaune', 'Jaune'], ['rose', 'Rose'], ['cyan', 'Cyan']]) +
      head('Affichage') +
      toggle('showFps', 'Activer le compteur de FPS (et le ping en ligne)') + toggle('showTips', 'Astuces pendant le chargement') +
      head('Progression') + `<div class="set-row"><div class="sl">Sauvegarde<div class="set-help">Exporte ta progression (niveau, skins, SDG-Coins, touches…) dans un fichier, pour la récupérer sur la version en ligne ou un autre PC.</div></div><div class="sc"><button class="btn" id="save-exp">Exporter</button><button class="btn" id="save-imp">Importer</button></div></div>` +
      (inGame ? '' : head('Partie') + choice('difficulty', 'Difficulté des bots', [[0, 'Facile'], [1, 'Normal'], [2, 'Difficile'], [3, 'Pro']]) + choice('bots', 'Nombre de joueurs', [[29, '30'], [49, '50'], [74, '75'], [99, '100']]));
    else if (MN.setTab === 'Construction') body = head('Construction') +
      toggle('turboBuild', 'Construction turbo', 'Maintenez le clic gauche pour poser des pièces en continu en bougeant la souris.') +
      slider('turboDelay', 'Délai de la construction turbo', 0.05, 0.3, 0.01, (v) => Math.round(v * 1000) + ' ms', 'Plus c\'est bas, plus vous construisez vite.') +
      toggle('resetBuildChoice', 'Toujours commencer par un mur', 'En entrant en mode construction, la pièce choisie revient au mur.') +
      toggle('autoMaterial', 'Changement de matériau auto', 'Quand un matériau est épuisé, on passe au suivant tout seul.') +
      head('Édition') +
      toggle('turboEdit', 'Édition turbo', 'Maintenez le clic et glissez sur les cases pour en sélectionner plusieurs d\'un coup.') +
      choice('editMode', 'Mode d\'édition', [['unappui', 'Un appui'], ['classique', 'Classique'], ['maintien', 'Maintien']], 'Un appui : appuie UNE fois sur la touche d\'édition, sélectionne les cases au clic, relâche le clic = c\'est validé et tu reviens direct en construction. Classique : appuie pour entrer, appuie encore pour valider. Maintien : garde la touche enfoncée, relâche pour valider.') +
      toggle('easyEdit', 'Édition facile', 'Portée plus grande et visée tolérante : la case la plus proche du réticule est prise même si vous visez un peu à côté.') +
      toggle('editFromBuild', 'Éditer depuis le mode construction', 'La touche d\'édition marche aussi en tenant les pièces. Après l\'édition, vous revenez en construction.') +
      `<div class="sub" style="margin-top:8px">Clic droit (modifiable dans Touches) : réinitialiser l'édition. Les touches de construction et d'édition se changent dans l'onglet « Touches ».</div>`;
    else if (MN.setTab === 'Sensibilité') body = head('Souris') +
      slider('sens', 'Sensibilité générale', 0.2, 3, 0.05, f2) +
      slider('adsSens', 'Multiplicateur en visée', 0.2, 1.5, 0.05, f2) +
      slider('scopeSens', 'Multiplicateur lunette', 0.1, 1.5, 0.05, f2) +
      slider('buildSens', 'Multiplicateur construction', 0.3, 2, 0.05, f2, 'Sensibilité quand vous tenez les pièces de construction.') +
      slider('editSens', 'Multiplicateur édition', 0.3, 2, 0.05, f2, 'Sensibilité pendant l\'édition d\'une construction.') +
      toggle('invertY', 'Inverser l\'axe vertical') +
      slider('fov', 'Champ de vision', 65, 100, 1);
    else if (MN.setTab === 'Graphismes') body = choice('quality', 'Qualité graphique', [[0, 'Basse'], [1, 'Moyenne'], [2, 'Élevée'], [3, 'Épique']]) + choice('viewDist', 'Distance d\'affichage', [[0, 'Proche'], [1, 'Moyenne'], [2, 'Loin'], [3, 'Épique']]) + toggle('dynRes', 'Résolution dynamique (vise 60 IPS)') + toggle('bloom', 'Halo lumineux (bloom)') + '<div class="sub" style="margin-top:8px">Basse : pas d\'herbe, ombres simples, résolution réduite (pour les PC modestes). Épique : ombres 4K, herbe dense, pleine résolution.</div>';
    else if (MN.setTab === 'Audio') body = slider('volMaster', 'Volume général', 0, 1, 0.01, pct) + slider('volMusic', 'Musique', 0, 1, 0.01, pct) + slider('volSfx', 'Effets sonores', 0, 1, 0.01, pct) + slider('volAmbience', 'Ambiance (pluie, tempête, vent)', 0, 1, 0.01, pct) + toggle('soundViz', 'Visualiser les effets sonores (tirs, pas, coffres…)');
    else {
      // TOUCHES : clic sur une case puis appui sur la nouvelle touche
      const groups = {};
      for (const a of In.ACTIONS) (groups[a[2]] = groups[a[2]] || []).push(a);
      const dup = {};
      for (const a of In.ACTIONS) for (const c of In.binds[a[0]]) if (c) (dup[c] = dup[c] || []).push(a[0]);
      const SHARED = { Mouse2: 1 }; // clic droit : partagé volontairement (matériau / réinitialiser l'édition)
      const sameCtx = (x, y) => { const B = ['wall', 'floor', 'ramp', 'roof', 'material', 'editReset']; return !(B.indexOf(x) >= 0 && B.indexOf(y) < 0 || B.indexOf(y) >= 0 && B.indexOf(x) < 0) && !((x === 'radio' || y === 'radio') && (x === 'reload' || y === 'reload')); };
      const conflict = (act, c) => c && !SHARED[c] && (dup[c] || []).some((o) => o !== act && sameCtx(o, act));
      body = `<div class="sub" style="margin-bottom:6px">Cliquez sur une touche, puis appuyez sur la nouvelle touche (clavier, bouton de souris ou molette). <b>Échap</b> annule, <b>Retour</b> efface.</div>`;
      for (const g in groups) {
        body += head(g);
        for (const a of groups[g]) {
          const b = In.binds[a[0]];
          body += `<div class="set-row bind-row"><div class="sl">${a[1]}</div><div class="sc">` + [0, 1].map((n) => `<span class="keycap ${conflict(a[0], b[n]) ? 'conflict' : ''} ${!b[n] ? 'empty' : ''}" data-bind="${a[0]}" data-n="${n}" title="${conflict(a[0], b[n]) ? 'Touche déjà utilisée par une autre action' : ''}">${b[n] ? In.keyName(b[n]) : '—'}</span>`).join('') + `</div></div>`;
        }
      }
      body += `<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bind-reset">Touches par défaut</button><button class="btn" id="bind-help">Voir l'aide-mémoire</button></div><div id="bind-helpbox" class="hidden" style="margin-top:10px">${G.HUD.controlsHTML()}</div>`;
    }
    el.innerHTML = `<div class="set-box"><h2 class="fn">PARAMÈTRES <span class="set-brand">SDG</span></h2><div class="set-tabs">${tabs.map((t) => `<button class="btn ${t === MN.setTab ? 'sel' : ''}" data-st="${t}">${t}</button>`).join('')}</div><div class="set-body">${body}</div><div class="set-foot"><span></span><button class="btn big" id="set-close">Fermer</button></div></div>`;
    el.querySelector('.set-body').scrollTop = keepScroll;
    el.querySelectorAll('[data-st]').forEach((b) => b.onclick = () => { MN.setTab = b.dataset.st; G.Audio.play('ui_click'); el.remove(); MN.openSettings(inGame); });
    el.querySelectorAll('input[type=range]').forEach((r) => r.oninput = () => {
      const k = r.dataset.k; S[k] = +r.value;
      const v = el.querySelector(`[data-v="${k}"]`);
      if (v) v.textContent = k.startsWith('vol') ? pct(S[k]) : k === 'fov' ? S[k] : k === 'turboDelay' ? Math.round(S[k] * 1000) + ' ms' : f2(S[k]);
      if (k.startsWith('vol')) G.Audio.setVolumes(S.volMaster, S.volMusic, S.volSfx);
    });
    el.querySelectorAll('[data-ck]').forEach((c) => c.onclick = () => {
      const k = c.dataset.ck; let v = c.dataset.cv;
      v = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
      const before = S[k];
      S[k] = v;
      G.Audio.play('ui_click');
      if (k === 'quality') G.Store.data.settings.autoTuned = true;
      if ((k === 'quality' || k === 'viewDist' || k === 'bloom') && before !== v) G.applyGraphics();
      if (k === 'crosshair' && G.HUD.applyCrosshair) G.HUD.applyCrosshair();
      G.Store.save();
      MN.openSettings(inGame);
    });
    const saveBinds = () => { S.binds = JSON.parse(JSON.stringify(In.binds)); G.Store.save(); const cb = document.getElementById('controls-box'); if (cb) cb.innerHTML = G.HUD.controlsHTML(); };
    el.querySelectorAll('[data-bind]').forEach((k) => k.onclick = (ev) => {
      ev.stopPropagation();
      if (In.capture) return;
      const act = k.dataset.bind, n = +k.dataset.n;
      k.classList.add('wait'); k.textContent = 'Appuyez…';
      G.Audio.play('ui_click');
      setTimeout(() => {
        In.capture = (code) => {
          In.capture = null;
          if (code === 'Escape') { MN.openSettings(inGame); return; }
          if (code === 'Backspace' || code === 'Delete') In.binds[act][n] = '';
          else if (code === 'Mouse0') { MN.openSettings(inGame); return; } // le clic gauche reste réservé au tir
          else { In.binds[act][n] = code; if (In.binds[act][1 - n] === code) In.binds[act][1 - n] = ''; }
          saveBinds(); G.Audio.play('ui_play');
          MN.openSettings(inGame);
        };
      }, 60);
    });
    const br = el.querySelector('#bind-reset');
    if (br) br.onclick = () => { In.binds = In.defaultBinds(); saveBinds(); G.Audio.play('ui_click'); MN.openSettings(inGame); };
    const bh = el.querySelector('#bind-help');
    if (bh) bh.onclick = () => { el.querySelector('#bind-helpbox').classList.toggle('hidden'); G.Audio.play('ui_click'); };
    const se = el.querySelector('#save-exp');
    if (se) se.onclick = () => {
      const blob = new Blob([JSON.stringify(G.Store.data)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'SDG-sauvegarde.json'; a.click();
      G.Audio.play('ui_click');
    };
    const si = el.querySelector('#save-imp');
    if (si) si.onclick = () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => {
        const f = inp.files[0]; if (!f) return;
        f.text().then((t) => {
          try {
            const d = JSON.parse(t);
            if (!d || !d.settings || d.level == null) throw new Error('fichier invalide');
            localStorage.setItem('sdg_br_v1', JSON.stringify(d));
            G.Store.load(); G.Input.loadBinds(G.Store.data.settings.binds);
            alert('Progression importée : niveau ' + G.Store.data.level + ' !');
            el.remove(); if (!inGame) MN.showLobby();
          } catch (e) { alert('Ce fichier n\'est pas une sauvegarde SDG.'); }
        });
      };
      inp.click();
    };
    el.querySelector('#set-close').onclick = () => { In.capture = null; G.Store.save(); el.remove(); G.Audio.play('ui_back'); if (!inGame) MN.refreshLobby(); };
    el.addEventListener('keydown', (e) => e.stopPropagation());
  };

  // ------------------------------------------------------------
  //  Recherche de partie
  // ------------------------------------------------------------
  // image de couverture : le premier fichier trouvé dans img/couverture/ (sinon l'image SDG de base)
  MN.coverURL = null;
  (function findCover() {
    const list = ['img/couverture/couverture.jpg', 'img/couverture/couverture.png', 'img/couverture/couverture.webp', 'img/couverture/couverture.jpeg'];
    let k = 0;
    const next = () => { if (k >= list.length) return; const u = list[k++], im = new Image(); im.onload = () => { MN.coverURL = u; }; im.onerror = next; im.src = u + '?v=' + (G.VERSION || ''); };
    next();
  })();
  const MODE_NAMES = { duel: 'DUEL 1V1', solo: 'BATTLE ROYALE · SOLO', duo: 'BATTLE ROYALE · DUO', trio: 'BATTLE ROYALE · TRIO', squad: 'BATTLE ROYALE · ESCOUADE', playground: 'TERRAIN DE JEU', creative: 'MODE CRÉATIF', team: 'COMBAT EN ÉQUIPE' };
  // écran de couverture plein écran ; startFn lance la partie, l'écran part quand le jeu tourne
  MN.showCover = function (startFn, ms, label) {
    const el = document.getElementById('m-cover');
    const img = document.getElementById('cv-img');
    img.className = 'cv-img' + (MN.coverURL ? '' : ' cv-default');
    img.style.backgroundImage = MN.coverURL ? `url("${MN.coverURL}")` : '';
    const st = G.Store.data.settings;
    document.getElementById('cv-mode').textContent = label || MODE_NAMES[st.mode] || ('BATTLE ROYALE' + (st.zeroBuild ? ' · ZÉRO CONSTRUCTION' : ''));
    document.getElementById('cv-tip').textContent = G.TIPS ? U.pick(G.TIPS).replace(/^(Astuce\s*:\s*)?/, 'Astuce : ') : '';
    const bar = document.getElementById('cv-bar');
    bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth;
    bar.style.transition = `width ${ms / 1000}s ease-in-out`; bar.style.width = '92%';
    el.classList.remove('hidden', 'out');
    const t0 = Date.now();
    const done = () => {
      bar.style.transition = 'width .25s'; bar.style.width = '100%';
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.classList.add('hidden'), 600); }, 250);
    };
    if (startFn) setTimeout(() => { startFn(); requestAnimationFrame(() => requestAnimationFrame(done)); }, ms);
    else { // partie en ligne : net.js lance la partie, on attend qu'elle tourne
      const iv = setInterval(() => { if (G.Game.state !== 'menu' || Date.now() - t0 > 15000) { clearInterval(iv); requestAnimationFrame(() => requestAnimationFrame(done)); } }, 100);
    }
  };
  MN.startMatchmaking = function () {
    G.Input.requestLock();
    G.Audio.play('ui_play');
    MN.hideAll();
    const el = document.getElementById('m-match');
    el.classList.remove('hidden');
    MN.screen = 'match';
    const st = G.Store.data.settings;
    const txt = document.getElementById('mm-txt'), cnt = document.getElementById('mm-count'), tm = document.getElementById('mm-time'), bar = document.getElementById('mm-bar');
    const n = (st.bots || 0) + 1, quick = st.mode === 'playground' || st.mode === 'creative';
    const total = quick ? 1600 : 3200, t0 = Date.now();
    if (G.TIPS) document.getElementById('mm-tip').textContent = U.pick(G.TIPS);
    let found = 1;
    const iv = setInterval(() => {
      const t = Date.now() - t0, p = Math.min(1, t / total), s = Math.floor(t / 1000);
      tm.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      bar.style.width = Math.round(p * 100) + '%';
      if (quick) { txt.textContent = st.mode === 'creative' ? 'Préparation de ton île…' : 'Préparation du terrain de jeu…'; cnt.textContent = ''; }
      else if (p < 0.2) { txt.textContent = 'Connexion aux serveurs SDG…'; cnt.textContent = ''; }
      else if (p < 0.85) { txt.textContent = 'Recherche de joueurs…'; const f = Math.max(found, Math.round(n * Math.min(1, (p - 0.2) / 0.6))); if (f > found) { found = f; G.Audio.play('ui_hover'); } cnt.textContent = found + ' / ' + n + ' joueurs'; }
      else { txt.textContent = 'Partie trouvée !'; cnt.textContent = n + ' / ' + n + ' joueurs'; }
    }, 100);
    G.Audio.stopMusic(1.5);
    const go = setTimeout(() => { clearInterval(iv); el.classList.add('hidden'); G.Audio.play('card'); MN.showCover(() => G.Match.start(), 2400); }, total);
    document.getElementById('mm-cancel').onclick = () => { clearTimeout(go); clearInterval(iv); el.classList.add('hidden'); G.Audio.play('ui_back'); MN.showLobby(); };
  };

  // ------------------------------------------------------------
  //  Écran de fin
  // ------------------------------------------------------------
  MN.showResults = function (res) {
    const el = document.getElementById('m-results');
    el.classList.remove('hidden');
    el.classList.toggle('win', res.win);
    MN.screen = 'results';
    G.HUD.show(false);
    const pl = G.player;
    const fmt = (s) => Math.floor(s / 60) + ':' + U.fmt2(Math.floor(s % 60));
    const stat = (v, l) => `<div class="stat"><div class="sv fn">${v}</div><div class="sl">${l}</div></div>`;
    // classement : joueurs encore en vie puis éliminés
    const seen = new Set();
    let rank = [];
    G.Match.ranking.slice().sort((a, b) => (a.place || 999) - (b.place || 999)).forEach((r) => { if (!seen.has(r.name)) { seen.add(r.name); rank.push(r); } });
    const alive = [G.player].concat(G.Match.bots).filter((a) => !a.dead && !seen.has(a.name)).sort((a, b) => b.stats.kills - a.stats.kills);
    rank = alive.map((a) => ({ name: a.name, place: null, alive: true, kills: a.stats.kills, isPlayer: a.isPlayer })).concat(rank);
    // équipe contre équipe : classement aux éliminations, couleur d'équipe
    if (G.Match.rumble) rank = [G.player].concat(G.Match.bots).map((a) => ({ name: a.name, place: null, kills: a.stats.kills, isPlayer: a.isPlayer, teamTag: a.team === G.player.team ? 'bleue' : 'rouge' })).sort((a, b) => b.kills - a.kills);
    let rankHtml = '';
    const line = (r) => `<div class="rank-line ${r.isPlayer ? 'me' : ''}"><span class="rk">${r.place ? '#' + r.place : r.alive ? '♦' : r.teamTag ? '•' : '—'}</span><span class="rn">${esc(r.name)}${r.alive ? ' <small>(en vie)</small>' : ''}${r.teamTag ? ` <small style="color:${r.teamTag === 'bleue' ? '#7fc8ff' : '#ff8a8a'}">(équipe ${r.teamTag})</small>` : ''}${duoMate(r)}</span><span>${r.kills} élim.</span></div>`;
    const shown = rank.slice(0, 12);
    shown.forEach((r) => { rankHtml += line(r); });
    const me = rank.find((r) => r.isPlayer);
    if (me && shown.indexOf(me) < 0) rankHtml += '<div class="rank-line">…</div>' + line(me);
    function duoMate(r) { return G.Duo.active && G.Duo.mates.some((m) => m.name === r.name) ? ' <small style="color:#7fe0ff">(coéquipier)</small>' : ''; }
    const msgs = ['Tu feras mieux la prochaine fois !', 'Pas mal du tout !', 'Presque… si près du but !', 'Belle partie !'];
    const sub = G.Match.rumble ? (res.win ? 'Ton équipe gagne ' : 'Défaite ') + G.Match.teamScore[G.player.team || 0] + ' – ' + G.Match.teamScore[1 - (G.player.team || 0)] + ' !' : res.win ? (G.Duo.active ? 'Ton équipe a battu ' + (Math.ceil(G.Match.total / G.Duo.size) - 1) + ' équipes adverses !' : 'Tu as survécu à ' + (G.Match.total - 1) + ' adversaires !') : res.place <= 5 ? msgs[2] : res.place <= 15 ? msgs[3] : res.place <= 30 ? msgs[1] : msgs[0];
    el.innerHTML = `<div class="res-wrap">
      <div class="res-title">${G.Match.rumble ? `<div class="rp fn">${res.win ? 'VICTOIRE' : 'DÉFAITE'}</div><div class="rt fn">ÉQUIPE CONTRE ÉQUIPE</div>` : res.win ? `<div class="rp fn">${res.crowned ? '👑 #1' : '#1'}</div><div class="rt fn">${res.crowned ? 'VICTOIRE COURONNÉE' : 'VICTOIRE SDG'}</div>` : `<div class="rp fn">#${res.place}</div><div class="rt fn">${res.place <= 10 ? 'TOP ' + (res.place <= 5 ? 5 : 10) : 'ÉLIMINÉ'}</div>`}<div class="rs">${sub}</div></div>
      <div>
        <div class="res-box"><h3 class="fn">STATISTIQUES DE LA PARTIE</h3><div class="res-stats">
          ${stat(res.kills, 'Éliminations')}${stat(res.damage, 'Dégâts infligés')}${stat(res.mats, 'Matériaux récoltés')}
          ${stat(res.chests, 'Coffres ouverts')}${stat(res.builds, 'Constructions')}${stat(fmt(res.time), 'Temps de survie')}
        </div>${G.Aug && G.Aug.owned.length ? `<div class="res-augs">${G.Aug.owned.map((id) => { const a = G.Aug.LIST.find((x) => x.id === id); return a ? `<span class="ag-chip"><i>${a.ico}</i>${a.name}</span>` : ''; }).join('')}</div>` : ''}</div>
        <div class="res-box" style="margin-top:12px"><h3 class="fn">EXPÉRIENCE</h3><div id="xp-lines"></div><div class="xp-total fn"><span>TOTAL</span><span style="color:#ffd83a">+${res.total} XP</span></div>
          <div class="xpbar" style="height:14px;margin-top:8px"><div id="res-xpbar" style="width:0%"></div></div><div class="sub" id="res-lvl">Niveau ${res.levelBefore}</div><div id="res-lvlup"></div>${res.vbucks > 0 ? `<div class="vb-gain"><span class="vb">S</span>+${res.vbucks} SDG-Coins</div>` : ''}<div class="unlocks" id="res-unlocks"></div></div>
      </div>
      <div class="res-box"><h3 class="fn">CLASSEMENT</h3>${rankHtml}${res.ranked ? rankedHTML(res.ranked) : ''}</div>
      <div class="res-btns"><button class="btn big" id="res-continue">Continuer</button><button class="btn" id="res-again">Rejouer</button>${!res.win && G.Match.alive > 1 ? '<button class="btn" id="res-watch">Regarder la fin</button>' : ''}</div>
    </div>`;
    function rankedHTML(r) {
      const R = G.Ranked;
      return `<div class="rk-res"><h3 class="fn">PROGRESSION CLASSÉE</h3><div class="rk-row">${R.badge(r.to, 54)}<div class="rk-info"><div class="rk-name fn" style="color:${r.to.color}">${r.to.name}</div>
        <div class="rk-bar"><div id="rk-fill" style="width:${(r.from.floor === r.to.floor ? r.from.prog : r.promoted ? 0 : 1) * 100}%;background:${r.to.color}"></div></div>
        <div class="rk-pts"><span>${r.after} pts</span><span class="${r.delta >= 0 ? 'up' : 'down'}">${r.delta >= 0 ? '+' : ''}${r.delta}</span></div></div></div>
        ${r.lines.map((l) => `<div class="xp-line" style="animation-delay:0.6s"><span>${esc(l[0])}</span><b class="${l[1] >= 0 ? '' : 'neg'}">${l[1] >= 0 ? '+' : ''}${l[1]}</b></div>`).join('')}
        ${r.promoted ? `<div class="lvl-up fn" style="color:${r.to.color}">PROMOTION : ${r.to.name.toUpperCase()} !</div>` : r.demoted ? '<div class="sub">Rétrogradation…</div>' : ''}</div>`;
    }
    if (res.ranked) setTimeout(() => { const f = document.getElementById('rk-fill'); if (f) { f.style.transition = 'width 1.2s ease-out'; f.style.width = (res.ranked.to.prog * 100) + '%'; } if (res.ranked.promoted) G.Audio.play('levelup'); }, 900);
    // lignes d'XP animées
    const box = document.getElementById('xp-lines');
    res.xp.forEach((x, i) => { const d = document.createElement('div'); d.className = 'xp-line'; d.style.animationDelay = (0.3 + i * 0.18) + 's'; d.innerHTML = `<span>${esc(x[0])}</span><b>+${x[1]}</b>`; box.appendChild(d); });
    // barre de niveau
    const lv0 = res.levelBefore, lv1 = res.levelAfter;
    const bar = document.getElementById('res-xpbar');
    const endPct = G.Store.data.xp / G.Store.XP_PER_LEVEL * 100;
    let cur = lv0;
    const delay = 400 + res.xp.length * 180;
    setTimeout(function step() {
      if (cur < lv1) {
        bar.style.transition = 'width 0.5s'; bar.style.width = '100%';
        setTimeout(() => { cur++; bar.style.transition = 'none'; bar.style.width = '0%'; document.getElementById('res-lvl').textContent = 'Niveau ' + cur; document.getElementById('res-lvlup').innerHTML = `<div class="lvl-up fn">NIVEAU ${cur} !</div>`; G.Audio.play('levelup'); setTimeout(step, 250); }, 550);
      } else { bar.style.transition = 'width 0.6s'; bar.style.width = endPct + '%'; showUnlocks(); }
    }, delay);
    function showUnlocks() {
      if (!res.unlocked || !res.unlocked.length) return;
      G.Audio.play('unlock');
      document.getElementById('res-unlocks').innerHTML = '<div class="fn" style="width:100%;color:#7dff6a">NOUVEAUX OBJETS DÉBLOQUÉS !</div>' + res.unlocked.map((id) => cardHTML(C.items[id], { noLock: true })).join('');
    }
    document.getElementById('res-continue').onclick = () => { G.Audio.play('ui_click'); el.classList.add('hidden'); MN.clearConfetti(); G.Match.leave(); };
    document.getElementById('res-again').onclick = () => { G.Audio.play('ui_play'); el.classList.add('hidden'); MN.clearConfetti(); G.Match.leave(); MN.startMatchmaking(); };
    const w = document.getElementById('res-watch');
    if (w) w.onclick = () => { G.Audio.play('ui_click'); el.classList.add('hidden'); MN.screen = null; G.HUD.show(true); G.Audio.stopMusic(0.5); G.Input.requestLock(); };
    if (res.win) MN.confetti();
  };
  MN.confetti = function () {
    MN.clearConfetti();
    for (let i = 0; i < 120; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = U.pick(['#ffd83a', '#ff5a8a', '#5ad8ff', '#7dff6a', '#b85cff', '#ffffff']);
      c.style.animationDuration = U.rand(2.5, 6) + 's';
      c.style.animationDelay = U.rand(0, 3) + 's';
      document.body.appendChild(c);
      (MN.confs = MN.confs || []).push(c);
    }
  };
  MN.clearConfetti = function () { if (MN.confs) { MN.confs.forEach((c) => c.remove()); MN.confs = []; } };

  MN.onResize = function () { if (MN.lobbyCam) { MN.lobbyCam.aspect = window.innerWidth / window.innerHeight; MN.lobbyCam.updateProjectionMatrix(); } };
})();
