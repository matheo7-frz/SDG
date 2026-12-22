// ============================================================
//  SDG EN LIGNE — fait par math_0235
//  Compte Discord, amis, groupe, parties publiques, multijoueur.
//  Serveur : Supabase (fonction sdg-login + canaux en temps réel).
// ============================================================
(function () {
  const CFG = {
    url: 'https://ctlpisttwjiyfygfsiqm.supabase.co',
    key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN0bHBpc3R0d2ppeWZ5Z2ZzaXFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NjkxMTksImV4cCI6MjExMzM0NTExOX0.75E7LUkyDf1t_QhwUlLbhdq8PO_pVGdL41mFwWG2IOA',
    fn: 'https://ctlpisttwjiyfygfsiqm.supabase.co/functions/v1/sdg-login',
  };
  const U = G.U;
  const N = G.Net = {
    cfg: CFG, profile: null, friends: [], online: {}, party: null, invites: [],
    remotes: new Map(), match: null, status: 'menu', queue: null, lastError: '', blocked: [], muted: new Set(),
  };
  try { (JSON.parse(localStorage.getItem('sdg_muted') || '[]') || []).forEach((id) => N.muted.add(id)); } catch (e) {}
  const params = new URLSearchParams(location.search);
  // mode test local : deux onglets du même navigateur se parlent sans serveur (?net=local&id=111111&pseudo=Test)
  N.local = params.get('net') === 'local';

  // ---------- compte ----------
  N.token = function () {
    if (N.local) return 'local';
    try { const a = JSON.parse(localStorage.getItem('sdg_discord') || 'null'); if (a && a.token && a.exp > Date.now()) return a.token; } catch (e) {}
    return null;
  };
  N.loggedIn = () => !!N.profile;
  N.me = () => (N.profile ? N.profile.discord_id : null);
  N.listeners = [];
  N.on = (f) => N.listeners.push(f);
  N.emit = () => { for (const f of N.listeners) { try { f(); } catch (e) { console.warn(e); } } };

  N.api = async function (action, body) {
    if (N.local) return N.localApi(action, body || {});
    const t = N.token();
    if (!t) throw new Error('Connecte-toi avec Discord dans SDG Launcher');
    const r = await fetch(CFG.fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.key, Authorization: 'Bearer ' + CFG.key }, body: JSON.stringify(Object.assign({ discord_token: t, action }, body || {})) });
    const j = await r.json().catch(() => ({}));
    if (j.relogin) { try { localStorage.removeItem('sdg_discord'); } catch (e) {} N.profile = null; N.emit(); }
    if (!r.ok) throw new Error(j.error || 'Erreur serveur');
    return j;
  };

  N.init = async function () {
    if (!N.token()) { N.emit(); return; }
    try {
      const r = await N.api('me');
      N.profile = r.profile; N.friends = r.friends || []; N.blocked = r.blocked || [];
      N.connect();
      N.pushStats();
    } catch (e) { N.lastError = e.message; console.warn('SDG en ligne :', e.message); }
    N.emit();
  };
  N.refreshFriends = async function () { try { const r = await N.api('friends'); N.friends = r.friends || []; N.blocked = r.blocked || []; N.emit(); } catch (e) {} };
  // bloquer (serveur : plus de demandes possibles) et sourdine (sur ce PC : plus de notifications de cette personne)
  N.isBlocked = (id) => N.blocked.some((b) => b.discord_id === id);
  N.isIgnored = (id) => N.isBlocked(id) || N.muted.has(id);
  N.block = async function (id) { await N.api('block', { id }); N.invites = N.invites.filter((i) => i.leader !== id); await N.refreshFriends(); };
  N.unblock = async function (id) { await N.api('unblock', { id }); await N.refreshFriends(); };
  N.toggleMute = function (id) { if (N.muted.has(id)) N.muted.delete(id); else N.muted.add(id); try { localStorage.setItem('sdg_muted', JSON.stringify([...N.muted])); } catch (e) {} N.emit(); };
  N.requestJoin = function (id) { N.sendTo(id, { type: 'joinreq' }); N.notify('Demande envoyée pour rejoindre son groupe'); };
  N.pushStats = function () {
    if (!N.profile) return;
    const d = G.Store.data;
    N.api('stats', { level: d.level, wins: d.stats.wins, kills: d.stats.kills, skin: d.equipped.skin }).catch(() => {});
  };
  N.loginUrl = () => '../index.html?login=1';
  // connexion Discord dans une petite fenêtre, sans quitter le jeu
  N.login = function () {
    const redirect = new URL('../index.html', location.href).href;
    const url = 'https://discord.com/oauth2/authorize?client_id=1584221830154293361&response_type=token&scope=identify&redirect_uri=' + encodeURIComponent(redirect);
    const w = window.open(url, 'sdg-discord', 'width=520,height=820');
    if (!w && !(window.chrome && window.chrome.webview)) { G.Store.save(); location.href = N.loginUrl(); }
  };
  N.gotToken = function (token, expiresIn) {
    try { localStorage.setItem('sdg_discord', JSON.stringify({ token, exp: Date.now() + (Number(expiresIn) || 604800) * 1000 - 60000 })); } catch (e) {}
    N.init();
  };
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.sdgDiscord) N.gotToken(e.data.sdgDiscord.token, e.data.sdgDiscord.expiresIn); });
  if (window.chrome && window.chrome.webview) window.chrome.webview.addEventListener('message', (e) => { const m = e.data || {}; if (m.type === 'discord' && m.token) N.gotToken(m.token, m.expiresIn); });

  // ---------- temps réel ----------
  function channel(name, opts) {
    if (N.local) return N.localChannel(name, opts);
    return N.rt.channel(name, opts ? { config: opts } : undefined);
  }
  N.connect = function () {
    if (!N.local) {
      if (!window.supabase) { console.warn('supabase.js manquant'); return; }
      N.rt = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, realtime: { params: { eventsPerSecond: 30 } } });
    }
    const me = N.me();
    N.onlineCh = channel('sdg-online', { presence: { key: me } });
    N.onlineCh.on('presence', { event: 'sync' }, () => {
      const st = N.onlineCh.presenceState(); N.online = {};
      for (const k in st) N.online[k] = st[k][st[k].length - 1];
      N.emit();
    });
    N.onlineCh.subscribe((s) => { if (s === 'SUBSCRIBED') N.track(); });
    N.inbox = channel('sdg-u-' + me);
    N.inbox.on('broadcast', { event: 'm' }, ({ payload }) => N.onInbox(payload));
    N.inbox.subscribe();
  };
  N.track = function () {
    if (!N.onlineCh || !N.profile) return;
    N.onlineCh.track({ id: N.me(), pseudo: N.profile.pseudo, avatar: N.profile.avatar_url, status: N.status, party: N.party ? N.party.leader : null, size: N.partySize(), t: Date.now() });
  };
  N.setStatus = function (s) { if (N.status !== s) { N.status = s; N.track(); } };
  // message direct à un joueur (sa boîte de réception)
  N.sendTo = function (id, payload) {
    if (!N.profile) return;
    payload.from = N.me(); payload.pseudo = N.profile.pseudo; payload.avatar = N.profile.avatar_url;
    const ch = channel('sdg-u-' + id);
    ch.subscribe((s) => { if (s === 'SUBSCRIBED') { ch.send({ type: 'broadcast', event: 'm', payload }); setTimeout(() => N.removeChannel(ch), 2000); } });
  };
  N.removeChannel = function (ch) { try { if (N.local) ch.unsubscribe(); else N.rt.removeChannel(ch); } catch (e) {} };

  N.onInbox = function (p) {
    if (!p || p.from === N.me()) return;
    if (N.isIgnored(p.from) && p.type !== 'kick') return; // bloqué ou en sourdine
    if (p.type === 'friend') {
      N.refreshFriends();
      if (p.accepted) N.notify('👥 ' + p.pseudo + ' a accepté ta demande d\'ami');
      else N.pop({ kind: 'friend', from: p.from, pseudo: p.pseudo, avatar: p.avatar });
    } else if (p.type === 'invite') {
      if (N.party && N.party.leader === p.leader) return;
      N.invites = N.invites.filter((i) => i.leader !== p.leader);
      N.invites.push({ leader: p.leader, pseudo: p.pseudo, t: Date.now() });
      N.pop({ kind: 'invite', from: p.from, pseudo: p.pseudo, avatar: p.avatar, leader: p.leader });
      N.emit();
    } else if (p.type === 'joinreq') {
      N.pop({ kind: 'join', from: p.from, pseudo: p.pseudo, avatar: p.avatar });
    } else if (p.type === 'kick' && N.party && N.party.leader === p.from) { N.leaveParty(); N.notify('Tu as été retiré du groupe'); }
  };
  // grosse notification en haut de l'écran (menu ET en partie)
  N.pop = function (o) {
    if (!G.Audio.playCustom('friend_request')) G.Audio.play('card');
    if (G.Menu && G.Menu.netPop) G.Menu.netPop(o);
  };
  N.notify = function (txt, invite) {
    if (G.HUD && G.Game && G.Game.state !== 'menu') G.HUD.notify(txt, 3);
    if (G.Menu && G.Menu.netToast) G.Menu.netToast(txt, invite);
  };

  // ---------- amis ----------
  N.addFriend = async function (pseudo) {
    const r = await N.api('add', { pseudo });
    if (r.to) N.sendTo(r.to, { type: 'friend', accepted: !!r.accepted });
    await N.refreshFriends();
    return r;
  };
  N.acceptFriend = async function (fid) { const r = await N.api('accept', { fid }); if (r.to) N.sendTo(r.to, { type: 'friend', accepted: true }); await N.refreshFriends(); };
  N.removeFriend = async function (fid) { await N.api('remove', { fid }); await N.refreshFriends(); };
  N.setPseudo = async function (pseudo) { const r = await N.api('set_pseudo', { pseudo }); N.profile.pseudo = r.pseudo; N.track(); N.emit(); };
  N.statusOf = function (id) { const o = N.online[id]; return o ? o.status : 'hors ligne'; };

  // ---------- groupe (jusqu'à 4) ----------
  N.partySize = () => (N.party ? Math.max(1, N.party.members.length) : 1);
  N.isLeader = () => !N.party || N.party.leader === N.me();
  N.inviteFriend = function (id) {
    if (!N.profile) return;
    if (!N.party) N.joinParty(N.me());
    if (N.partySize() >= 4) { N.notify('Le groupe est plein (4 joueurs)'); return; }
    N.sendTo(id, { type: 'invite', leader: N.party.leader });
    N.notify('Invitation envoyée');
  };
  N.acceptInvite = function (leader) { N.invites = N.invites.filter((i) => i.leader !== leader); N.joinParty(leader); };
  N.declineInvite = function (leader) { N.invites = N.invites.filter((i) => i.leader !== leader); N.emit(); };
  N.joinParty = function (leader) {
    if (!N.profile) return;
    N.leaveParty(true);
    const me = N.me();
    N.party = { leader, members: [], joinedAt: Date.now() };
    const ch = N.partyCh = channel('sdg-p-' + leader, { presence: { key: me }, broadcast: { self: true } });
    ch.on('presence', { event: 'sync' }, () => {
      if (!N.party) return;
      const st = ch.presenceState();
      N.party.members = Object.keys(st).map((k) => st[k][st[k].length - 1]).sort((a, b) => (a.id === leader ? -1 : b.id === leader ? 1 : a.t - b.t)).slice(0, 4);
      // le chef est parti : on dissout le groupe
      if (leader !== me && Date.now() - N.party.joinedAt > 6000 && !N.party.members.some((m) => m.id === leader)) { N.leaveParty(); N.notify('Le chef a quitté le groupe'); return; }
      N.track(); N.emit();
    });
    ch.on('broadcast', { event: 'start' }, ({ payload }) => N.onStart(payload));
    ch.on('broadcast', { event: 'emote' }, ({ payload }) => { if (payload && payload.from !== me && G.Menu.onMateEmote) G.Menu.onMateEmote(payload.from, payload.emote); });
    N.ready = false;
    ch.subscribe((s) => { if (s === 'SUBSCRIBED') N.trackParty(); });
    N.emit();
  };
  N.trackParty = function () {
    if (!N.partyCh || !N.profile) return;
    N.partyCh.track({ id: N.me(), pseudo: N.profile.pseudo, avatar: N.profile.avatar_url, skin: G.Store.data.equipped.skin, ready: !!N.ready, t: N.partyT || (N.partyT = Date.now()) });
  };
  N.setReady = function (b) { N.ready = !!b; N.trackParty(); N.emit(); };
  N.lobbyEmote = function (emote) { if (N.partyCh) N.partyCh.send({ type: 'broadcast', event: 'emote', payload: { from: N.me(), emote } }); };
  N.leaveParty = function (silent) {
    N.partyT = 0; N.ready = false;
    if (N.partyCh) { try { N.partyCh.untrack(); } catch (e) {} N.removeChannel(N.partyCh); }
    N.partyCh = null; N.party = null;
    if (!silent) { N.track(); N.emit(); }
  };
  N.kick = function (id) { if (N.isLeader()) N.sendTo(id, { type: 'kick' }); };

  // ---------- lancement d'une partie ----------
  // le chef du groupe (ou l'hôte d'une partie publique) envoie la même graine à tout le monde
  N.startGroupMatch = function () {
    if (!N.party || !N.isLeader() || N.partySize() < 2) return false;
    if (G.Menu && G.Menu.enforcePartyMode) G.Menu.enforcePartyMode();
    const S = G.Store.data.settings;
    const payload = { matchId: N.me() + '-' + Date.now().toString(36), seed: (Math.random() * 2147483647) | 0, at: Date.now() + 2500, peers: N.party.members.map((m) => ({ id: m.id, pseudo: m.pseudo, skin: m.skin })), zb: !!S.zeroBuild, host: N.me(), mode: S.mode, party: true, bots: N.botsFor(S.mode, N.partySize()), diff: S.difficulty };
    N.partyCh.send({ type: 'broadcast', event: 'start', payload });
    return true;
  };
  // nombre de bots : on remplit la partie comme en solo (pas de bots en créatif / terrain de jeu)
  N.botsFor = (mode, humans) => (mode === 'creative' || mode === 'playground') ? 0 : mode === 'rumble' ? Math.max(0, 32 - humans) : Math.max(0, (G.Store.data.settings.bots + 1) - humans);
  N.onStart = function (p) {
    if (!p || !p.peers || !p.peers.some((m) => m.id === N.me())) return;
    if (G.Game.state !== 'menu') return;
    G.Match.multi = { id: p.matchId, seed: p.seed, peers: p.peers.filter((m) => m.id !== N.me()), zb: p.zb, public: !!p.public, host: p.host || p.peers[0].id, mode: p.mode || 'solo', party: !!p.party, bots: p.bots || 0, diff: p.diff == null ? 1 : p.diff };
    if (G.Menu && G.Menu.netStarting) G.Menu.netStarting(p);
    setTimeout(() => { if (G.Game.state === 'menu') G.Match.start(); }, Math.max(200, p.at - Date.now()));
  };

  // ---------- parties publiques (avec des inconnus) ----------
  const QUEUE_MAX = 16, QUEUE_WAIT = 9000;
  N.joinQueue = function () {
    if (!N.profile || N.queue) return;
    const me = N.me();
    const ch = channel('sdg-file-solo', { presence: { key: me }, broadcast: { self: true } });
    N.queue = { ch, since: Date.now(), players: [] };
    ch.on('presence', { event: 'sync' }, () => {
      if (!N.queue) return;
      const st = ch.presenceState();
      N.queue.players = Object.keys(st).map((k) => st[k][st[k].length - 1]).sort((a, b) => a.t - b.t);
      N.emit();
    });
    ch.on('broadcast', { event: 'start' }, ({ payload }) => { if (payload.peers.some((m) => m.id === me)) { N.leaveQueue(); N.onStart(payload); } });
    ch.subscribe((s) => { if (s === 'SUBSCRIBED') ch.track({ id: me, pseudo: N.profile.pseudo, skin: G.Store.data.equipped.skin, t: Date.now() }); });
    // le premier arrivé lance la partie quand il y a assez de monde (ou après l'attente)
    N.queue.timer = setInterval(() => {
      const q = N.queue; if (!q) return;
      const pl = q.players.slice(0, QUEUE_MAX);
      if (!pl.length || pl[0].id !== me) return;
      const waited = Date.now() - pl[0].t;
      if (pl.length >= QUEUE_MAX || (pl.length >= 2 && waited > QUEUE_WAIT)) {
        const S = G.Store.data.settings;
        q.ch.send({ type: 'broadcast', event: 'start', payload: { matchId: 'pub-' + me + '-' + Date.now().toString(36), seed: (Math.random() * 2147483647) | 0, at: Date.now() + 3000, peers: pl.map((m) => ({ id: m.id, pseudo: m.pseudo, skin: m.skin })), zb: !!S.zeroBuild, public: true, host: me, mode: 'solo', party: false, bots: N.botsFor('solo', pl.length), diff: S.difficulty } });
      } else if (pl.length < 2 && Date.now() - q.since > QUEUE_WAIT) {
        // personne d'autre : partie normale avec des bots
        N.leaveQueue(); if (N.onQueueAlone) N.onQueueAlone();
      }
    }, 1000);
    N.setStatus('file');
    N.emit();
  };
  N.leaveQueue = function () {
    if (!N.queue) return;
    clearInterval(N.queue.timer);
    try { N.queue.ch.untrack(); } catch (e) {}
    N.removeChannel(N.queue.ch);
    N.queue = null;
    N.setStatus('menu');
    N.emit();
  };

  // ============================================================
  //  EN PARTIE : les autres joueurs
  // ============================================================
  class RemoteActor extends G.Actor {
    constructor(info) {
      super({ name: info.pseudo || 'Joueur', cos: { skin: info.skin || 'skin_recrue' } });
      this.isBot = false; this.isRemote = true;
      this.netId = info.id;
      this.ai = { tick: Math.random() };
      this.net = null; this.heldNet = '';
      this.char.root.visible = false;
    }
    update(dt) {
      if (this.dead) return;
      const n = this.net;
      if (!n) return;
      // interpolation douce vers la dernière position reçue (+ petite anticipation)
      const lead = Math.min(0.15, (performance.now() - n.rt) / 1000);
      const tx = n.p[0] + n.v[0] * lead, ty = n.p[1] + n.v[1] * lead, tz = n.p[2] + n.v[2] * lead;
      const far = Math.abs(tx - this.pos.x) + Math.abs(tz - this.pos.z) > 12;
      const k = far ? 1 : 1 - Math.exp(-14 * dt);
      this.pos.x += (tx - this.pos.x) * k; this.pos.y += (ty - this.pos.y) * k; this.pos.z += (tz - this.pos.z) * k;
      this.vel.set(n.v[0], n.v[1], n.v[2]);
      this.yaw += U.angleDiff(this.yaw, n.y) * (1 - Math.exp(-16 * dt));
      this.pitch = n.pi;
      this.state = n.st; this.crouching = !!n.c; this.health = n.h; this.shield = n.s;
      this.buildMode = !!n.b;
      const a = this.char.anim;
      const hs = Math.hypot(n.v[0], n.v[2]);
      a.speed = hs; a.grounded = n.gr; a.vy = n.v[1]; a.pitch = n.pi;
      a.crouch = U.damp(a.crouch || 0, n.c ? 1 : 0, 12, dt);
      a.sprint = U.damp(a.sprint || 0, hs > 6.5 ? 1 : 0, 8, dt);
      a.aim = U.damp(a.aim || 0, n.ai ? 1 : 0, 14, dt);
      if (hs > 0.3) a.moveAng = U.angleDiff(Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)), Math.atan2(-n.v[0], -n.v[2])) * -1;
      a.mode = n.am || 'ground'; a.climb = n.cl ? 1 : 0;
      const etaitATerre = this.downed;
      this.downed = n.am === 'down';
      if (this.downed && !etaitATerre && G.HUD) G.HUD.killFeed([null, this.name, 'est à terre'], false, false);
      if (n.st === 'glide' && !this.glider) this.setGlider(true);
      if (n.st !== 'glide' && this.glider) this.setGlider(false);
      // arme en main
      const held = n.b ? 'build' : (n.w || '');
      if (held !== this.heldNet) {
        this.heldNet = held;
        this.slots[0] = n.w && I.def(n.w) ? I.make(n.w, n.r) : null;
        this.sel = this.slots[0] && !n.b ? 0 : -1;
        this.refreshHeld();
      }
      // emote : on la rejoue tant que l'autre joueur danse (même si l'animation se termine chez nous)
      if (n.e && (this.emoteId !== n.e || !a.emote)) { a.emote = n.e; a.emoteT = 0; this.emoteId = n.e; this.refreshHeld(); }
      else if (!n.e && this.emoteId) { a.emote = null; this.emoteId = null; this.refreshHeld(); }
      // véhicule : la même voiture bouge chez nous et le joueur est assis dedans
      const X = G.Extras, kt = X && n.vk != null && n.vk >= 0 ? X.karts[n.vk] : null;
      if (kt && !kt.dead && (!kt.driver || kt.driver === this)) {
        const k = kt;
        if (this.vehicle !== k) { if (this.vehicle) this.leaveNetVehicle(); k.driver = this; this.vehicle = k; this.netVeh = true; }
        const kl = 1 - Math.exp(-14 * dt);
        if (Math.abs(n.kp[0] - k.pos.x) + Math.abs(n.kp[2] - k.pos.z) > 15) k.pos.set(n.kp[0], n.kp[1], n.kp[2]);
        else { k.pos.x += (n.kp[0] - k.pos.x) * kl; k.pos.y += (n.kp[1] - k.pos.y) * kl; k.pos.z += (n.kp[2] - k.pos.z) * kl; }
        k.yaw += U.angleDiff(k.yaw, n.ky) * kl; k.speed = n.kv || 0;
        if (n.kr) { k.pitch = n.kr[0]; k.roll = n.kr[1]; }
        if (k.sync) k.sync();
        const lx = k.seat ? k.seat[0] : 0.4, lz = k.seat ? k.seat[2] : -0.2, c = Math.cos(k.yaw), sn = Math.sin(k.yaw);
        this.pos.set(k.pos.x + c * lx + sn * lz, k.pos.y + (k.seat ? k.seat[1] + 0.45 : 0.45), k.pos.z - sn * lx + c * lz);
        this.yaw = k.yaw + Math.PI;
        a.mode = k.isTurret ? 'ground' : 'sit'; a.speed = 0;
      } else if (this.netVeh) this.leaveNetVehicle();
    }
    leaveNetVehicle() { const k = this.vehicle; if (k && k.driver === this) k.driver = null; this.vehicle = null; this.netVeh = false; this.char.anim.mode = 'ground'; }
  }
  N.RemoteActor = RemoteActor;
  const I = G.Items;
  N.remoteList = () => Array.from(N.remotes.values());
  N.remoteById = (id) => N.remotes.get(id) || null;

  // appelé au début d'une partie multijoueur (depuis Match.start)
  N.matchStart = function (multi) {
    N.matchEnd(true);
    N.match = { id: multi.id, t0: performance.now(), sendT: 0, lastSent: null, host: multi.host, botT: 0, infoT: 0 };
    for (const p of multi.peers) {
      const r = new RemoteActor(p);
      r.reset();
      r.state = 'lobby'; r.inLobby = true; r.invulnerable = true;
      N.remotes.set(p.id, r);
    }
    N.matchCh = channel('sdg-m-' + multi.id, { broadcast: { self: false } });
    N.matchCh.on('broadcast', { event: 'g' }, ({ payload }) => N.onGame(payload));
    N.matchCh.subscribe();
    N.setStatus(multi.public ? 'partie publique' : 'en partie');
    return N.remoteList();
  };
  N.matchEnd = function (silent) {
    if (N.matchCh) { if (!silent) N.mSend({ t: 'bye' }); const ch = N.matchCh; setTimeout(() => N.removeChannel(ch), 300); }
    N.matchCh = null; N.match = null;
    for (const r of N.remotes.values()) {
      G.Char.dispose(r.char);
      const i = G.Combat.actors.indexOf(r); if (i >= 0) G.Combat.actors.splice(i, 1);
    }
    N.remotes.clear();
    if (G.Match) G.Match.multi = null;
    if (!silent) N.setStatus('menu');
  };
  N.isHost = () => !!(N.match && N.match.host === N.me());
  N.botIdx = (b) => G.Match.bots.indexOf(b);
  N.netIdOf = (a) => !a ? null : a.isPlayer ? N.me() : a.isRemote ? a.netId : (a.isBot && N.isHost() && N.botIdx(a) >= 0) ? 'b:' + N.botIdx(a) : null;
  N.mSend = function (payload, asId) {
    if (!N.matchCh) return;
    payload.i = asId || N.me();
    N.matchCh.send({ type: 'broadcast', event: 'g', payload });
  };
  const r2 = (v) => Math.round(v * 100) / 100;

  // envoi de notre état : ~10 fois par seconde en mouvement, 1 fois par seconde à l'arrêt
  N.update = function (dt) {
    if (!N.match) return;
    const pl = G.player, M = N.match;
    M.sendT -= dt;
    const moving = pl.vel.lengthSq() > 0.05 || pl.state !== 'ground' && pl.state !== 'lobby';
    if (M.sendT <= 0 && !pl.dead) {
      const cw = pl.curWeapon() || pl.cur();
      const st = {
        t: 's', p: [r2(pl.pos.x), r2(pl.pos.y), r2(pl.pos.z)], v: [r2(pl.vel.x), r2(pl.vel.y), r2(pl.vel.z)],
        y: r2(pl.yaw), pi: r2(pl.pitch || pl.camPitch || 0), st: pl.state, c: pl.crouching ? 1 : 0, gr: pl.grounded ? 1 : 0,
        am: pl.char.anim.mode, ai: pl.control.aim ? 1 : 0, w: cw ? cw.id : '', r: cw ? cw.rarity : 0, b: pl.buildMode ? 1 : 0,
        h: Math.round(pl.health), s: Math.round(pl.shield), e: pl.emoteId || '', cl: pl.climbing ? 1 : 0,
      };
      const vk = pl.vehicle && G.Extras ? G.Extras.karts.indexOf(pl.vehicle) : -1;
      if (vk >= 0) { const k = pl.vehicle; st.vk = vk; st.kp = [r2(k.pos.x), r2(k.pos.y), r2(k.pos.z)]; st.ky = r2(k.yaw); st.kv = r2(k.speed || 0); st.kr = [r2(k.pitch || 0), r2(k.roll || 0)]; }
      const key = JSON.stringify([st.p, st.y, st.st, st.c, st.w, st.b, st.h, st.s, st.e, st.ai, st.kp, st.ky, st.am]);
      if (key !== M.lastSent || M.idle > 1) { N.mSend(st); M.lastSent = key; M.idle = 0; } else M.idle = (M.idle || 0) + 0.1;
      M.sendT = moving ? 0.1 : 0.25;
    }
    // ping : aller-retour vers les autres joueurs, toutes les 2 secondes
    M.pingT = (M.pingT || 0) - dt;
    if (M.pingT <= 0 && N.remotes.size) { M.pingT = 2; N.mSend({ t: 'pg', ts: performance.now() }); }
    // l'hôte fait jouer les bots et envoie leur état à tout le monde
    if (N.isHost() && G.Match.bots.length) {
      M.botT -= dt; M.infoT -= dt;
      if (M.infoT <= 0) { M.infoT = 3; N.mSend({ t: 'bi', b: G.Match.bots.map((b, i) => [i, b.name, b.cos.skin, b.team]) }); }
      if (M.botT <= 0) {
        M.botT = 0.12;
        const arr = [];
        G.Match.bots.forEach((b, i) => {
          if (b.dead) return;
          const cw = b.curWeapon ? (b.curWeapon() || b.cur()) : null;
          arr.push([i, r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(b.yaw), b.state, Math.round(b.health), Math.round(b.shield), cw ? cw.id : '', cw ? cw.rarity : 0, b.char.anim.mode || 'ground', (b.crouching ? 1 : 0) | (b.buildMode ? 2 : 0) | (b.control && b.control.aim ? 4 : 0) | (G.Game.time - (b.lastShot || -9) < 0.15 ? 8 : 0) | (b.grounded ? 16 : 0), b.emoteId || '']);
        });
        N.mSend({ t: 'bs', b: arr, al: G.Match.alive });
      }
    }
    // mise à jour et affichage des autres joueurs
    const cam = G.camera.position;
    for (const r of N.remotes.values()) {
      r.update(dt);
      if (r.dead || r.state === 'bus' || !r.net) { r.char.root.visible = false; r.updateHitbox(false); continue; }
      r.distToCam = cam.distanceTo(r.pos);
      r.char.root.visible = r.distToCam < 400;
      r.syncModel(dt, r.distToCam < 150);
      if (G.Char.setDetail) G.Char.setDetail(r.char, r.distToCam < 45);
    }
  };

  // messages de la partie
  N.onGame = function (m) {
    if (!m || !N.match) return;
    const r = N.remotes.get(m.i);
    switch (m.t) {
      case 'pg': if (!m.i.startsWith('b:')) N.mSend({ t: 'po', to: m.i, ts: m.ts }); return;
      case 'po': if (m.to === N.me()) { const rtt = performance.now() - m.ts; N.ping = N.ping ? Math.round(N.ping * 0.6 + rtt * 0.4) : Math.round(rtt); } return;
      case 'bi': // liste des bots de l'hôte
        if (N.isHost()) return;
        for (const e of m.b) {
          const id = 'b:' + e[0];
          if (N.remotes.has(id) || (N.deadBots && N.deadBots.has(id))) continue;
          const pb = new RemoteActor({ id, pseudo: e[1], skin: e[2] });
          pb.isPuppet = true; pb.team = e[3]; pb.reset(); pb.state = 'lobby'; pb.inLobby = true; pb.invulnerable = true;
          N.remotes.set(id, pb);
        }
        return;
      case 'bs': { // état des bots
        if (N.isHost()) return;
        const now = performance.now();
        if (m.al) G.Match.alive = Math.min(G.Match.alive, m.al);
        for (const e of m.b) {
          const pb = N.remotes.get('b:' + e[0]); if (!pb || pb.dead) continue;
          const prev = pb.net, dtp = prev ? Math.max(0.05, (now - prev.rt) / 1000) : 0.12;
          const fl = e[11];
          const n = { p: [e[1], e[2], e[3]], v: prev ? [(e[1] - prev.p[0]) / dtp, (e[2] - prev.p[1]) / dtp, (e[3] - prev.p[2]) / dtp] : [0, 0, 0], y: e[4], pi: 0, st: e[5], h: e[6], s: e[7], w: e[8], r: e[9], am: e[10], c: fl & 1, b: fl & 2 ? 1 : 0, ai: fl & 4 ? 1 : 0, gr: fl & 16 ? 1 : 0, e: e[12] || '', cl: 0, rt: now };
          if (Math.hypot(n.v[0], n.v[2]) > 40) n.v = [0, 0, 0];
          if (!prev) { pb.pos.set(e[1], e[2], e[3]); pb.yaw = e[4]; }
          pb.net = n;
          pb.invulnerable = n.st === 'lobby' || n.st === 'bus';
          if (fl & 8) { pb.char.anim.fire = 1; if (!pb._snd || now - pb._snd > 180) { pb._snd = now; const w = I.WEAPONS[n.w]; if (w && w.sound) G.Audio.play(w.sound, { pos: n.p, noRack: true }); } }
        }
        return;
      }
      case 's':
        if (!r || r.dead) return;
        m.rt = performance.now();
        if (!r.net) { r.pos.set(m.p[0], m.p[1], m.p[2]); r.yaw = m.y; }
        r.net = m;
        r.invulnerable = m.st === 'lobby' || m.st === 'bus';
        break;
      case 'f': // tir (effet + son, les dégâts arrivent par « hit »)
        if (!r) return;
        r.char.anim.fire = 1; r.lastShot = G.Game.time;
        { const w = I.WEAPONS[m.w]; if (w && w.sound) G.Audio.play(w.sound, { pos: m.o, noRack: true }); }
        if (G.FX && m.e) G.FX.tracer(m.o[0], m.o[1], m.o[2], m.e[0], m.e[1], m.e[2], (I.WEAPONS[m.w] && I.WEAPONS[m.w].tracer) || 0xffd080, 0.04);
        break;
      case 'hit': { // on nous a touché (ou un bot de l'hôte a été touché)
        const by = m.by ? (m.by === N.me() ? G.player : N.remotes.get(m.by)) : r;
        if (m.to && m.to.startsWith('b:')) {
          if (!N.isHost()) return;
          const b = G.Match.bots[+m.to.slice(2)];
          if (b && !b.dead) G.Combat.damageActor(b, m.d, { by: by || null, head: !!m.hd, weapon: m.w, explosion: !!m.x, netHit: true });
          return;
        }
        if (m.to !== N.me() || G.player.dead) return;
        if (by && G.Duo && G.Duo.sameTeam(by, G.player)) return;
        G.Combat.damageActor(G.player, m.d, { by: by || null, head: !!m.hd, weapon: m.w, explosion: !!m.x, netHit: true });
        break;
      }
      case 'rv': { // un coéquipier nous réanime (ou réanime un bot de l'hôte)
        const by = m.by === N.me() ? G.player : (m.by ? N.remotes.get(m.by) : r);
        let t = null;
        if (m.to === N.me()) t = G.player;
        else if (m.to && m.to.startsWith('b:') && N.isHost()) t = G.Match.bots[+m.to.slice(2)];
        if (!t || !by || t.dead || !t.downed) return;
        t.reviveBy = by; t.reviveUntil = G.Game.time + 0.5;
        break;
      }
      case 'ck': { // quelqu'un a ramassé une carte de renfort
        const X2 = G.Extras2; if (!X2) return;
        const owner = N.actorOf(m.o); if (!owner) return;
        const c = X2.cards.find((k) => k.owner === owner && !k.carrier);
        const by = N.actorOf(m.by);
        if (c && by) X2.pickCard(by, c, true);
        break;
      }
      case 'rb': { // quelqu'un a renvoyé un coéquipier au combat
        const X2 = G.Extras2; if (!X2) return;
        const owner = N.actorOf(m.o); if (!owner) return;
        if (m.o && m.o.startsWith('b:') && N.deadBots) N.deadBots.delete(m.o);
        const v = X2.vans[m.v]; if (!v) return;
        const c = X2.cards.find((k) => k.owner === owner) || { owner, fake: true };
        X2.reboot(v, c, N.actorOf(m.by), true);
        break;
      }
      case 'dead': {
        const rv = m.bi != null ? N.remotes.get('b:' + m.bi) : r;
        if (m.bi != null) { (N.deadBots = N.deadBots || new Set()).add('b:' + m.bi); }
        if (!rv || rv.dead) return;
        const killer = m.k === N.me() ? G.player : (m.k ? N.remotes.get(m.k) : null);
        if (m.drops && m.drops.length && G.Loot) G.Loot.spill(m.drops, m.p[0], m.p[1], m.p[2], 1);
        rv.invulnerable = false;
        G.Combat.eliminate(rv, killer, { weapon: m.w, head: !!m.hd, storm: !!m.sm, fall: !!m.fl, quit: !!m.q, noDrop: true, net: true });
        break;
      }
      case 'cp': // objet du mode créatif posé / retiré par quelqu'un d'autre
        if (G.Creative && G.Creative.netProp) G.Creative.netProp(m);
        break;
      case 'f2': { // tir d'un bot (effet)
        const pb = N.remotes.get('b:' + m.bi); if (!pb) return;
        if (G.FX && m.e) G.FX.tracer(m.o[0], m.o[1], m.o[2], m.e[0], m.e[1], m.e[2], (I.WEAPONS[m.w] && I.WEAPONS[m.w].tracer) || 0xffd080, 0.04);
        break;
      }
      case 'bp': // construction
        if (G.Build && m.tg && !G.Build.map.has(m.tg.key)) { const e = G.Build.place(null, m.tg, m.m, false); if (e) e.owner = r || null; }
        break;
      case 'be': { // édition
        const e = G.Build && G.Build.map.get(m.k);
        if (e && !e.dead) G.Build.applyEdit(e, m.mask, m.rd);
        break;
      }
      case 'bd': { // dégâts sur une construction
        const e = G.Build && G.Build.map.get(m.k);
        if (e && !e.dead) G.World.damage(e, m.d, { net: true });
        break;
      }
      case 'ch': { // coffre ouvert par quelqu'un d'autre
        const c = G.Loot && G.Loot.chests[m.n];
        if (c && !c.opened) { c.opened = true; c.openT = 0.001; G.Audio.play('chest_open', { pos: [c.x, c.y + 0.5, c.z] }); }
        break;
      }
      case 'bye':
        if (r && !r.dead) { G.HUD.notify(r.name + ' a quitté la partie', 2.5); r.invulnerable = false; G.Combat.eliminate(r, null, { noDrop: true, net: true, left: true }); }
        break;
    }
  };

  // ---------- appels depuis le jeu ----------
  // un de nos tirs touche un autre joueur : c'est lui qui applique les dégâts
  N.hitRemote = function (t, dmg, o) {
    if (!o || !o.by || t.dead || t.invulnerable) return 0;
    if (G.Duo && G.Duo.sameTeam(o.by, t)) return 0;   // coéquipier : rien
    const byBot = o.by.isBot && N.isHost();
    if (!o.by.isPlayer && !byBot) return 0;
    if (byBot && t.isPuppet) return 0;
    dmg = Math.round(dmg);
    if (dmg <= 0) return 0;
    N.mSend({ t: 'hit', to: t.netId, d: dmg, hd: o.head ? 1 : 0, w: o.weapon || '', x: o.explosion ? 1 : 0, by: N.netIdOf(o.by) });
    if (byBot) return dmg;
    const p = o.point || [t.pos.x, t.pos.y + 1.4, t.pos.z];
    G.FX.damageNumber(p[0], p[1], p[2], dmg, o.head ? 'head' : t.shield > 0 ? 'shield' : 'hp');
    G.HUD.hitmarker(o.head, t.health + t.shield <= dmg);
    G.Audio.play(o.head ? 'headshot' : t.shield > 0 ? 'shield_hit' : 'hitmarker');
    o.by.stats.damage += dmg;
    t.dmgFromPlayer = (t.dmgFromPlayer || 0) + dmg;
    return dmg;
  };
  N.sendShot = function (item, o, e) { if (N.match) N.mSend({ t: 'f', w: item.id, o: [r2(o.x), r2(o.y), r2(o.z)], e: e ? [r2(e.x), r2(e.y), r2(e.z)] : null }); };
  N.actorOf = (id) => !id ? null : id === N.me() ? G.player : (id.startsWith('b:') && N.isHost()) ? G.Match.bots[+id.slice(2)] || null : N.remotes.get(id) || null;
  N.sendRevive = function (t, by) { if (N.match) N.mSend({ t: 'rv', to: t.netId, by: N.netIdOf(by) }); };
  N.sendCard = function (owner, by) { if (N.match) N.mSend({ t: 'ck', o: N.netIdOf(owner), by: N.netIdOf(by) }); };
  N.sendReboot = function (owner, vanIdx, by) { if (N.match) N.mSend({ t: 'rb', o: N.netIdOf(owner), v: vanIdx, by: N.netIdOf(by) }); };
  N.sendDeath = function (killer, o, drops) {
    if (!N.match) return;
    const p = G.player.pos;
    N.mSend({ t: 'dead', k: N.netIdOf(killer !== G.player ? killer : null), w: o.weapon || '', hd: o.head ? 1 : 0, sm: o.storm ? 1 : 0, fl: o.fall ? 1 : 0, q: o.quit ? 1 : 0, p: [r2(p.x), r2(p.y), r2(p.z)], drops });
  };
  N.sendBotDeath = function (b, killer, o, drops) {
    if (!N.match || !N.isHost()) return;
    const i = N.botIdx(b); if (i < 0) return;
    N.mSend({ t: 'dead', bi: i, k: N.netIdOf(killer), w: o.weapon || '', hd: o.head ? 1 : 0, sm: o.storm ? 1 : 0, fl: o.fall ? 1 : 0, p: [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z)], drops });
  };
  N.sendBotShot = function (b, it, o, e) { if (N.match && N.isHost()) N.mSend({ t: 'f2', bi: N.botIdx(b), w: it.id, o: [r2(o.x), r2(o.y), r2(o.z)], e: e ? [r2(e.x), r2(e.y), r2(e.z)] : null }); };
  N.sendBuild = function (t, mat) { if (N.match) N.mSend({ t: 'bp', tg: t, m: mat }); };
  N.sendEdit = function (key, mask, rd) { if (N.match) N.mSend({ t: 'be', k: key, mask, rd }); };
  N.sendBuildDamage = function (key, d) { if (N.match) N.mSend({ t: 'bd', k: key, d: Math.round(d) }); };
  N.sendChest = function (n) { if (N.match) N.mSend({ t: 'ch', n }); };

  window.addEventListener('beforeunload', () => { if (N.match) N.mSend({ t: 'bye' }); });

  // ============================================================
  //  MODE TEST LOCAL (développement) : BroadcastChannel entre onglets
  // ============================================================
  if (N.local) {
    const myId = params.get('id') || String(100000 + Math.floor(Math.random() * 899999));
    N.localApi = async (action) => {
      if (action === 'me' || action === 'friends') return { profile: { discord_id: myId, pseudo: params.get('pseudo') || 'Test' + myId.slice(-3), avatar_url: '', level: 1 }, friends: [] };
      return { ok: true };
    };
    const presence = {}; // nom -> { key -> meta }
    N.localChannel = function (name, opts) {
      const bc = new BroadcastChannel('sdgtest-' + name);
      const key = opts && opts.presence ? opts.presence.key : null;
      const self = !!(opts && opts.broadcast && opts.broadcast.self);
      const handlers = { broadcast: [], presence: [] };
      const state = presence[name] || (presence[name] = {});
      let meta = null, beat = null;
      const fire = () => handlers.presence.forEach((h) => h());
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (d.k === 'b') handlers.broadcast.forEach((h) => { if (h.ev === d.ev) h.fn({ payload: d.payload }); });
        else if (d.k === 'p') { state[d.key] = { meta: d.meta, t: Date.now() }; fire(); }
        else if (d.k === 'u') { delete state[d.key]; fire(); }
        else if (d.k === 'q' && meta) bc.postMessage({ k: 'p', key, meta });
      };
      const ch = {
        on(type, filter, fn) { if (type === 'broadcast') handlers.broadcast.push({ ev: filter.event, fn }); else handlers.presence.push(fn); return ch; },
        subscribe(cb) { setTimeout(() => { bc.postMessage({ k: 'q' }); cb && cb('SUBSCRIBED'); }, 50); return ch; },
        send(m) { bc.postMessage({ k: 'b', ev: m.event, payload: m.payload }); if (self) handlers.broadcast.forEach((h) => { if (h.ev === m.event) h.fn({ payload: m.payload }); }); return Promise.resolve('ok'); },
        track(m) { meta = m; state[key] = { meta: m, t: Date.now() }; bc.postMessage({ k: 'p', key, meta: m }); fire(); clearInterval(beat); beat = setInterval(() => bc.postMessage({ k: 'p', key, meta }), 2000); },
        untrack() { clearInterval(beat); if (key) { delete state[key]; bc.postMessage({ k: 'u', key }); } meta = null; },
        presenceState() { const o = {}; const now = Date.now(); for (const k in state) if (k === key || now - state[k].t < 6000) o[k] = [state[k].meta]; return o; },
        unsubscribe() { ch.untrack(); bc.close(); },
      };
      return ch;
    };
  }
})();
