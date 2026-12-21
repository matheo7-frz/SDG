// ============================================================
//  Sauvegarde locale : paramètres, profil, casier, stats, défis
// ============================================================
(function () {
  const KEY = 'sdg_br_v1';
  const OLD_KEY = 'fortnite10h_abonne_v1'; // reprise de l'ancienne progression
  const S = {};
  G.Store = S;

  const DEFAULT = () => ({
    name: 'Joueur',
    settings: {
      sens: 1.0, adsSens: 0.7, scopeSens: 0.5, invertY: false, fov: 80,
      volMaster: 0.8, volMusic: 0.5, volSfx: 0.85, volAmbience: 0.6,
      quality: 2,           // 0 bas, 1 moyen, 2 élevé, 3 épique
      viewDist: 2,          // 0..3
      difficulty: 1,        // 0 facile, 1 normal, 2 difficile, 3 pro
      bots: 49,
      mode: 'solo',         // 'solo' | 'duo' | 'squad' | 'rumble' | 'playground'
      ranked: false,        // partie classée (solo / duo / section)
      zeroBuild: false,     // mode Zéro construction (surbouclier, pas de construction)
      showFps: false, autoPickup: true, damageNumbers: true, builderPro: false, showTips: true, dynRes: true, bloom: true, soundViz: false,
      // --- jouabilité SDG ---
      binds: null,              // touches personnalisées (null = touches par défaut)
      turboBuild: true,         // maintenir le clic pour construire en continu
      turboDelay: 0.12,         // délai entre deux pièces en construction turbo
      turboEdit: true,          // maintenir le clic et glisser pour sélectionner plusieurs cases
      editMode: 'unappui',      // 'unappui' : 1 appui + clic, relâcher = validé ; 'classique' ; 'maintien'
      simpleEdit: false,        // maintenir la touche d'édition, relâcher pour valider
      easyEdit: false,          // portée plus grande et visée plus tolérante en édition
      editConfirmRelease: false,// valider l'édition en relâchant le clic
      editFromBuild: true,      // la touche d'édition marche aussi en mode construction
      resetBuildChoice: false,  // toujours revenir au mur en entrant en construction
      autoMaterial: true,       // passer au matériau suivant quand il n'y en a plus
      autoSprint: false,        // sprinter par défaut (Maj = marcher)
      adsToggle: false,         // clic droit = basculer la visée
      buildSens: 1.0, editSens: 1.0,
      crosshair: 'blanc',
      showKeyHints: true,
      customSounds: true,       // pack de sons perso (sons/pack_perso.js)
    },
    level: 1, xp: 0, totalXp: 0, stars: 0, vbucks: 1500,
    unlocked: ['skin_recrue', 'skin_recrue2', 'skin_recrue3', 'skin_recrue4', 'back_none', 'pick_default', 'glider_default', 'trail_none', 'emote_danse', 'emote_salut', 'emote_house', 'wrap_none', 'spray_gg', 'spray_smiley'],
    equipped: { spray: 'spray_gg', skin: 'skin_recrue', back: 'back_none', pickaxe: 'pick_default', glider: 'glider_default', trail: 'trail_none', wrap: 'wrap_none', emotes: ['emote_danse', 'emote_salut', 'emote_house', null, null, null] },
    stats: { matches: 0, wins: 0, kills: 0, top10: 0, top25: 0, damage: 0, deaths: 0, bestKills: 0, playTime: 0, chests: 0, mats: 0, builds: 0 },
    challenges: null, // généré au premier lancement
    rank: { pts: 0, best: 0, matches: 0 },
    seenNew: [],
  });

  S.data = null;
  S.load = function () {
    let d = null;
    try { const raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY); if (raw) d = JSON.parse(raw); } catch (e) { d = null; }
    const def = DEFAULT();
    if (!d) d = def;
    // fusion avec les valeurs par défaut (nouvelles clés)
    for (const k in def) if (d[k] === undefined) d[k] = def[k];
    for (const k in def.settings) if (d.settings[k] === undefined) d.settings[k] = def.settings[k];
    for (const k in def.stats) if (d.stats[k] === undefined) d.stats[k] = def.stats[k];
    for (const k in def.equipped) if (d.equipped[k] === undefined) d.equipped[k] = def.equipped[k];
    for (const u of def.unlocked) if (d.unlocked.indexOf(u) < 0) d.unlocked.push(u);
    // la Danse House arrive dans la roue des emotes si une place est libre
    if (d.equipped.emotes && d.equipped.emotes.indexOf('emote_house') < 0) { const k = d.equipped.emotes.indexOf(null); if (k >= 0) d.equipped.emotes[k] = 'emote_house'; }
    S.data = d;
    return d;
  };
  S.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch (e) { /* stockage indisponible */ }
  };
  S.reset = function () { S.data = DEFAULT(); S.save(); };
  S.settings = () => S.data.settings;

  S.XP_PER_LEVEL = 1000;
  // Ajoute de l'XP, renvoie la liste des niveaux gagnés
  S.addXp = function (n) {
    const d = S.data;
    const gained = [];
    d.xp += n; d.totalXp += n;
    while (d.xp >= S.XP_PER_LEVEL) {
      d.xp -= S.XP_PER_LEVEL;
      d.level++;
      d.vbucks = (d.vbucks || 0) + 100; // 100 SDG-Coins par niveau
      gained.push(d.level);
    }
    return gained;
  };
  S.isUnlocked = (id) => { const it = G.Cosmetics && G.Cosmetics.items[id]; if (it && it.styleOf) id = it.styleOf; return S.data.unlocked.indexOf(id) >= 0; };
  S.unlock = (id) => { if (!S.isUnlocked(id)) { S.data.unlocked.push(id); return true; } return false; };
})();
