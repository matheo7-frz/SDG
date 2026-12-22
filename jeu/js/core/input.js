// ============================================================
//  Entrées clavier / souris  (ZQSD = codes physiques KeyW/A/S/D)
// ============================================================
(function () {
  const I = {
    keys: {},          // par e.code
    labels: {},        // par e.key (minuscule)
    pressed: {},       // fronts montants cette frame (code et 'k:'+label)
    mouse: { dx: 0, dy: 0, left: false, right: false, middle: false, leftPressed: false, rightPressed: false, leftReleased: false, rightReleased: false, wheel: 0, x: 0, y: 0 },
    locked: false,
    enabled: true,
    listeners: [],
    learned: {},       // nom affiché de chaque touche physique (selon le clavier)
    capture: null,     // fonction appelée quand on réassigne une touche
  };
  G.Input = I;

  const MOVE_CODES = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1 };

  I.isDown = (code) => !!I.keys[code];
  I.wasPressed = (code) => !!I.pressed[code];
  // Action liée à une lettre affichée (AZERTY) : on ignore si la touche est aussi une touche de déplacement
  I.labelPressed = (letter) => !!I.pressed['k:' + letter];
  I.labelDown = (letter) => !!I.labels[letter];

  I.forward = () => (I.down('forward') || I.keys.ArrowUp ? 1 : 0) - (I.down('back') || I.keys.ArrowDown ? 1 : 0);
  I.strafe = () => (I.down('right') || I.keys.ArrowRight ? 1 : 0) - (I.down('left') || I.keys.ArrowLeft ? 1 : 0);

  // ------------------------------------------------------------
  //  TOUCHES MODIFIABLES (SDG)
  //  Chaque action a une touche principale et une touche secondaire.
  //  Les codes sont « physiques » (e.code) : KeyW = Z sur AZERTY.
  // ------------------------------------------------------------
  I.ACTIONS = [
    // [id, nom affiché, groupe, touche 1, touche 2]
    ['forward', 'Avancer', 'Déplacement', 'KeyW', ''],
    ['back', 'Reculer', 'Déplacement', 'KeyS', ''],
    ['left', 'Gauche', 'Déplacement', 'KeyA', ''],
    ['right', 'Droite', 'Déplacement', 'KeyD', ''],
    ['jump', 'Sauter', 'Déplacement', 'Space', ''],
    ['sprint', 'Sprinter', 'Déplacement', 'ShiftLeft', 'ShiftRight'],
    ['crouch', 'S\'accroupir (bascule)', 'Déplacement', 'KeyC', ''],
    ['crouchHold', 'S\'accroupir (maintenir)', 'Déplacement', 'ControlLeft', ''],
    ['interact', 'Interagir / ramasser', 'Combat', 'KeyE', ''],
    ['reload', 'Recharger', 'Combat', 'KeyR', ''],
    ['pickaxe', 'Pioche', 'Combat', 'KeyF', ''],
    ['slot1', 'Emplacement 1', 'Combat', 'Digit1', 'Numpad1'],
    ['slot2', 'Emplacement 2', 'Combat', 'Digit2', 'Numpad2'],
    ['slot3', 'Emplacement 3', 'Combat', 'Digit3', 'Numpad3'],
    ['slot4', 'Emplacement 4', 'Combat', 'Digit4', 'Numpad4'],
    ['slot5', 'Emplacement 5', 'Combat', 'Digit5', 'Numpad5'],
    ['drop', 'Lâcher l\'objet', 'Combat', 'KeyX', ''],
    ['buildToggle', 'Mode construction', 'Construction', 'KeyQ', ''],
    ['wall', 'Mur', 'Construction', 'F1', ''],
    ['floor', 'Sol', 'Construction', 'F2', ''],
    ['ramp', 'Escalier / rampe', 'Construction', 'F3', ''],
    ['roof', 'Toit', 'Construction', 'F4', ''],
    ['material', 'Changer de matériau', 'Construction', 'Mouse2', ''],
    ['edit', 'Modifier (édition)', 'Construction', 'KeyG', ''],
    ['editReset', 'Réinitialiser l\'édition', 'Construction', 'Mouse2', ''],
    ['ping', 'Marqueur', 'Communication', 'KeyV', 'Mouse1'],
    ['emote', 'Roue des emotes', 'Communication', 'KeyB', ''],
    ['spray', 'Tag (graffiti)', 'Communication', 'KeyT', ''],
    ['map', 'Carte', 'Interface', 'KeyM', ''],
    ['inventory', 'Inventaire', 'Interface', 'Tab', ''],
    ['augment', 'Augmentations', 'Interface', 'KeyU', ''],
    ['horn', 'Klaxon (véhicule)', 'Véhicules', 'KeyH', ''],
    ['radio', 'Radio (véhicule)', 'Véhicules', 'KeyR', ''],
    ['freecam', 'Caméra libre', 'Interface', 'KeyP', ''],
    ['creative', 'Catalogue (mode créatif)', 'Interface', 'KeyN', ''],
  ];
  I.defaultBinds = () => { const b = {}; for (const a of I.ACTIONS) b[a[0]] = [a[3], a[4]]; return b; };
  I.binds = I.defaultBinds();
  I.loadBinds = function (saved) {
    I.binds = I.defaultBinds();
    if (saved) for (const k in saved) if (I.binds[k] && Array.isArray(saved[k])) I.binds[k] = [saved[k][0] || '', saved[k][1] || ''];
  };
  // « Mouse2 » (clic droit) sert déjà à viser : ces deux actions ne le prennent qu'en mode construction/édition
  I.down = (act) => { const b = I.binds[act]; return !!b && (!!(b[0] && I.keys[b[0]]) || !!(b[1] && I.keys[b[1]])); };
  I.hit = (act) => { const b = I.binds[act]; return !!b && (!!(b[0] && I.pressed[b[0]]) || !!(b[1] && I.pressed[b[1]])); };
  I.codeIs = (act, code) => { const b = I.binds[act]; return !!b && (b[0] === code || b[1] === code); };
  const NICE = { Space: 'Espace', ShiftLeft: 'Maj G', ShiftRight: 'Maj D', ControlLeft: 'Ctrl G', ControlRight: 'Ctrl D', AltLeft: 'Alt', Tab: 'Tab', Escape: 'Échap', Enter: 'Entrée', Backspace: 'Retour', CapsLock: 'Verr. maj', Mouse0: 'Clic G', Mouse1: 'Clic molette', Mouse2: 'Clic D', Mouse3: 'Souris 4', Mouse4: 'Souris 5', WheelUp: 'Molette ↑', WheelDown: 'Molette ↓', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  I.keyName = function (code) {
    if (!code) return '—';
    if (NICE[code]) return NICE[code];
    if (I.learned[code]) return I.learned[code];
    if (I.layout && I.layout.get(code)) return I.layout.get(code).toUpperCase();
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'Pavé ' + code.slice(6);
    return code;
  };
  I.actName = (act) => I.keyName((I.binds[act] || [])[0] || (I.binds[act] || [])[1]);
  // nom réel des touches selon le clavier (AZERTY / QWERTY) quand le navigateur le permet
  try { if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then((m) => { I.layout = m; }).catch(() => {}); } catch (e) {}

  I.onKey = (fn) => I.listeners.push(fn);

  window.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    if (e.key && e.key.length === 1) I.learned[e.code] = e.key.toUpperCase();
    if (I.capture) { e.preventDefault(); e.stopPropagation(); I.capture(e.code); return; }
    if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('F') && e.code.length <= 3 || e.code === 'AltLeft') {
      if (!(e.code === 'F5' || e.code === 'F12' || e.code === 'F11')) e.preventDefault();
    }
    if (e.ctrlKey && (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'KeyD')) e.preventDefault();
    if (!I.keys[e.code]) {
      I.pressed[e.code] = true;
      if (!MOVE_CODES[e.code]) I.pressed['k:' + k] = true;
    }
    I.keys[e.code] = true;
    if (!MOVE_CODES[e.code]) I.labels[k] = true;
    for (const fn of I.listeners) fn(e, true);
  });
  window.addEventListener('keyup', (e) => {
    const k = (e.key || '').toLowerCase();
    I.keys[e.code] = false;
    I.labels[k] = false;
    for (const fn of I.listeners) fn(e, false);
  });
  window.addEventListener('blur', () => { I.keys = {}; I.labels = {}; I.mouse.left = I.mouse.right = false; });

  window.addEventListener('mousemove', (e) => {
    I.mouse.x = e.clientX; I.mouse.y = e.clientY;
    if (I.locked) {
      // limite les sauts parasites de certains navigateurs
      const mx = U_clamp(e.movementX, -250, 250), my = U_clamp(e.movementY, -250, 250);
      I.mouse.dx += mx; I.mouse.dy += my;
    }
  });
  function U_clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) { I.mouse.left = true; I.mouse.leftPressed = true; }
    if (e.button === 2) { I.mouse.right = true; I.mouse.rightPressed = true; }
    if (e.button === 1) { I.mouse.middle = true; I.mouse.middlePressed = true; e.preventDefault(); }
    // boutons de souris utilisables comme touches (molette = Mouse1, boutons latéraux = Mouse3/Mouse4)
    const mc = 'Mouse' + e.button;
    if (e.button >= 1) { if (!I.keys[mc]) I.pressed[mc] = true; I.keys[mc] = true; if (I.capture) { e.preventDefault(); I.capture(mc); } }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) { I.mouse.left = false; I.mouse.leftReleased = true; }
    if (e.button === 2) { I.mouse.right = false; I.mouse.rightReleased = true; }
    if (e.button === 1) I.mouse.middle = false;
    if (e.button >= 1) I.keys['Mouse' + e.button] = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => { I.mouse.wheel += Math.sign(e.deltaY); const wc = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'; if (e.deltaY) { I.pressed[wc] = true; if (I.capture) I.capture(wc); } }, { passive: true });

  document.addEventListener('pointerlockchange', () => {
    I.locked = document.pointerLockElement != null;
    if (G.Game && G.Game.onPointerLockChange) G.Game.onPointerLockChange(I.locked);
  });

  I.requestLock = () => {
    const c = document.getElementById('game-canvas');
    if (c && !I.locked) {
      try {
        const p = c.requestPointerLock({ unadjustedMovement: false });
        if (p && p.catch) p.catch(() => { try { const q = c.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) {} });
      } catch (e) { try { c.requestPointerLock(); } catch (e2) {} }
    }
  };
  // en partie : n'importe quelle touche ou clic reprend la souris, sans message à cliquer
  const relock = (e) => {
    if (I.locked || !G.Game || (G.Game.state !== 'playing' && G.Game.state !== 'warmup')) return;
    if (G.HUD && (G.HUD.paused || G.HUD.fullMapOpen || G.HUD.invOpen)) return;
    if (e && e.code === 'Escape') return;
    if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    I.requestLock();
  };
  window.addEventListener('keydown', relock, true);
  window.addEventListener('mousedown', relock, true);
  I.exitLock = () => { if (document.pointerLockElement) document.exitPointerLock(); };

  // Appelé à la fin de chaque frame
  I.endFrame = () => {
    I.pressed = {};
    I.mouse.dx = 0; I.mouse.dy = 0; I.mouse.wheel = 0;
    I.mouse.leftPressed = I.mouse.rightPressed = I.mouse.middlePressed = false;
    I.mouse.leftReleased = I.mouse.rightReleased = false;
  };
})();
