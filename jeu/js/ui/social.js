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
      if (!N.isLeader()) { if (!N.ready) G.Input.requestLock(); N.setReady(!N.ready); G.Audio.play(N.ready ? 'ui_play' : 'ui_back'); return; }
      G.Audio.play('ui_play');
      G.Input.requestLock();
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
    MN.screen = 'match';
    G.Audio.stopMusic(0.5);
    G.Audio.play('card');
    MN.showCover(null, Math.max(400, p.at - Date.now()), (p.public ? 'PARTIE PUBLIQUE' : 'PARTIE ENTRE AMIS') + ' · ' + (p.peers.length) + ' JOUEURS');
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

  // ---------- notification en haut (demande d'ami, invitation, quelqu'un veut te rejoindre) ----------
  const popQ = [];
  let popCur = null;
  MN.netPop = function (o) { popQ.push(o); if (!popCur) nextPop(); };
  function nextPop() {
    popCur = popQ.shift() || null;
    let el = document.getElementById('soc-pop');
    if (!popCur) { if (el) el.classList.remove('show'); return; }
    if (!el) { el = document.createElement('div'); el.id = 'soc-pop'; document.body.appendChild(el); }
    const o = popCur;
    const txt = o.kind === 'friend' ? 'veut être ton ami' : o.kind === 'invite' ? 't\'invite dans son groupe' : 'veut rejoindre ton groupe';
    const icon = o.kind === 'friend' ? '👥' : o.kind === 'invite' ? '🎮' : '➕';
    const ingame = G.Game.state !== 'menu';
    const av = o.avatar ? `<img class="sp-av" src="${esc(o.avatar)}" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sp-av'}))">` : '<span class="sp-av"></span>';
    el.innerHTML = `<div class="sp-in">${av}<div class="sp-t"><div class="sp-name">${esc(o.pseudo)}</div><div class="sp-sub">${icon} ${txt}</div>
      <div class="sp-btns"><button class="sp-ok">Accepter${ingame ? ' <small>Entrée</small>' : ''}</button><button class="sp-no">Refuser${ingame ? ' <small>Retour</small>' : ''}</button></div></div></div><div class="sp-timer"><i></i></div>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    el.querySelector('.sp-ok').onclick = () => answer(true);
    el.querySelector('.sp-no').onclick = () => answer(false);
    clearTimeout(nextPop.t); nextPop.t = setTimeout(() => answer(null), 12000);
  }
  async function answer(yes) {
    const o = popCur; if (!o) return;
    clearTimeout(nextPop.t);
    if (yes === true) {
      if (o.kind === 'invite') { N.acceptInvite(o.leader); G.Audio.play('ui_play'); }
      else if (o.kind === 'join') { N.inviteFriend(o.from); }
      else if (o.kind === 'friend') { const f = N.friends.find((x) => x.status === 'pending' && x.dir === 'in' && x.profile.discord_id === o.from); if (f) N.acceptFriend(f.fid).catch(() => {}); G.Audio.play('ui_play'); }
    } else if (yes === false) {
      if (o.kind === 'invite') N.declineInvite(o.leader);
      else if (o.kind === 'friend') { const f = N.friends.find((x) => x.status === 'pending' && x.dir === 'in' && x.profile.discord_id === o.from); if (f) N.removeFriend(f.fid).catch(() => {}); }
      G.Audio.play('ui_back');
    }
    const el = document.getElementById('soc-pop'); if (el) el.classList.remove('show');
    popCur = null;
    setTimeout(nextPop, 400);
  }
  // en partie : Entrée = accepter, Retour = refuser
  document.addEventListener('keydown', (e) => {
    if (!popCur || G.Game.state === 'menu' || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); answer(true); }
    else if (e.code === 'Backspace') { e.preventDefault(); answer(false); }
  });

  // ---------- rendu ----------
  MN.refreshSocial = function () {
    const badge = document.getElementById('soc-badge');
    if (badge) { const n = N.invites.length + N.friends.filter((f) => f.status === 'pending' && f.dir === 'in').length; badge.textContent = n || ''; }
    renderPartyBox();
    if (MN.refreshLobbyMates) MN.refreshLobbyMates();
    if (MN.screen === 'amis') MN.renderSocial();
    const btn = document.getElementById('btn-play');
    if (btn && MN.screen === 'salon') {
      if (N.queue) btn.textContent = 'ANNULER';
      else if (N.party && N.partySize() > 1) btn.textContent = N.isLeader() ? 'JOUER (' + N.partySize() + ')' : (N.ready ? 'PAS PRÊT' : 'PRÊT');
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
    const acc = N.friends.filter((f) => f.status === 'accepted');
    const on = acc.filter((f) => N.online[f.profile.discord_id]), off = acc.filter((f) => !N.online[f.profile.discord_id]);
    MN.socOpen = MN.socOpen || { req: true, on: true, off: true, blk: false, out: true };
    const sec = (k, title, n, body) => `<div class="soc-sec"><div class="soc-h soc-tog" data-tog="${k}">${MN.socOpen[k] ? '▾' : '▸'} ${title} <span>${n}</span></div>${MN.socOpen[k] ? body : ''}</div>`;
    const menu = (f) => { const id = f.profile.discord_id, m = N.muted.has(id); return `<div class="soc-menu hidden" data-menu="${esc(id)}"><button data-mute="${esc(id)}">${m ? '🔊 Enlever la sourdine' : '🔇 Mettre en sourdine'}</button><button data-block="${esc(id)}">⛔ Bloquer</button><button data-rm="${f.fid}">✕ Retirer des amis</button></div>`; };
    const row = (f, online) => {
      const id = f.profile.discord_id, s2 = st(id), o = N.online[id];
      const inParty = N.party && N.party.members.some((m) => m.id === id);
      const canJoin = online && o && o.party && o.party !== (N.party && N.party.leader) && (o.size || 1) < 4;
      return `<div class="soc-f ${online ? '' : 'off'}"><div class="soc-avw">${avatar(f.profile.avatar_url, 36)}<i class="dot ${online ? (N.statusOf(id).indexOf('partie') >= 0 ? 'busy' : 'on') : ''}"></i></div><div class="soc-fi"><b>${esc(f.profile.pseudo)}${N.muted.has(id) ? ' 🔇' : ''}</b><span>${online ? s2[1] : 'Hors ligne'} · niv. ${f.profile.level}${o && o.party ? ' · groupe ' + (o.size || 1) + '/4' : ''}</span></div>`
        + (online && !inParty ? `<button class="btn" data-inv="${esc(id)}">Inviter</button>` : '') + (canJoin ? `<button class="btn" data-join="${esc(id)}">Rejoindre</button>` : '') + (inParty ? '<span class="sub">dans ton groupe</span>' : '')
        + `<button class="btn soc-x" data-more="${esc(id)}" title="Plus">⋯</button>${menu(f)}</div>`;
    };
    h += sec('req', 'DEMANDES REÇUES', inc.length, inc.length ? inc.map((f) => `<div class="soc-f">${avatar(f.profile.avatar_url, 36)}<div class="soc-fi"><b>${esc(f.profile.pseudo)}</b><span>niveau ${f.profile.level}</span></div><button class="btn" data-ok="${f.fid}">Accepter</button><button class="btn red" data-rm="${f.fid}">Refuser</button><button class="btn soc-x" data-block="${esc(f.profile.discord_id)}" title="Bloquer">⛔</button></div>`).join('') : '<div class="sub soc-empty">Aucune demande.</div>');
    h += sec('on', 'EN LIGNE', on.length, on.length ? on.map((f) => row(f, true)).join('') : '<div class="sub soc-empty">Aucun ami en ligne.</div>');
    h += sec('off', 'HORS LIGNE', off.length, off.length ? off.map((f) => row(f, false)).join('') : '<div class="sub soc-empty">' + (acc.length ? 'Tout le monde est en ligne !' : 'Pas encore d\'amis : ajoute-les avec leur pseudo SDG.') + '</div>');
    if (out.length) h += sec('out', 'DEMANDES ENVOYÉES', out.length, out.map((f) => `<div class="soc-f off">${avatar(f.profile.avatar_url, 36)}<div class="soc-fi"><b>${esc(f.profile.pseudo)}</b><span>en attente</span></div><button class="btn red soc-x" data-rm="${f.fid}" title="Annuler">✕</button></div>`).join(''));
    h += sec('blk', 'BLOQUÉS', N.blocked.length, N.blocked.length ? N.blocked.map((b) => `<div class="soc-f off">${avatar(b.avatar_url, 36)}<div class="soc-fi"><b>${esc(b.pseudo)}</b><span>bloqué</span></div><button class="btn" data-unblock="${esc(b.discord_id)}">Débloquer</button></div>`).join('') : '<div class="sub soc-empty">Personne.</div>');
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
    el.querySelectorAll('[data-tog]').forEach((b) => b.onclick = () => { MN.socOpen[b.dataset.tog] = !MN.socOpen[b.dataset.tog]; MN.renderSocial(); });
    el.querySelectorAll('[data-more]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); const m = el.querySelector(`[data-menu="${b.dataset.more}"]`); el.querySelectorAll('.soc-menu').forEach((x) => { if (x !== m) x.classList.add('hidden'); }); if (m) m.classList.toggle('hidden'); });
    el.querySelectorAll('[data-mute]').forEach((b) => b.onclick = () => { N.toggleMute(b.dataset.mute); MN.netToast(N.muted.has(b.dataset.mute) ? 'En sourdine : tu ne reçois plus ses notifications' : 'Sourdine enlevée'); });
    el.querySelectorAll('[data-block]').forEach((b) => b.onclick = async () => { if (!confirm('Bloquer ce joueur ? Il sera retiré de tes amis et ne pourra plus t\'envoyer de demande.')) return; try { await N.block(b.dataset.block); MN.netToast('Joueur bloqué'); } catch (e) { msg(e.message); } });
    el.querySelectorAll('[data-unblock]').forEach((b) => b.onclick = async () => { try { await N.unblock(b.dataset.unblock); MN.netToast('Joueur débloqué'); } catch (e) { msg(e.message); } });
    el.querySelectorAll('[data-join]').forEach((b) => b.onclick = () => { N.requestJoin(b.dataset.join); G.Audio.play('ui_click'); });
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
