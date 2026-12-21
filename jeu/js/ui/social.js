// ============================================================
//  Interface « Amis » : compte Discord, amis, groupe, parties publiques
// ============================================================
(function () {
  const N = G.Net, MN = G.Menu;
  if (!N || !MN) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const STATUS = { menu: ['🟢', 'Dans le salon'], launcher: ['🟢', 'Dans le launcher'], 'en partie': ['🟠', 'En partie'], 'partie publique': ['🟠', 'En partie publique'], file: ['🔵', 'Cherche une partie'], 'hors ligne': ['⚫', 'Hors ligne'] };
  const st = (id) => STATUS[N.statusOf(id)] || STATUS.menu;
  const avatar = (url, sz) => url ? `<img class="soc-av" style="width:${sz}px;height:${sz}px" src="${esc(url)}" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : `<span class="soc-av soc-av0" style="width:${sz}px;height:${sz}px"></span>`;

  // ---------- onglet + écran ----------
  const origInit = MN.init;
  MN.init = function () {
    origInit.call(MN);
    const tabs = MN.root.querySelector('#m-top .tabs');
    const t = document.createElement('div');
    t.className = 'tab fn'; t.dataset.tab = 'amis'; t.innerHTML = 'Amis <span class="badge" id="soc-badge"></span>';
    tabs.appendChild(t);
    t.addEventListener('click', () => { G.Audio.play('ui_click'); MN.showTab('amis'); });
    const scr = document.createElement('div');
    scr.id = 'm-amis'; scr.className = 'menu-screen hidden';
    scr.innerHTML = '<div class="panel" id="soc-panel"></div>';
    MN.root.appendChild(scr);
    // groupe affiché dans le salon
    const lobby = MN.root.querySelector('#m-lobby .play-wrap');
    const pb = document.createElement('div'); pb.id = 'soc-party'; lobby.insertBefore(pb, lobby.firstChild);
    // mode « en ligne »
    const row = MN.root.querySelector('#m-lobby .opt-row');
    const chip = document.createElement('span'); chip.className = 'chip'; chip.dataset.online = '1'; chip.textContent = '🌐 En ligne';
    row.appendChild(chip);
    chip.addEventListener('click', () => { const s = G.Store.data.settings; s.online = !s.online; G.Store.save(); G.Audio.play('ui_click'); MN.refreshLobby(); });
    // toasts
    const toast = document.createElement('div'); toast.id = 'soc-toasts'; document.body.appendChild(toast);
    N.on(() => { MN.refreshSocial(); });
    N.init();
  };
  const origShowTab = MN.showTab;
  MN.showTab = function (tab) {
    if (tab === 'amis') {
      origShowTab.call(MN, 'salon');
      MN.tab = 'amis'; MN.screen = 'amis';
      MN.root.querySelectorAll('.menu-screen').forEach((e) => e.classList.add('hidden'));
      MN.root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('sel', t.dataset.tab === 'amis'));
      document.getElementById('m-amis').classList.remove('hidden');
      MN.previewX = -2.1; MN.camX = -0.8;
      MN.renderSocial();
      if (N.loggedIn()) N.refreshFriends();
      return;
    }
    origShowTab.call(MN, tab);
  };
  const origRefreshLobby = MN.refreshLobby;
  MN.refreshLobby = function () {
    origRefreshLobby.call(MN);
    const s = G.Store.data.settings;
    const chip = MN.root.querySelector('[data-online]');
    if (chip) chip.classList.toggle('sel', !!s.online);
    if (s.online) {
      MN.root.querySelectorAll('[data-mode]').forEach((c) => c.classList.remove('sel'));
      const mt = document.getElementById('mode-title'); if (mt) mt.textContent = 'EN LIGNE · PARTIE PUBLIQUE';
      const ms = document.getElementById('mode-sub'); if (ms) ms.textContent = 'Jusqu\'à 16 vrais joueurs, chacun pour soi. Connexion Discord nécessaire.';
    }
    MN.refreshSocial();
  };
  // JOUER : groupe, partie publique ou partie normale
  const origStart = MN.startMatchmaking;
  MN.startMatchmaking = function () {
    const s = G.Store.data.settings;
    if (N.party && N.partySize() > 1) {
      if (!N.isLeader()) { MN.netToast('Seul le chef du groupe peut lancer la partie'); return; }
      G.Audio.play('ui_play');
      N.startGroupMatch();
      return;
    }
    if (s.online) {
      if (!N.loggedIn()) { MN.netToast('Connecte-toi avec Discord pour jouer en ligne'); MN.showTab('amis'); return; }
      if (N.queue) N.leaveQueue(); else { G.Audio.play('ui_play'); N.joinQueue(); }
      MN.refreshSocial();
      return;
    }
    origStart.call(MN);
  };
  MN.netStarting = function (p) {
    MN.hideAll();
    const el = document.getElementById('m-match');
    el.classList.remove('hidden');
    MN.screen = 'match';
    document.getElementById('mm-txt').textContent = (p.public ? 'Partie publique' : 'Partie entre amis') + ' : ' + p.peers.length + ' joueurs';
    G.Audio.stopMusic(0.5);
    setTimeout(() => el.classList.add('hidden'), Math.max(200, p.at - Date.now()));
  };

  // ---------- notifications ----------
  MN.netToast = function (txt, invite) {
    const box = document.getElementById('soc-toasts'); if (!box) return;
    const d = document.createElement('div'); d.className = 'soc-toast';
    d.innerHTML = esc(txt) + (invite ? ' <button class="btn" data-go="1">Voir</button>' : '');
    box.appendChild(d);
    const b = d.querySelector('[data-go]'); if (b) b.onclick = () => { MN.showTab('amis'); d.remove(); };
    setTimeout(() => d.classList.add('out'), invite ? 9000 : 3500);
    setTimeout(() => d.remove(), invite ? 9600 : 4100);
  };

  // ---------- rendu ----------
  MN.refreshSocial = function () {
    const badge = document.getElementById('soc-badge');
    if (badge) { const n = N.invites.length + N.friends.filter((f) => f.status === 'pending' && f.dir === 'in').length; badge.textContent = n || ''; }
    renderPartyBox();
    if (MN.screen === 'amis') MN.renderSocial();
    const btn = document.getElementById('btn-play');
    if (btn && MN.screen === 'salon') {
      if (N.queue) btn.textContent = 'ANNULER';
      else if (N.party && N.partySize() > 1) btn.textContent = N.isLeader() ? 'JOUER (' + N.partySize() + ')' : 'PRÊT';
      else btn.textContent = 'JOUER';
    }
  };
  function renderPartyBox() {
    const el = document.getElementById('soc-party'); if (!el) return;
    let h = '';
    if (N.queue) {
      const n = N.queue.players.length, w = Math.floor((Date.now() - N.queue.since) / 1000);
      h = `<div class="soc-pbox"><div class="soc-ph fn">RECHERCHE DE JOUEURS…</div><div class="sub">${n} joueur${n > 1 ? 's' : ''} dans la file · ${w} s · la partie démarre dès 2 joueurs (après 25 s) ou à 16</div></div>`;
      clearTimeout(renderPartyBox.t); renderPartyBox.t = setTimeout(renderPartyBox, 1000);
    } else if (N.party) {
      h = `<div class="soc-pbox"><div class="soc-ph fn">GROUPE ${N.partySize()}/4</div>` + N.party.members.map((m) => `<div class="soc-pm">${avatar(m.avatar, 22)}<b>${esc(m.pseudo)}</b>${m.id === N.party.leader ? ' 👑' : ''}</div>`).join('') + (N.isLeader() ? '<div class="sub">Clique sur JOUER pour lancer la partie avec ton groupe.</div>' : '<div class="sub">En attente du chef…</div>') + '<button class="btn" id="soc-leave">Quitter le groupe</button></div>';
    }
    el.innerHTML = h;
    const lv = document.getElementById('soc-leave'); if (lv) lv.onclick = () => { N.leaveParty(); G.Audio.play('ui_back'); };
  }

  MN.renderSocial = function () {
    const el = document.getElementById('soc-panel'); if (!el) return;
    let h = '<h2 class="fn">AMIS</h2>';
    if (!N.loggedIn()) {
      h += `<div class="soc-login"><p>Connecte-toi avec ton compte <b>Discord</b> pour ajouter des amis, jouer en groupe et faire des parties en ligne.</p>${N.lastError ? '<p class="sub">' + esc(N.lastError) + '</p>' : ''}<button class="btn big" id="soc-login">SE CONNECTER AVEC DISCORD</button><p class="sub">Une petite fenêtre Discord s'ouvre ; une fois connecté, tu restes connecté (dans le jeu et dans SDG Launcher).</p></div>`;
      el.innerHTML = h;
      document.getElementById('soc-login').onclick = () => { G.Store.save(); N.login(); };
      return;
    }
    const p = N.profile;
    h += `<div class="soc-me">${avatar(p.avatar_url, 54)}<div><div class="soc-name fn">${esc(p.pseudo)}</div><div class="sub">Discord : ${esc(p.discord_name || '')} · niveau ${G.Store.data.level}</div></div><button class="btn" id="soc-rename">Changer de pseudo</button></div>`;
    // invitations de groupe
    for (const iv of N.invites) h += `<div class="soc-inv">🎮 <b>${esc(iv.pseudo)}</b> t'invite dans son groupe <button class="btn" data-acc="${esc(iv.leader)}">Rejoindre</button><button class="btn red" data-dec="${esc(iv.leader)}">Refuser</button></div>`;
    h += `<div class="soc-add"><input id="soc-addin" maxlength="16" placeholder="Pseudo SDG de ton ami" spellcheck="false"><button class="btn" id="soc-addbtn">Ajouter</button></div><div class="sub" id="soc-addmsg"></div>`;
    const inc = N.friends.filter((f) => f.status === 'pending' && f.dir === 'in');
    const out = N.friends.filter((f) => f.status === 'pending' && f.dir === 'out');
    const acc = N.friends.filter((f) => f.status === 'accepted').sort((a, b) => (N.online[b.profile.discord_id] ? 1 : 0) - (N.online[a.profile.discord_id] ? 1 : 0));
    if (inc.length) h += '<div class="soc-h">DEMANDES REÇUES</div>' + inc.map((f) => `<div class="soc-f">${avatar(f.profile.avatar_url, 34)}<div class="soc-fi"><b>${esc(f.profile.pseudo)}</b><span>niveau ${f.profile.level}</span></div><button class="btn" data-ok="${f.fid}">Accepter</button><button class="btn red" data-rm="${f.fid}">Refuser</button></div>`).join('');
    h += `<div class="soc-h">AMIS (${acc.length})</div>`;
    if (!acc.length) h += '<div class="sub">Pas encore d\'amis : ajoute-les avec leur pseudo SDG.</div>';
    h += acc.map((f) => {
      const id = f.profile.discord_id, s = st(id), on = !!N.online[id];
      const inParty = N.party && N.party.members.some((m) => m.id === id);
      return `<div class="soc-f ${on ? '' : 'off'}">${avatar(f.profile.avatar_url, 34)}<div class="soc-fi"><b>${esc(f.profile.pseudo)}</b><span>${s[0]} ${s[1]} · niv. ${f.profile.level} · ${f.profile.wins} victoire${f.profile.wins > 1 ? 's' : ''}</span></div>${on && !inParty ? `<button class="btn" data-inv="${esc(id)}">Inviter</button>` : ''}${inParty ? '<span class="sub">dans ton groupe</span>' : ''}<button class="btn red soc-x" data-rm="${f.fid}" title="Retirer">✕</button></div>`;
    }).join('');
    if (out.length) h += '<div class="soc-h">DEMANDES ENVOYÉES</div>' + out.map((f) => `<div class="soc-f off">${avatar(f.profile.avatar_url, 34)}<div class="soc-fi"><b>${esc(f.profile.pseudo)}</b><span>en attente</span></div><button class="btn red soc-x" data-rm="${f.fid}" title="Annuler">✕</button></div>`).join('');
    const nOn = Object.keys(N.online).length;
    h += `<div class="sub" style="margin-top:14px">${nOn} joueur${nOn > 1 ? 's' : ''} SDG en ligne en ce moment.</div>`;
    el.innerHTML = h;
    const msg = (t) => { const m = document.getElementById('soc-addmsg'); if (m) m.textContent = t; };
    const add = async () => { const v = document.getElementById('soc-addin').value.trim(); if (!v) return; msg('Envoi…'); try { const r = await N.addFriend(v); msg(r.accepted ? 'Vous êtes maintenant amis !' : 'Demande envoyée à ' + v); G.Audio.play('ui_play'); } catch (e) { msg(e.message); G.Audio.play('build_fail'); } };
    document.getElementById('soc-addbtn').onclick = add;
    const inp = document.getElementById('soc-addin');
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') add(); });
    document.getElementById('soc-rename').onclick = async () => { const v = prompt('Nouveau pseudo SDG (3 à 16 caractères : lettres, chiffres, _ . -)', p.pseudo); if (!v) return; try { await N.setPseudo(v.trim()); MN.netToast('Pseudo changé : ' + v.trim()); } catch (e) { alert(e.message); } };
    el.querySelectorAll('[data-ok]').forEach((b) => b.onclick = () => N.acceptFriend(+b.dataset.ok).catch((e) => msg(e.message)));
    el.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { if (confirm('Retirer ?')) N.removeFriend(+b.dataset.rm).catch((e) => msg(e.message)); });
    el.querySelectorAll('[data-inv]').forEach((b) => b.onclick = () => { N.inviteFriend(b.dataset.inv); G.Audio.play('ui_click'); });
    el.querySelectorAll('[data-acc]').forEach((b) => b.onclick = () => { N.acceptInvite(b.dataset.acc); G.Audio.play('ui_play'); MN.showTab('salon'); });
    el.querySelectorAll('[data-dec]').forEach((b) => b.onclick = () => N.declineInvite(b.dataset.dec));
  };

  // statistiques envoyées après chaque partie
  const origShowEnd = G.Match.showEnd;
  G.Match.showEnd = function (win) {
    const r = origShowEnd.apply(G.Match, arguments);
    if (N.match) N.matchEnd();
    setTimeout(() => N.pushStats(), 1500);
    return r;
  };
  // statut « en partie » / « salon »
  setInterval(() => {
    if (!N.loggedIn() || N.queue) return;
    N.setStatus(N.match ? N.status : G.Game.state === 'menu' ? 'menu' : 'en partie');
  }, 3000);
})();
