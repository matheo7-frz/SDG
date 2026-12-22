// ============================================================
//  Animations Mixamo sur les personnages du jeu
//  Les personnages restent ceux du jeu (toutes les tenues) ; seules
//  les animations viennent du pack Mixamo « Basic Shooter » :
//  marche, course, pas de côté, saut, visée, recharge.
//  Méthode : un squelette Mixamo invisible joue l'animation, et on
//  recopie la direction de chaque membre sur le personnage du jeu.
// ============================================================
(function () {
  const CH = G.Char;
  const YB = G.YBot = { ready: false, scene: null, clips: {}, enabled: true };

  function load() {
    if (!window.THREE_EX || !G.YBOT_GLB) return;
    try {
      const bin = atob(G.YBOT_GLB), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      new THREE_EX.GLTFLoader().parse(u.buffer, '', (gltf) => {
        YB.scene = gltf.scene;
        for (const c of gltf.animations) YB.clips[c.name] = c;
        YB.ready = true;
        G.YBOT_GLB = null;
      }, (e) => console.warn('Animations Mixamo :', e));
    } catch (e) { console.warn('Animations Mixamo :', e); }
  }
  load();

  // membres : [articulation du jeu, os Mixamo, os enfant Mixamo (direction), articulation enfant du jeu]
  const LIMBS = [
    ['thL', 'LeftUpLeg', 'LeftLeg', 'knL'], ['knL', 'LeftLeg', 'LeftFoot', 'ftL'],
    ['thR', 'RightUpLeg', 'RightLeg', 'knR'], ['knR', 'RightLeg', 'RightFoot', 'ftR'],
    ['shL', 'LeftArm', 'LeftForeArm', 'elL'], ['elL', 'LeftForeArm', 'LeftHand', 'handL'],
    ['shR', 'RightArm', 'RightForeArm', 'elR'], ['elR', 'RightForeArm', 'RightHand', 'handR'],
  ];
  // tronc et tête : on recopie la rotation (différence avec la pose de repos)
  const TRUNK = [['hips', 'Hips'], ['spine', 'Spine'], ['chest', 'Spine2'], ['neck', 'Neck'], ['head', 'Head']];
  const UPPER = { shL: 1, elL: 1, shR: 1, elR: 1 };

  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const mirrorQ = (q) => q.set(q.x, -q.y, -q.z, q.w); // miroir gauche/droite (personnages du jeu)

  function makeRig(c) {
    if (!YB.ready || !c || !c.J || !c.J.hips || c.isYBot) return null;
    const src = THREE_EX.SkeletonUtils.clone(YB.scene);
    const rm = []; src.traverse((o) => { if (o.isMesh) rm.push(o); }); rm.forEach((o) => o.parent && o.parent.remove(o));
    src.scale.setScalar(1); src.position.set(0, 0, 0); src.rotation.set(0, 0, 0);
    const B = {};
    src.traverse((o) => { if (o.isBone || o.type === 'Object3D' || o.type === 'Bone') { const n = o.name.replace(/^mixamorig:?/, ''); if (n && !B[n]) B[n] = o; } });
    if (!B.Hips || !B.LeftArm) return null;
    src.updateMatrixWorld(true);
    // pose de repos de la source (T-pose)
    const restSrcQ = {}, restHipsY = B.Hips.getWorldPosition(v1).y;
    for (const [, b] of TRUNK) if (B[b]) restSrcQ[b] = B[b].getWorldQuaternion(new THREE.Quaternion());
    // pose de repos du personnage du jeu (juste après sa construction)
    const J = c.J, rest = {};
    for (const k of ['body', 'hips', 'spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'thL', 'thR', 'knL', 'knR']) if (J[k]) rest[k] = { q: J[k].quaternion.clone(), p: J[k].position.clone() };
    const childDir = {};
    for (const [j, , , cj] of LIMBS) if (J[j] && J[cj]) childDir[j] = J[cj].position.clone().normalize();
    // rotations « monde » de repos (dans l'espace du personnage)
    const restW = {};
    const chainQ = (j, out) => { const list = []; let o = J[j]; while (o && o !== c.root) { list.unshift(o); o = o.parent; } out.identity(); for (const n of list) { const r = Object.keys(J).find((k) => J[k] === n); out.multiply(r && rest[r] ? rest[r].q : n.quaternion); } return out; };
    for (const [j] of TRUNK) if (J[j]) restW[j] = chainQ(j, new THREE.Quaternion());
    const scale = (J.hips.position.y || 0.98) / Math.max(0.1, restHipsY);
    const mixer = new THREE.AnimationMixer(src);
    const actions = {};
    for (const n in YB.clips) actions[n] = mixer.clipAction(YB.clips[n]);
    for (const n of ['fire', 'hit', 'reload', 'throw']) if (actions[n]) { actions[n].setLoop(THREE.LoopOnce, 1); actions[n].clampWhenFinished = true; }
    if (actions.idle) actions.idle.play();
    return { src, B, mixer, actions, cur: 'idle', over: null, restSrcQ, restHipsY, srcRestHipsY: B.Hips.position.y, rest, childDir, restW, scale, w: 0 };
  }

  // quaternion « monde » (espace personnage) d'une articulation, d'après les rotations actuelles
  function worldQ(c, o, out) {
    const list = []; while (o && o !== c.root) { list.unshift(o); o = o.parent; }
    out.identity(); for (const n of list) out.multiply(n.quaternion); return out;
  }

  function pickClip(a, R) {
    if (a.emote && R && R.actions[a.emote]) return [a.emote, 1];
    if (a.climb && R && R.actions.climb) return ['climb', 1];
    if (a.mode === 'swim' && R && R.actions.swim) return (a.speed || 0) > 0.6 ? ['swim', Math.max(0.7, (a.speed || 0) / 3)] : ['swim_idle', 1];
    const sp = a.speed || 0, ang = a.moveAng || 0;
    if (!a.grounded && Math.abs(a.vy || 0) > 1.5) return ['jump', 1];
    if (sp < 0.4) return ['idle', 1];
    const run = sp > 5.2 || a.sprint > 0.5;
    if (Math.abs(ang) < 0.7) return run ? ['run', sp / 6.2] : ['walk', sp / 3.2];
    if (Math.abs(ang) > 2.4) return run ? ['run_back', sp / 5.5] : ['walk_back', sp / 3];
    return [ang > 0 ? 'strafe_r' : 'strafe_l', sp / 3.5];
  }

  function applyRig(c, R, dt) {
    const a = c.anim, J = c.J;
    // choix de l'animation
    const [want, ts] = pickClip(a, R);
    const emote = want === a.emote || want === 'climb' || want === 'swim' || want === 'swim_idle';
    const act = R.actions[want] || R.actions.idle;
    if (R.cur !== want && act) {
      const prev = R.actions[R.cur];
      act.reset(); act.enabled = true; act.setEffectiveWeight(1); act.play();
      if (prev) prev.crossFadeTo(act, 0.18, false);
      R.cur = want;
    }
    if (act) act.setEffectiveTimeScale(want === 'idle' || want === 'jump' || (emote && want !== 'swim') ? 1 : Math.max(0.6, Math.min(1.7, ts)));
    const over = a.reload > 0.05 && (a.speed || 0) < 0.5 ? 'reload' : null;
    if (over && R.over !== over && R.actions[over]) { R.actions[over].reset().setEffectiveWeight(1).fadeIn(0.15).play(); R.over = over; }
    if (!over && R.over) { R.actions[R.over].fadeOut(0.2); R.over = null; }
    R.mixer.update(dt);
    R.src.updateMatrixWorld(true);

    // bras Mixamo seulement avec une arme à feu en main (sinon : bras du jeu)
    const gun = a.hold === 'rifle' || a.hold === 'pistol' || a.hold === 'rocket' || a.hold === 'shotgun' || a.hold === 'sniper';
    const busyArms = a.swing > 0 || a.build > 0 || a.heal > 0 || a.emote;
    const useArms = emote || (gun && !busyArms);
    R.useArms = useArms; R.active = true;
    // poids : transition douce quand on passe d'un mode à l'autre
    R.w = Math.min(1, R.w + dt * 6);
    const w = R.w;

    // tronc : différence de rotation par rapport à la T-pose, en miroir
    for (const [j, b] of TRUNK) {
      const o = J[j], sb = R.B[b];
      if (!o || !sb || !R.restW[j]) continue;
      if (!useArms && (j === 'neck' || j === 'head' || j === 'chest')) continue; // la visée du jeu garde la tête
      sb.getWorldQuaternion(q1).multiply(q2.copy(R.restSrcQ[b]).invert());
      mirrorQ(q1);
      q1.multiply(R.restW[j]); // rotation monde voulue
      worldQ(c, o.parent, q3); // monde du parent
      q3.invert().multiply(q1);
      if (j === 'hips') { o.quaternion.slerp(q3, w * 0.9); }
      else o.quaternion.slerp(q3, w * 0.7);
    }
    // hauteur des hanches (rebond de la course, saut)
    const hy = R.B.Hips.getWorldPosition(v1).y;
    J.hips.position.y = R.rest.hips.p.y + (hy - R.restHipsY) * R.scale * w;

    // membres : on aligne la direction de chaque segment
    for (const [j, b, cb] of LIMBS) {
      if (UPPER[j] && !useArms) continue;
      const o = J[j], sb = R.B[b], sc = R.B[cb];
      if (!o || !sb || !sc || !R.childDir[j]) continue;
      sb.getWorldPosition(v1); sc.getWorldPosition(v2);
      v3.subVectors(v2, v1).normalize(); v3.x = -v3.x; // direction voulue (miroir)
      worldQ(c, o.parent, q3); // monde du parent
      q1.copy(q3).multiply(R.rest[j].q); // orientation de repos sous le parent actuel
      v2.copy(R.childDir[j]).applyQuaternion(q1); // direction de repos dans le monde
      q2.setFromUnitVectors(v2, v3).multiply(q1); // rotation monde voulue
      q3.invert().multiply(q2);
      o.quaternion.slerp(q3, w);
    }
  }

  const origBuild = CH.build, origAnimate = CH.animate;
  CH.build = function (skinId, opts) {
    const c = origBuild.call(CH, skinId, opts);
    if (YB.enabled) { try { c.rig = makeRig(c); } catch (e) { console.warn('Animations Mixamo :', e); c.rig = null; } }
    return c;
  };
  CH.animate = function (c, dt) {
    origAnimate.call(CH, c, dt);
    if (!c) return;
    if (!c.rig && YB.ready && YB.enabled && c.rig !== null && !c.rigTried) { c.rigTried = true; try { c.rig = makeRig(c); } catch (e) { c.rig = null; } }
    const R = c.rig;
    if (!R || !YB.enabled) return;
    const a = c.anim;
    // animations du jeu pour tout ce que le pack ne couvre pas (chute, planeur, nage, glissade, emotes…)
    const ok = (a.mode === 'ground' && !a.emote && !(a.crouch > 0.3)) || (a.emote && R.actions[a.emote]) || (a.climb && R.actions.climb) || (a.mode === 'swim' && R.actions.swim);
    R.active = false;
    if (!ok) { R.w = 0; return; }
    try { applyRig(c, R, dt); } catch (e) { console.warn('Animations Mixamo :', e); c.rig = null; }
  };
})();
