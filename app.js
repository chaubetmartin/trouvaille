(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem('trouvaille.' + k)) ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem('trouvaille.' + k, JSON.stringify(v)); } catch {} };

  let artists = load('artists', []);          // [{id, name}] ajoutés à la main
  let chosen = new Set(load('playlists', [])); // ids de playlists cochées
  let saved = load('saved', []);
  const seen = new Set(load('seen', []));
  const blocked = new Set(load('blocked', []));
  let engine = null, engineFor = '', run = 0, current = null, loading = false, muted = false;

  const audio = new Audio();
  audio.loop = true;

  let toastTimer;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600);
  }

  function show(view) {
    if (view === 'feed' && !engine) view = 'sources';
    for (const v of ['feed', 'saved', 'sources']) $('view-' + v).hidden = v !== view;
    for (const b of $('nav').children)
      b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    if (view === 'saved') drawSaved();
    if (view === 'feed') { if (current && !muted) play(); } else audio.pause();
  }
  $('nav').onclick = e => { if (e.target.dataset.view) show(e.target.dataset.view); };

  // ---------- Mes goûts ----------
  const thumb = src => src ? el('img', { src, alt: '', loading: 'lazy' }) : el('span', { className: 'ph' });

  function drawChips() {
    $('artist-chips').replaceChildren(...artists.map(a => el('button', {
      textContent: a.name, ariaLabel: 'Retirer ' + a.name,
      onclick: () => { artists = artists.filter(x => x.id !== a.id); store('artists', artists); drawChips(); }
    })));
  }

  let searchTimer, searchRun = 0;
  $('artist-search').oninput = e => {
    clearTimeout(searchTimer);
    const q = e.target.value.trim(), mine = ++searchRun;
    if (q.length < 2) return $('artist-results').replaceChildren();
    searchTimer = setTimeout(async () => {
      try {
        const hits = await Discover.searchArtists(q);
        if (mine !== searchRun) return;
        $('artist-results').replaceChildren(...hits.map(a => el('button', {
          className: 'item',
          onclick: () => {
            if (!artists.some(x => x.id === a.id)) artists.push({ id: a.id, name: a.name });
            store('artists', artists);
            searchRun++;
            $('artist-search').value = '';
            $('artist-results').replaceChildren();
            drawChips();
          }
        }, thumb(a.image), el('span', { className: 'txt' }, el('b', { textContent: a.name })))));
        if (!hits.length) $('artist-results').textContent = 'Aucun artiste trouvé.';
      } catch (err) { if (mine === searchRun) $('artist-results').textContent = err.message; }
    }, 300);
  };

  async function drawSpotify() {
    const box = $('spotify-box');
    if (location.protocol === 'file:') {
      box.replaceChildren(el('p', { textContent: 'Le choix des playlists sera disponible une fois l\'appli mise en ligne. En attendant, essaie avec tes artistes.' }));
      return;
    }
    if (!Spotify.clientId()) {
      const input = el('input', { type: 'text', id: 'client-id', placeholder: 'Client ID', autocomplete: 'off', ariaLabel: 'Client ID Spotify' });
      const link = el('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', rel: 'noopener', textContent: 'developer.spotify.com/dashboard' });
      box.replaceChildren(
        el('p', { textContent: 'Pour lire tes playlists, il faut relier l\'appli à Spotify une seule fois. Spotify demande que la personne qui fait ce réglage ait Premium.' }),
        el('details', {}, el('summary', { textContent: 'Relier Spotify' }),
          el('ol', {},
            el('li', {}, 'Ouvre ', link, ' et clique sur « Create app ».'),
            el('li', {}, 'Dans « Redirect URIs », colle ', el('code', { textContent: Spotify.redirectUri() }), ' puis coche « Web API ».'),
            el('li', {}, 'Copie le « Client ID » et colle-le ici. Ne copie pas le « Client secret ».')),
          input,
          el('div', { className: 'row-actions' }, el('button', {
            className: 'primary', textContent: 'Enregistrer',
            onclick: () => {
              const id = input.value.trim();
              if (!/^[0-9a-f]{32}$/i.test(id)) return toast('Ce Client ID n\'a pas la bonne forme.');
              Spotify.setClientId(id); drawSpotify();
            }
          }))));
      return;
    }
    if (!Spotify.connected()) {
      box.replaceChildren(
        el('p', { textContent: 'Connecte-toi pour choisir les playlists à explorer.' }),
        el('button', { className: 'primary', textContent: 'Se connecter à Spotify', onclick: () => Spotify.login() }));
      return;
    }
    box.replaceChildren(el('p', { textContent: 'Chargement de tes playlists…' }));
    const out = el('button', { className: 'secondary', textContent: 'Se déconnecter', onclick: () => {
      Spotify.logout(); chosen.clear(); store('playlists', []); drawSpotify();
    } });
    try {
      const lists = await Spotify.playlists();
      chosen = new Set(lists.filter(p => chosen.has(p.id)).map(p => p.id));
      const rows = lists.map(p => {
        const row = el('button', { className: 'item', role: 'checkbox', onclick: () => {
          chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id);
          store('playlists', [...chosen]);
          row.setAttribute('aria-checked', chosen.has(p.id));
        } }, thumb(p.image), el('span', { className: 'txt' }, el('b', { textContent: p.name }),
          el('span', { textContent: p.total === null ? '' : p.total + (p.total > 1 ? ' titres' : ' titre') })), el('span', { className: 'tick' }));
        row.setAttribute('aria-checked', chosen.has(p.id));
        return row;
      });
      box.replaceChildren(el('p', { textContent: rows.length ? 'Coche celles dont tu veux découvrir des sons proches.' : 'Aucune playlist trouvée.' }),
        el('div', { className: 'list' }, ...rows), out);
    } catch (e) {
      box.replaceChildren(el('p', { className: 'error', textContent: e.message }),
        el('div', { className: 'row-actions' },
          el('button', { className: 'secondary', textContent: 'Réessayer', onclick: drawSpotify }), out));
    }
  }

  async function buildTaste(quiet) {
    const known = new Set(), songs = new Map(), failed = [];
    if (Spotify.connected()) for (const id of chosen) {
      try {
        for (const t of await Spotify.playlistTracks(id)) {
          for (const a of t.artists) known.add(Discover.trackKey(a, t.title));
          songs.set(Discover.trackKey(t.artists[0], t.title), { artist: t.artists[0], title: t.title });
        }
      } catch (e) { failed.push(e); }
    }
    // Les trouvailles gardées en explorant ces mêmes playlists comptent aussi.
    for (const t of saved) {
      const key = Discover.trackKey(t.artist, t.title);
      known.add(key);
      if (t.from?.length ? t.from.some(id => chosen.has(id)) : !chosen.size) songs.set(key, { artist: t.artist, title: t.title });
    }
    const seeds = [...songs.values()];
    // Un artiste ajouté à la main compte comme quelques sons, sinon une grande playlist le noierait.
    const copies = Math.max(1, Math.round(songs.size / 20));
    for (const a of artists) for (let i = 0; i < copies; i++) seeds.push({ artist: a.name, id: a.id });
    if (!seeds.length && failed.length) throw failed[0];
    if (failed.length && !quiet) toast(failed.length > 1 ? failed.length + ' playlists n\'ont pas pu être lues.' : 'Une playlist n\'a pas pu être lue.');
    return { seeds, known, complete: !failed.length };
  }

  // Relit les playlists en arrière-plan : les sons ajoutés dans Spotify rejoignent le feed en cours.
  let synced = 0;
  async function sync() {
    if (!engine || !chosen.size || !Spotify.connected() || Date.now() - synced < 60000) return;
    synced = Date.now();
    const mine = run, before = signature();
    if (before !== engineFor) return;
    try {
      const taste = await buildTaste(true);
      if (mine === run && taste.complete && signature() === before) engine.update(taste);
    } catch {}
  }

  const signature = () => JSON.stringify([artists.map(a => a.id), [...chosen], Spotify.connected()]);
  $('start').onclick = async () => {
    $('error').textContent = '';
    if (!artists.length && !(chosen.size && Spotify.connected())) {
      $('error').textContent = 'Choisis d\'abord une playlist ou un artiste.';
      return;
    }
    const wanted = signature();
    if (engine && wanted === engineFor) { sync(); return show('feed'); }
    // Débloque le son tant qu'on est dans le geste de l'utilisateur.
    audio.src = SILENCE; audio.play().catch(() => {});
    $('start').disabled = true; $('start').textContent = 'Je prépare tes découvertes…';
    try {
      const taste = await buildTaste();
      if (!taste.seeds.length) throw new Error('Ces playlists ne contiennent aucun titre.');
      engine = Discover.create({ ...taste, seen, blocked });
      engineFor = wanted; synced = Date.now();
      run++; loading = false; current = null; muted = false;
      observer.disconnect();
      $('feed').replaceChildren();
      show('feed');
      fill();
    } catch (e) { $('error').textContent = e.message; }
    finally { $('start').disabled = false; $('start').textContent = 'Découvrir'; }
  };

  // ---------- Défilement ----------
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting && e.target.track) activate(e.target);
  }, { root: $('feed'), threshold: .6 });

  const cards = () => [...$('feed').querySelectorAll('.card:not(.wait)')];

  async function fill() {
    if (loading || !engine) return;
    loading = true;
    const mine = run;
    $('feed').querySelector('.wait')?.remove();
    const newWait = () => el('div', { className: 'card wait' }, el('p', { textContent: 'Je cherche d\'autres sons…' }));
    let wait = newWait();
    $('feed').append(wait);
    try {
      while (cards().length - Math.max(0, cards().indexOf(current)) < 6) {
        const track = await engine.next();
        if (mine !== run) return;
        if (!track) {
          wait.replaceChildren(el('p', { textContent: 'Tu as fait le tour ! Ajoute des playlists ou des artistes.' }),
            el('button', { className: 'primary', textContent: 'Mes goûts', onclick: () => show('sources') }));
          return;
        }
        store('seen', [...seen].slice(-4000));
        const card = makeCard(track);
        // Le son prend la place exacte de l'écran d'attente. Si on insérait devant,
        // le navigateur resterait calé sur l'attente et sauterait des sons.
        const top = $('feed').scrollTop;
        wait.replaceWith(card);
        wait = newWait();
        $('feed').append(wait);
        if ($('feed').scrollTop !== top) $('feed').scrollTop = top;
        observer.observe(card);
      }
      wait.remove();
    } catch (e) {
      if (mine === run) wait.replaceChildren(el('p', { textContent: e.message }),
        el('button', { className: 'primary', textContent: 'Réessayer', onclick: () => fill() }));
    } finally { if (mine === run) loading = false; }
  }

  function makeCard(t) {
    const keep = el('button', { className: 'keep', onclick: () => toggleKeep(t, keep) });
    drawKeep(t, keep);
    const card = el('article', { className: 'card' },
      el('button', { className: 'cover', ariaLabel: 'Lecture ou pause', onclick: toggle },
        el('img', { src: t.cover, alt: '' }), el('span', { className: 'state' })),
      el('div', { className: 'bar' }, el('i')),
      el('div', { className: 'info' }, el('h2', { textContent: t.title }),
        el('p', { className: 'artist', textContent: t.artist }),
        el('p', { className: 'why', textContent: t.why })),
      el('div', { className: 'acts' },
        el('button', { textContent: 'Pas pour moi', onclick: () => {
          blocked.add(t.artistId); store('blocked', [...blocked]);
          step(1);
        } }),
        el('a', { href: spotifyLink(t), target: '_blank', rel: 'noopener', textContent: 'Spotify', onclick: pause }),
        keep));
    card.track = t;
    return card;
  }

  const spotifyLink = t => t.url || 'https://open.spotify.com/search/' + encodeURIComponent(t.title + ' ' + t.artist);

  function activate(card) {
    if (card === current) return;
    current?.classList.remove('paused');
    current = card;
    audio.src = card.track.preview;
    if (!$('view-feed').hidden && !muted) play(); else card.classList.add('paused');
    if (cards().length - cards().indexOf(card) < 5) fill();
  }
  function play() {
    const card = current;
    muted = false;
    card.classList.remove('paused');
    audio.play().catch(e => { if (e.name === 'NotAllowedError' && card === current) card.classList.add('paused'); });
  }
  function pause() { muted = true; audio.pause(); current?.classList.add('paused'); }
  function toggle() { if (current) audio.paused ? play() : pause(); }
  function step(d) { const list = cards(); list[list.indexOf(current) + d]?.scrollIntoView({ behavior: 'smooth' }); }

  audio.ontimeupdate = () => {
    const bar = current?.querySelector('.bar i');
    if (bar && audio.duration) bar.style.width = audio.currentTime / audio.duration * 100 + '%';
  };
  audio.onerror = async () => {
    const card = current;
    if (!card || card.retried) return;
    card.retried = true;
    try {
      const d = await Discover.details(card.track.id);
      card.track.preview = d.preview;
      if (card !== current || !d.preview) return;
      audio.src = d.preview;
      if (!muted && !$('view-feed').hidden) play();
    } catch { if (card === current) toast('Extrait indisponible, passe au suivant.'); }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return audio.pause();
    sync();
    if (current && !muted && !$('view-feed').hidden) play();
  });
  document.addEventListener('keydown', e => {
    if ($('view-feed').hidden || e.target.closest('button,a')) return;
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); step(d); }
    if (e.key === ' ') { e.preventDefault(); toggle(); }
  });

  // ---------- Trouvailles ----------
  const isKept = t => saved.some(s => s.id === t.id);
  function drawKeep(t, b) {
    b.textContent = isKept(t) ? 'Gardé' : 'Garder';
    b.setAttribute('aria-pressed', isKept(t));
  }
  async function toggleKeep(t, button) {
    if (isKept(t)) {
      saved = saved.filter(s => s.id !== t.id);
      store('saved', saved); drawKeep(t, button);
      engine.unlike(t);
      return toast('Retiré de tes trouvailles.');
    }
    const entry = { id: t.id, title: t.title, artist: t.artist, thumb: t.thumb, from: [...chosen] };
    saved.unshift(entry); store('saved', saved); drawKeep(t, button);
    engine.like(t);
    if (!Spotify.connected()) return toast('Ajouté à tes trouvailles.');
    try {
      const { isrc } = await Discover.details(t.id).catch(() => ({}));
      entry.url = await Spotify.saveTrack({ ...t, isrc }, Discover.same);
      store('saved', saved);
      toast('Ajouté à tes titres likés Spotify.');
    } catch (e) { toast('Gardé ici, mais pas sur Spotify : ' + e.message); }
  }
  function drawSaved() {
    $('saved').replaceChildren(...(saved.length ? saved.map(t => el('div', { className: 'item saved' },
      thumb(t.thumb), el('span', { className: 'txt' }, el('b', { textContent: t.title }), el('span', { textContent: t.artist })),
      el('a', { href: spotifyLink(t), target: '_blank', rel: 'noopener', textContent: 'Spotify' }),
      el('button', { textContent: 'Retirer', onclick: () => {
        saved = saved.filter(s => s.id !== t.id); store('saved', saved); drawSaved();
        engine?.unlike({ key: Discover.trackKey(t.artist, t.title) });
        for (const c of cards()) drawKeep(c.track, c.querySelector('.keep'));
      } })))
      : [el('p', { className: 'lead', textContent: 'Rien pour l\'instant. Appuie sur « Garder » quand un son te plaît.' })]));
  }

  // Un court silence WAV, pour débloquer la lecture sur mobile.
  const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';

  // ---------- Feu de cheminée ----------
  const drawFire = () => { $('fire-toggle').textContent = Fire.on ? 'Figer le feu (économise la batterie)' : 'Ranimer le feu'; };
  $('fire-toggle').onclick = () => { Fire.toggle(); drawFire(); };
  drawFire();

  (async () => {
    drawChips(); show('sources');
    try { await Spotify.finishLogin(); } catch (e) { $('error').textContent = e.message; }
    drawSpotify();
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
