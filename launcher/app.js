// ============================================================
//  SDG Launcher — fait par math_0235
//  Télécharge le jeu dans le cache du navigateur, le met à jour
//  automatiquement depuis GitHub et le lance (même hors ligne).
// ============================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const LS = {
    get: (k, d) => { try { const v = localStorage.getItem('sdgl_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem('sdgl_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const CACHE_PREFIX = 'sdg-jeu-';
  const opts = { auto: LS.get('auto', true), fs: LS.get('fs', false) };
  let online = null;            // contenu de version.json en ligne
  let installed = LS.get('installed', null); // { version, date }
  let busy = false;
  // Mode programme (.exe SDG Launcher) : le programme télécharge les fichiers sur le disque
  const NATIVE = !!(window.chrome && window.chrome.webview);
  const nat = { wait: {}, on: {} };
  if (NATIVE) {
    window.chrome.webview.addEventListener('message', (e) => {
      const m = e.data || {};
      if (nat.wait[m.type]) { const f = nat.wait[m.type]; delete nat.wait[m.type]; f(m); }
      if (nat.on[m.type]) nat.on[m.type](m);
    });
    document.documentElement.classList.add('native');
  }
  const natSend = (o) => window.chrome.webview.postMessage(o);
  const natAsk = (o, type) => new Promise((res) => { nat.wait[type] = res; natSend(o); });

  const toast = (t) => { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2800); };
  const fmtMo = (b) => (b / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };

  // ---------- compte Discord (appli Discord « SDG ») ----------
  const DISCORD_APP = '1584221830154293361';
  const FN = 'https://ctlpisttwjiyfygfsiqm.supabase.co/functions/v1/sdg-login';
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN0bHBpc3R0d2ppeWZ5Z2ZzaXFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NjkxMTksImV4cCI6MjExMzM0NTExOX0.75E7LUkyDf1t_QhwUlLbhdq8PO_pVGdL41mFwWG2IOA';
  const redirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'index.html';
  const acct = { profile: null };
  // connexion dans une petite fenêtre Discord par-dessus le launcher (le launcher reste ouvert)
  function discordUrl(silent) {
    return 'https://discord.com/oauth2/authorize?client_id=' + DISCORD_APP + '&response_type=token&scope=identify&redirect_uri=' + encodeURIComponent(redirectUri()) + (silent ? '&prompt=none' : '');
  }
  function saveDiscord(token, expiresIn) {
    localStorage.setItem('sdg_discord', JSON.stringify({ token, exp: Date.now() + (Number(expiresIn) || 604800) * 1000 - 60000 }));
    toast('Connecté avec Discord !');
    loadAccount();
  }
  function discordLogin(silent) {
    const w = window.open(discordUrl(silent), 'sdg-discord', 'width=520,height=820');
    if (!w && !window.chrome?.webview) location.href = discordUrl(silent);
  }
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.sdgDiscord) saveDiscord(e.data.sdgDiscord.token, e.data.sdgDiscord.expiresIn); });
  if (window.chrome && window.chrome.webview) window.chrome.webview.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'discord' && m.token) saveDiscord(m.token, m.expiresIn);
    if (m.type === 'selfupdate') { const d = $('dl'); if (d) { d.classList.remove('hidden'); $('dl-txt').textContent = 'Mise à jour de SDG Launcher (' + m.version + ')…'; $('dl-pct').textContent = ''; $('dl-fill').style.width = '100%'; $('dl-info').textContent = 'Le launcher redémarre tout seul dans quelques secondes.'; } }
  });
  function discordToken() { try { const a = JSON.parse(localStorage.getItem('sdg_discord') || 'null'); if (a && a.exp > Date.now()) return a.token; } catch (e) {} return null; }
  // retour de Discord : #access_token=...
  (function () {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token')) {
      // ouvert dans la petite fenêtre : on renvoie le jeton au launcher (ou au jeu) et on se ferme
      if (window.opener && window.opener !== window) {
        try { window.opener.postMessage({ sdgDiscord: { token: h.get('access_token'), expiresIn: h.get('expires_in') } }, location.origin); } catch (e) {}
        document.body.innerHTML = '<p style="padding:40px;font:16px sans-serif;color:#fff">Connecté ! Tu peux fermer cette fenêtre.</p>';
        setTimeout(() => window.close(), 300);
        return;
      }
      localStorage.setItem('sdg_discord', JSON.stringify({ token: h.get('access_token'), exp: Date.now() + (Number(h.get('expires_in')) || 604800) * 1000 - 60000 }));
      history.replaceState(null, '', location.pathname);
    } else if (h.get('error')) history.replaceState(null, '', location.pathname);
    if (new URLSearchParams(location.search).get('login') === '1') { history.replaceState(null, '', location.pathname); if (!discordToken()) discordLogin(false); }
  })();
  async function loadAccount() {
    const t = discordToken();
    if (!t) { acct.profile = null; renderAcct(); return; }
    try {
      const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON }, body: JSON.stringify({ discord_token: t, action: 'me' }) });
      const j = await r.json();
      if (j.relogin) { localStorage.removeItem('sdg_discord'); discordLogin(true); return; }
      acct.profile = j.profile || null; acct.friends = j.friends || [];
    } catch (e) { acct.offline = true; }
    renderAcct();
  }
  function renderAcct() {
    const el = $('acct'); if (!el) return;
    const p = acct.profile;
    if (!p) { el.innerHTML = '<button class="btn-discord" id="acct-login">Se connecter avec Discord</button><span style="display:block;margin-top:6px;font-size:11px;color:#a890c0">Pour les amis et le multijoueur</span>'; $('acct-login').onclick = () => discordLogin(false); return; }
    const nf = (acct.friends || []).filter((f) => f.status === 'accepted').length, req = (acct.friends || []).filter((f) => f.status === 'pending' && f.dir === 'in').length;
    el.innerHTML = `<div class="row"><img src="${p.avatar_url || ''}" referrerpolicy="no-referrer" alt=""><div><b></b><span>${nf} ami${nf > 1 ? 's' : ''}${req ? ' · ' + req + ' demande' + (req > 1 ? 's' : '') : ''}</span></div></div><a class="out" id="acct-out">Se déconnecter</a>`;
    el.querySelector('b').textContent = p.pseudo;
    $('acct-out').onclick = () => { if (confirm('Se déconnecter de Discord ?')) { localStorage.removeItem('sdg_discord'); acct.profile = null; renderAcct(); } };
  }
  loadAccount();

  // ---------- service worker (hors ligne) ----------
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  // ---------- navigation ----------
  document.querySelectorAll('.nav[data-page]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('.nav').forEach((n) => n.classList.toggle('sel', n === b));
    document.querySelectorAll('.page').forEach((p) => p.classList.add('hidden'));
    $('p-' + b.dataset.page).classList.remove('hidden');
  });

  // ---------- état du bouton principal ----------
  async function gameCached() {
    if (NATIVE) return !!installed;
    if (!installed || !('caches' in window)) return false;
    return caches.has(CACHE_PREFIX + installed.version);
  }
  async function refresh() {
    $('v-local').textContent = installed ? installed.version : 'aucune';
    $('v-online').textContent = online ? online.version : (navigator.onLine ? '…' : 'hors ligne');
    const tag = $('net-tag');
    if (online) { tag.textContent = '● EN LIGNE'; tag.className = 'tag on'; }
    else { tag.textContent = '● HORS LIGNE'; tag.className = 'tag off'; }
    const btn = $('btn-main');
    if (busy) return;
    const have = await gameCached();
    btn.classList.remove('update');
    if (!have && !online) { btn.textContent = 'CONNEXION REQUISE'; btn.disabled = true; return; }
    if (!have) { btn.textContent = 'INSTALLER'; btn.disabled = false; btn.classList.add('update'); btn.onclick = () => download(false); return; }
    if (online && cmpVer(online.version, installed.version) > 0) { btn.textContent = 'METTRE À JOUR'; btn.disabled = false; btn.classList.add('update'); btn.onclick = () => download(false); return; }
    btn.textContent = 'JOUER'; btn.disabled = false; btn.onclick = play;
  }

  // ---------- vérification de la version en ligne ----------
  async function check(manual) {
    if (NATIVE) {
      const m = await natAsk({ cmd: 'check' }, 'versions');
      online = m.online || null;
      installed = m.local ? { version: m.local.version, date: m.local.date } : null;
      if (online) renderNews(); else if (m.local) { online = null; renderNewsFrom(m.local); }
      await refresh();
      if (online && opts.auto && !busy && (!installed || cmpVer(online.version, installed.version) > 0)) download(true);
      if (manual) toast(!online ? 'Impossible de joindre GitHub (hors ligne ?)' : installed && cmpVer(online.version, installed.version) <= 0 ? 'SDG est à jour (version ' + online.version + ')' : 'Nouvelle version : ' + online.version);
      return;
    }
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      online = await r.json();
      renderNews();
    } catch (e) { online = null; if (manual) toast('Impossible de joindre GitHub (hors ligne ?)'); }
    await refresh();
    if (online && opts.auto && !busy) {
      const have = await gameCached();
      if (!have || cmpVer(online.version, installed.version) > 0) download(true);
    }
    if (manual && online) toast(installed && cmpVer(online.version, installed.version) <= 0 ? 'SDG est à jour (version ' + online.version + ')' : 'Nouvelle version : ' + online.version);
  }

  // ---------- téléchargement / mise à jour ----------
  async function download(auto) {
    if (busy || !online) return;
    if (NATIVE) {
      busy = true;
      const btn = $('btn-main'); btn.disabled = true; btn.textContent = installed ? 'MISE À JOUR…' : 'INSTALLATION…';
      $('dl').classList.remove('hidden');
      $('dl-txt').textContent = (installed ? 'Mise à jour vers ' : 'Installation de ') + 'SDG ' + online.version;
      const t0 = performance.now();
      nat.on.progress = (m) => {
        const p = m.total ? m.done / m.total : 1, s = (performance.now() - t0) / 1000;
        $('dl-fill').style.width = (p * 100).toFixed(1) + '%'; $('dl-pct').textContent = Math.floor(p * 100) + ' %';
        $('dl-info').textContent = fmtMo(m.done) + ' / ' + fmtMo(m.total) + (s > 0.5 ? ' · ' + fmtMo(m.done / s) + '/s' : '');
      };
      const m = await natAsk({ cmd: 'update' }, 'done');
      busy = false;
      if (m.ok) {
        const wasUpdate = !!installed;
        installed = { version: online.version, date: online.date };
        $('dl-txt').textContent = 'SDG ' + online.version + ' est prêt !';
        toast(wasUpdate ? 'Mise à jour installée : SDG ' + online.version : 'SDG est installé !');
        if (m.uiChanged) { setTimeout(() => location.reload(), 1200); return; }
        setTimeout(() => $('dl').classList.add('hidden'), 2500);
      } else { $('dl-txt').textContent = 'Échec du téléchargement — réessaie'; toast('Le téléchargement a échoué : vérifie ta connexion'); }
      refresh();
      return;
    }
    if (!('caches' in window)) { toast('Ce navigateur ne permet pas l\'installation hors ligne'); return; }
    busy = true;
    const btn = $('btn-main'); btn.disabled = true; btn.textContent = installed ? 'MISE À JOUR…' : 'INSTALLATION…';
    $('dl').classList.remove('hidden');
    const files = online.fichiers;
    const total = files.reduce((s, f) => s + f[1], 0);
    const name = CACHE_PREFIX + online.version;
    let done = 0, idx = 0, failed = null;
    const t0 = performance.now();
    $('dl-txt').textContent = (installed ? 'Mise à jour vers ' : 'Installation de ') + 'SDG ' + online.version;
    const show = () => {
      const p = total ? done / total : 1, s = (performance.now() - t0) / 1000;
      $('dl-fill').style.width = (p * 100).toFixed(1) + '%';
      $('dl-pct').textContent = Math.floor(p * 100) + ' %';
      $('dl-info').textContent = fmtMo(done) + ' / ' + fmtMo(total) + (s > 0.5 ? ' · ' + fmtMo(done / s) + '/s' : '');
    };
    try {
      const cache = await caches.open(name);
      const worker = async () => {
        while (idx < files.length && !failed) {
          const [path, size] = files[idx++];
          const url = new URL(path, location.href).href;
          let ok = false;
          for (let tries = 0; tries < 3 && !ok; tries++) {
            try {
              const r = await fetch(url + '?v=' + online.version, { cache: 'no-store' });
              if (!r.ok) throw new Error(r.status + ' ' + path);
              await cache.put(url, r);
              ok = true;
            } catch (e) { if (tries === 2) failed = e; }
          }
          done += size; show();
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (failed) throw failed;
      // on supprime les anciennes versions
      for (const k of await caches.keys()) if (k.startsWith(CACHE_PREFIX) && k !== name) await caches.delete(k);
      const wasUpdate = !!installed;
      installed = { version: online.version, date: online.date };
      LS.set('installed', installed);
      $('dl-txt').textContent = 'SDG ' + online.version + ' est prêt !';
      toast(wasUpdate ? 'Mise à jour installée : SDG ' + online.version : 'SDG est installé !');
      setTimeout(() => $('dl').classList.add('hidden'), 2500);
    } catch (e) {
      console.error(e);
      $('dl-txt').textContent = 'Échec du téléchargement — réessaie';
      await caches.delete(name);
      toast('Le téléchargement a échoué : vérifie ta connexion');
    }
    busy = false;
    refresh();
  }

  // ---------- lancer le jeu ----------
  function play() {
    if (NATIVE) { if (opts.fs) natSend({ cmd: 'fullscreen', on: true }); location.href = 'jeu/index.html?launcher=1'; return; }
    if (opts.fs && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    location.href = 'jeu/index.html?launcher=1';
  }

  // ---------- actualités / notes ----------
  function renderNewsFrom(v) { const o = online; online = v; renderNews(); online = o; }
  function renderNews() {
    if (!online) return;
    const cards = online.cartes || [];
    $('cards').innerHTML = cards.map((c) => `<div class="card"><div class="k">${c.k}</div><b>${c.t}</b><p>${c.p}</p></div>`).join('');
    const hist = online.historique || [];
    $('notes-list').innerHTML = hist.map((h, i) => `<div class="rel"><h3>SDG ${h.version}${i === 0 ? '<span class="badge">ACTUELLE</span>' : ''}<small>${h.date}</small></h3><ul>${h.notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>`).join('');
  }

  // ---------- sons perso (IndexedDB, restent sur ce PC) ----------
  const SONS = [['pump', 'Tir du fusil à pompe'], ['shield', 'Potion de bouclier'], ['death', 'Mort (vous êtes éliminé)'], ['victory', 'Victoire']];
  function db() {
    return new Promise((res, rej) => { const r = indexedDB.open('sdg-launcher', 1); r.onupgradeneeded = () => r.result.createObjectStore('sons'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function sonGet(k) { const d = await db(); return new Promise((res) => { const q = d.transaction('sons').objectStore('sons').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
  async function sonSet(k, v) { const d = await db(); return new Promise((res) => { const tx = d.transaction('sons', 'readwrite'); if (v) tx.objectStore('sons').put(v, k); else tx.objectStore('sons').delete(k); tx.oncomplete = res; tx.onerror = res; }); }
  let previewAudio = null;
  async function renderSons() {
    const el = $('sons-list');
    const rows = await Promise.all(SONS.map(async ([k, label]) => ({ k, label, v: await sonGet(k) })));
    el.innerHTML = rows.map((r) => `<div class="son"><b>${r.label}</b><div class="f ${r.v ? 'ok' : ''}">${r.v ? '✔ ' + r.v.name : 'Son SDG par défaut'}</div><div class="row"><button class="btn" data-pick="${r.k}">Choisir un fichier</button>${r.v ? `<button class="btn" data-play="${r.k}">▶ Écouter</button><button class="btn red" data-del="${r.k}">Retirer</button>` : ''}</div></div>`).join('');
    el.querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*';
      i.onchange = async () => { const f = i.files[0]; if (!f) return; if (f.size > 8 * 1048576) { toast('Fichier trop gros (8 Mo max)'); return; } await sonSet(b.dataset.pick, { name: f.name, blob: f }); toast('Son enregistré : ' + f.name); renderSons(); };
      i.click();
    });
    el.querySelectorAll('[data-play]').forEach((b) => b.onclick = async () => { const v = await sonGet(b.dataset.play); if (!v) return; if (previewAudio) previewAudio.pause(); previewAudio = new Audio(URL.createObjectURL(v.blob)); previewAudio.play(); });
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { await sonSet(b.dataset.del, null); toast('Son retiré'); renderSons(); });
  }

  // ---------- paramètres ----------
  $('o-auto').checked = opts.auto; $('o-fs').checked = opts.fs;
  $('o-auto').onchange = (e) => { opts.auto = e.target.checked; LS.set('auto', opts.auto); };
  $('o-fs').onchange = (e) => { opts.fs = e.target.checked; LS.set('fs', opts.fs); };
  $('o-check').onclick = () => check(true);
  $('o-repair').onclick = async () => { if (busy) return; if (NATIVE) { await natAsk({ cmd: 'uninstall' }, 'uninstalled'); installed = null; await check(false); if (!opts.auto) download(false); return; } for (const k of await caches.keys()) if (k.startsWith(CACHE_PREFIX)) await caches.delete(k); installed = null; LS.set('installed', null); await check(false); if (!opts.auto) download(false); };
  $('o-uninstall').onclick = async () => { if (busy || !confirm('Supprimer les fichiers du jeu de ce PC ? (ta progression est gardée)')) return; if (NATIVE) { await natAsk({ cmd: 'uninstall' }, 'uninstalled'); installed = null; toast('Jeu désinstallé'); refresh(); return; } for (const k of await caches.keys()) if (k.startsWith(CACHE_PREFIX)) await caches.delete(k); installed = null; LS.set('installed', null); toast('Jeu désinstallé'); refresh(); };

  // installation comme application (sans .exe)
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('btn-install-app').style.display = ''; });
  const installApp = async () => {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; if (r.outcome === 'accepted') { toast('SDG Launcher est installé !'); $('btn-install-app').style.display = 'none'; } installEvt = null; }
    else if (window.matchMedia('(display-mode: standalone)').matches) toast('SDG Launcher est déjà installé sur ce PC');
    else toast('Menu du navigateur (⋮ ou ☰) → « Installer SDG Launcher »');
  };
  $('btn-install-app').onclick = installApp; $('o-app').onclick = installApp;
  window.addEventListener('appinstalled', () => { $('btn-install-app').style.display = 'none'; });

  $('about').textContent = NATIVE ? 'SDG Launcher 1.0 (programme Windows) — le jeu est installé dans ton dossier AppData, et il se met à jour depuis GitHub. Jeu et launcher fait par math_0235.' : 'SDG Launcher 1.0 — les fichiers du jeu sont gardés dans le navigateur, et ta progression aussi. Jeu et launcher fait par math_0235.';
  if (NATIVE) { $('o-app').closest('.opt').style.display = 'none'; }
  window.addEventListener('online', () => check(false));
  window.addEventListener('offline', () => { online = null; refresh(); });
  refresh();
  check(false);
})();
