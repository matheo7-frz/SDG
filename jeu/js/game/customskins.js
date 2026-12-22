// ============================================================
//  SKINS 3D PERSO (dossier jeu/skins sur GitHub)
//  Chaque dossier = un personnage : un fichier .fbx (ou .glb) avec un squelette Mixamo.
//  Le personnage du jeu reste invisible et sert de « marionnettiste » :
//  ses articulations dirigent les os Mixamo du modèle 3D, donc toutes les
//  animations du jeu (course, tir, construction, escalade, danses…) marchent.
// ============================================================
(function () {
  'use strict';
  const CH = G.Char, C = G.Cosmetics;
  const CS = G.CustomSkins = { list: [], models: {}, waiting: {} };

  // ---------- liste des skins (skins/skins.json, généré par la publication) ----------
  CS.load = function () {
    if (location.protocol === 'file:') return;
    fetch('skins/skins.json?v=' + Date.now()).then((r) => (r.ok ? r.json() : [])).then((list) => {
      if (!Array.isArray(list)) return;
      const d = G.Store.data;
      for (const e of list) {
        const id = 'skin_x_' + String(e.id || e.dossier).toLowerCase().replace(/[^a-z0-9]+/g, '_');
        if (C.items[id]) continue;
        const base = C.items.skin_recrue;
        const it = Object.assign({}, base, { id, cat: 'skin', name: e.nom || e.dossier, rarity: e.rarete || 'épique', desc: e.description || 'Skin 3D', custom: { file: 'skins/' + String(e.dossier).split('/').map(encodeURIComponent).join('/') + '/' + encodeURIComponent(e.fichier) } });
        delete it.styles; delete it.shop; delete it.botOnly;
        C.items[id] = it; C.list.push(it);
        if (e.prix > 0) { it.shop = true; it.price = e.prix; }
        else if (d.unlocked.indexOf(id) < 0) d.unlocked.push(id); // gratuit : directement dans le casier
        CS.list.push(it);
      }
      CS.onlyNew();
      G.Store.save();
      if (G.Menu && G.Menu.screen === 'casier') G.Menu.renderLocker();
      if (G.Menu && G.Menu.preview && G.Menu.setPreview) G.Menu.setPreview();
    }).catch(() => {});
  };

  // ---------- chargement du modèle (une seule fois par fichier) ----------
  // autres squelettes humains (Blender, Unity, Rigify…) : noms courants -> noms Mixamo
  function alias(raw) {
    let n = String(raw).replace(/^.*[:|]/, '').toLowerCase();
    let side = '';
    const m = n.match(/^(left|right)[ ._-]?(.*)$/) || n.match(/^(l|r)[._](.*)$/);
    if (m) { side = m[1][0] === 'l' ? 'Left' : 'Right'; n = m[2]; }
    else { const m2 = n.match(/^(.*?)[ ._-]?(left|right|l|r)$/); if (m2 && m2[1]) { side = m2[2][0] === 'l' ? 'Left' : 'Right'; n = m2[1]; } }
    n = n.replace(/[ ._-]/g, '').replace(/end$/, '#');
    if (n.includes('#')) return null;
    const T = { hips: 'Hips', pelvis: 'Hips', root: null, spine: 'Spine', spine1: 'Spine1', spine01: 'Spine', spine02: 'Spine1', chest: 'Spine2', upperchest: 'Spine2', spine2: 'Spine2', spine03: 'Spine2', neck: 'Neck', head: 'Head' };
    const S = { shoulder: 'Shoulder', shouler: 'Shoulder', clavicle: 'Shoulder', upperarm: 'Arm', arm: 'Arm', lowerarm: 'ForeArm', forearm: 'ForeArm', hand: 'Hand', wrist: 'Hand', upperleg: 'UpLeg', thigh: 'UpLeg', upleg: 'UpLeg', lowerleg: 'Leg', leg: 'Leg', calf: 'Leg', shin: 'Leg', knee: 'Leg', foot: 'Foot', ankle: 'Foot', toe: 'ToeBase', toes: 'ToeBase', toebase: 'ToeBase', ball: 'ToeBase' };
    if (!side) return T[n] || null;
    return S[n] ? side + S[n] : null;
  }
  const strip = (n) => n.replace(/^mixamorig\d*[:_]?/i, '').replace(/^.*:/, '');
  CS.model = function (file) {
    if (CS.models[file]) return Promise.resolve(CS.models[file]);
    if (CS.waiting[file]) return CS.waiting[file];
    const Ex = window.THREE_EX || {};
    const isGlb = /\.(glb|gltf)$/i.test(decodeURIComponent(file));
    const L = isGlb ? new Ex.GLTFLoader() : new Ex.FBXLoader();
    CS.waiting[file] = new Promise((res, rej) => L.load(file, (o) => {
      const scene = o.scene || o;
      const bones = {};
      let mixamo = false;
      scene.traverse((b) => { if (b.isBone && /mixamorig/i.test(b.name)) mixamo = true; });
      scene.traverse((b) => { if (!b.isBone) return; const n = mixamo ? strip(b.name) : alias(b.name); if (n && !bones[n]) bones[n] = b.name; });
      if (!bones.Hips || !bones.LeftArm || !bones.RightUpLeg) { rej(new Error('squelette non reconnu')); return; }
      scene.traverse((m) => {
        if (m.isMesh) {
          m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false;
          const fix = (mt) => {
            if (!mt) return mt;
            if (mt.map) { mt.map.colorSpace = THREE.SRGBColorSpace; mt.map.anisotropy = 4; }
            const col = mt.color ? mt.color.clone() : new THREE.Color(1, 1, 1);
            if (mt.map && col.r + col.g + col.b < 0.3) col.setRGB(1, 1, 1); // certains exports mettent la couleur à noir
            const nm = new THREE.MeshLambertMaterial({ map: mt.map || null, color: col, transparent: !!mt.transparent && mt.opacity < 0.99, opacity: mt.opacity, alphaTest: mt.map && mt.transparent ? 0.4 : 0 });
            nm.emissive = col.clone().multiplyScalar(mt.map ? 1 : 0.25); nm.emissiveMap = mt.map || null; nm.emissiveIntensity = 0.28; // visage et couleurs bien lisibles, comme les persos du jeu
            mt.dispose();
            return nm;
          };
          if (Array.isArray(m.material)) m.material = m.material.map(fix); else fix(m.material);
        }
      });
      scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(scene);
      CS.models[file] = { scene, bones, mixamo, height: Math.max(0.01, box.max.y - box.min.y), minY: box.min.y };
      res(CS.models[file]);
    }, undefined, rej));
    return CS.waiting[file];
  };

  // ---------- outils : repère « vrai » (sans miroir) des articulations du jeu ----------
  const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _bm = new THREE.Matrix4();
  function jointFrame(c, j, outP, outQ) {
    _m.multiplyMatrices(c.custom.uInv, j.matrixWorld);
    outP.setFromMatrixPosition(_m);
    if (outQ) {
      _y.setFromMatrixColumn(_m, 1).normalize(); _z.setFromMatrixColumn(_m, 2).normalize();
      _x.crossVectors(_y, _z).normalize(); _z.crossVectors(_x, _y).normalize();
      _bm.makeBasis(_x, _y, _z); outQ.setFromRotationMatrix(_bm);
    }
  }
  function boneQ(c, b, out) { _m.multiplyMatrices(c.custom.uInv, b.matrixWorld); _m.decompose(_x, out, _y); return out; }

  // os du modèle -> articulation du jeu
  const TRUNK = [['Hips', 'hips'], ['Spine', 'spine'], ['Spine2', 'chest'], ['Neck', 'neck'], ['Head', 'head']];
  const LIMBS = [['LeftArm', 'shL', 'elL'], ['LeftForeArm', 'elL', 'handL'], ['RightArm', 'shR', 'elR'], ['RightForeArm', 'elR', 'handR'],
    ['LeftUpLeg', 'thL', 'knL'], ['LeftLeg', 'knL', 'ftL'], ['RightUpLeg', 'thR', 'knR'], ['RightLeg', 'knR', 'ftR']];
  const CHILD = { LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot' };

  // ---------- brancher un skin 3D sur un personnage ----------
  CS.attach = function (c, sk) {
    const u = new THREE.Group(); u.scale.x = -1; // annule le miroir de la racine
    c.root.add(u);
    c.custom = { u, ready: false, file: sk.custom.file };
    CS.model(sk.custom.file).then((md) => {
      if (!c.root.parent && !c.custom) return;
      const SU = window.THREE_EX.SkeletonUtils;
      const model = SU.clone(md.scene);
      // même taille que les personnages du jeu
      c.root.updateMatrixWorld(true);
      const hb = new THREE.Box3();
      c.root.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && !isIn(o, u)) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); hb.union(bb); } });
      const gameH = hb.isEmpty() ? 1.85 : Math.min(2.3, Math.max(1.5, hb.max.y - c.root.getWorldPosition(new THREE.Vector3()).y));
      const k = gameH / md.height;
      model.scale.setScalar(k);
      model.position.y = -md.minY * k;
      u.add(model);
      const B = {};
      for (const n in md.bones) B[n] = model.getObjectByName(md.bones[n]);
      // repos du personnage du jeu (avant toute animation)
      const saved = [];
      c.root.traverse((o) => { if (o.isBone) saved.push([o, o.quaternion.clone(), o.position.clone()]); });
      const pos = c.root.position.clone(), rot = c.root.rotation.clone();
      c.root.position.set(0, 0, 0); c.root.rotation.set(0, 0, 0);
      c.root.updateMatrixWorld(true);
      const cu = c.custom;
      cu.uInv = new THREE.Matrix4().copy(u.matrixWorld).invert();
      const rest = {};
      for (const [, j] of TRUNK) { const p = new THREE.Vector3(), q = new THREE.Quaternion(); jointFrame(c, c.J[j], p, q); rest[j] = { p, q }; }
      const mrest = {};
      for (const n in B) if (B[n]) mrest[n] = { q: boneQ(c, B[n], new THREE.Quaternion()), local: B[n].quaternion.clone(), pos: B[n].position.clone() };
      // côté gauche / droit : on vérifie que les bras sont du même côté
      const a = new THREE.Vector3(); jointFrame(c, c.J.shL, a, null);
      const b = new THREE.Vector3().setFromMatrixPosition(_m.multiplyMatrices(cu.uInv, B.LeftArm.matrixWorld));
      cu.swap = Math.sign(a.x) !== Math.sign(b.x);
      c.root.position.copy(pos); c.root.rotation.copy(rot);
      for (const [o, q, p] of saved) { o.quaternion.copy(q); o.position.copy(p); }
      cu.hipsRestU = new THREE.Vector3().setFromMatrixPosition(_m.multiplyMatrices(cu.uInv, B.Hips.matrixWorld));
      cu.B = B; cu.rest = rest; cu.mrest = mrest; cu.model = model; cu.k = k; cu.mixamo = !!md.mixamo;
      cu.childDir = {};
      for (const n in CHILD) if (B[n] && B[CHILD[n]]) cu.childDir[n] = B[CHILD[n]].position.clone().normalize();
      // on cache le personnage « marionnettiste » (sauf arme, sac et planeur)
      cu.hidden = [];
      const keep = new Set();
      for (const jn of ['weapon', 'offhand', 'back']) if (c.J[jn]) c.J[jn].traverse((o) => keep.add(o));
      c.root.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && !keep.has(o) && !isIn(o, u)) cu.hidden.push(o); });
      cu.ready = true;
    }).catch((e) => { console.warn('Skin 3D', sk.custom.file, e && e.message); });
  };
  function isIn(o, parent) { for (let p = o; p; p = p.parent) if (p === parent) return true; return false; }

  const P = {}, Q = {};
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _hp = new THREE.Vector3();
  function setBoneU(c, b, qU) {
    // qU : orientation voulue dans le repère u -> locale par rapport au parent
    boneQ(c, b.parent, _pq);
    b.quaternion.copy(_pq.invert()).multiply(qU);
    b.updateMatrixWorld(true);
  }
  const ARMS = /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/;
  CS.near = 0; CS.frame = -1;
  CS.apply = function (c) {
    const cu = c.custom;
    // de loin (ou trop de skins 3D à l'écran), le personnage simple remplace le modèle 3D
    const fr = G.Game ? G.Game.frameN : 0;
    if (fr !== CS.frame) { CS.frame = fr; CS.near = 0; }
    const inMenu = !G.Game || G.Game.state === 'menu';
    let far = false;
    if (!inMenu && !(c === (G.player && G.player.char))) {
      const cp = G.camera.position, rp = c.root.getWorldPosition(_hp);
      const d2 = cp.distanceToSquared(rp);
      far = d2 > 42 * 42 || CS.near >= 14;
    }
    if (!far) CS.near++;
    if (far !== !!cu.far) {
      cu.far = far;
      cu.model.visible = !far;
      for (const o of cu.hidden) o.visible = far;
    }
    if (far) return;
    for (const o of cu.hidden) o.visible = false;
    c.root.updateMatrixWorld(true);
    cu.uInv.copy(cu.u.matrixWorld).invert();
    const B = cu.B, J = c.J, R = c.rig;
    const side = (n) => (cu.swap ? n.replace(/^Left/, 'Tmp').replace(/^Right/, 'Left').replace(/^Tmp/, 'Right') : n);
    // à l'arrêt sans arme (salon, pioche), la pose « fusil » de Mixamo fait le dos rond : on garde la pose du jeu
    const mix = cu.mixamo && R && R.active && R.B && R.w > 0.5 && (R.useArms || R.cur !== 'idle');
    if (mix) {
      // animation Mixamo : même squelette, on recopie chaque os tel quel
      if (!cu.srcHipsY) { const sh = R.B.Hips; cu.srcHipsY = Math.abs(cu.srcRestHips || (cu.srcRestHips = (R.srcRestHipsY || sh.position.y))) || 1; }
      for (const n in B) {
        const b = B[n], sb = R.B[n];
        if (!b || !sb || (ARMS.test(n) && !R.useArms) || /_End|Top_End/.test(n)) continue;
        b.quaternion.copy(sb.quaternion);
        if (n === 'Hips') { const mp = cu.mrest.Hips.pos; b.position.set(mp.x, mp.y * (sb.position.y / cu.srcHipsY), mp.z); }
      }
    } else {
      // pas d'animation Mixamo (planeur, accroupi, pioche…) : tronc droit, on suit la hauteur des hanches
      for (const [bn, jn] of TRUNK) { const b = B[bn]; if (b && cu.mrest[bn]) b.quaternion.copy(cu.mrest[bn].local); }
      if (B.Spine1 && cu.mrest.Spine1) B.Spine1.quaternion.copy(cu.mrest.Spine1.local);
      if (B.Hips) {
        // hauteur des hanches : position voulue dans le repère u, convertie dans le repère du parent
        jointFrame(c, J.hips, _hp, null);
        const dy = _hp.y - cu.rest.hips.p.y;
        _a.copy(cu.hipsRestU); _a.y += dy;
        _m.multiplyMatrices(cu.uInv, B.Hips.parent.matrixWorld).invert();
        B.Hips.position.copy(_a.applyMatrix4(_m));
      }
    }
    cu.model.updateMatrixWorld(true);
    // bras (pioche, construction, soin) et jambes hors Mixamo : direction de chaque membre du jeu
    for (const [bn0, j0, j1] of LIMBS) {
      const isArm = /Arm/.test(bn0);
      if (mix && (!isArm || R.useArms)) continue;
      const bn = side(bn0), b = B[bn], cd = cu.childDir[bn]; if (!b || !cd) continue;
      jointFrame(c, J[j0], _a, null); jointFrame(c, J[j1], _b, null);
      _d.subVectors(_b, _a); if (_d.lengthSq() < 1e-8) continue; _d.normalize();
      boneQ(c, b.parent, _pq);
      _q.copy(_pq).multiply(cu.mrest[bn].local);
      _u.copy(cd).applyQuaternion(_q).normalize();
      _q2.setFromUnitVectors(_u, _d).multiply(_q);
      b.quaternion.copy(_pq.invert()).multiply(_q2);
      b.updateMatrixWorld(true);
    }
  };

  // ---------- icône du casier / de la boutique avec le vrai modèle 3D ----------
  const iconWait = {};
  CS.icon = function (it, done) {
    if (iconWait[it.id]) return; iconWait[it.id] = true;
    const c = CH.build(it.id, {});
    let tries = 0;
    const tick = () => {
      if (!c.custom || !c.custom.ready) { if (++tries < 200) return setTimeout(tick, 100); iconWait[it.id] = false; return; }
      for (let i = 0; i < 3; i++) CH.animate(c, 0.016);
      c.root.updateMatrixWorld(true);
      const box = new THREE.Box3(new THREE.Vector3(-0.45, 0.75, -0.3), new THREE.Vector3(0.45, 2.15, 0.3));
      const url = G.WModels.renderIcon(c.root, null, { ry: 0.35, rx: 0.05, zoom: 0.9, box });
      CH.dispose(c);
      done(url);
    };
    tick();
  };

  // ---------- branchement dans le jeu ----------
  const build0 = CH.build;
  CH.build = function (skinId, opts) {
    const c = build0.call(CH, skinId, opts);
    const sk = C.items[skinId];
    if (sk && sk.custom && window.THREE_EX && window.THREE_EX.FBXLoader) CS.attach(c, sk);
    return c;
  };
  const animate0 = CH.animate;
  CH.animate = function (c, dt) {
    animate0.call(CH, c, dt);
    if (c.custom && c.custom.ready) CS.apply(c);
  };
  // ---------- les skins 3D s'ajoutent aux tenues du jeu (les bots gardent les tenues du jeu : plus fluide) ----------
  CS.onlyNew = function () {};
  const byCat0 = C.byCat;
  C.byCat = (cat) => (cat === 'skin' ? byCat0(cat).filter((it) => !it.custom).concat(CS.list) : byCat0(cat));
  const bots0 = C.skinsForBots;
  C.skinsForBots = () => bots0().filter((it) => !it.custom);
  // anciennes sauvegardes de la 1.15 : les tenues retirées reviennent
  for (const it of C.list) if (it.legacy) { delete it.legacy; }
  const price0 = C.price;
  C.price = (it) => (it && it.price) || price0(it);
  setTimeout(CS.load, 0);
})();
