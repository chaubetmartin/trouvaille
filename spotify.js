// Connexion Spotify sans serveur ni secret (Authorization Code + PKCE).
(() => {
  const API = 'https://api.spotify.com/v1';
  const SCOPES = 'playlist-read-private playlist-read-collaborative user-library-modify';
  const TOKEN = 'trouvaille.token';
  const ID = 'trouvaille.clientId';
  const PENDING = 'trouvaille.login';

  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const clientId = () => window.TROUVAILLE_CONFIG?.spotifyClientId || localStorage.getItem(ID) || '';
  const token = () => JSON.parse(localStorage.getItem(TOKEN) || 'null');
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = () => b64(crypto.getRandomValues(new Uint8Array(48)));

  async function login() {
    const verifier = random(), state = random();
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
    location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
      client_id: clientId(), response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES,
      state, code_challenge_method: 'S256', code_challenge: b64(new Uint8Array(hash))
    });
  }

  async function requestToken(params) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', body: new URLSearchParams({ client_id: clientId(), ...params })
    });
    if (!r.ok) {
      const e = new Error('Connexion Spotify refusée (' + r.status + ').');
      e.status = r.status;
      throw e;
    }
    const t = await r.json();
    localStorage.setItem(TOKEN, JSON.stringify({
      access: t.access_token,
      refresh: t.refresh_token || token()?.refresh,
      expires: Date.now() + (t.expires_in - 60) * 1000
    }));
  }

  // À appeler au démarrage : termine la connexion si on revient de Spotify.
  async function finishLogin() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return false;
    const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
    sessionStorage.removeItem(PENDING);
    history.replaceState(null, '', redirectUri());
    if (q.has('error')) throw new Error('Tu as annulé la connexion à Spotify.');
    if (!pending || pending.state !== q.get('state')) throw new Error('Connexion interrompue, réessaie.');
    await requestToken({
      grant_type: 'authorization_code', code: q.get('code'),
      redirect_uri: redirectUri(), code_verifier: pending.verifier
    });
    return true;
  }

  let refreshing = null;
  async function accessToken() {
    const t = token();
    if (!t) throw new Error('Connecte-toi à Spotify.');
    if (Date.now() < t.expires) return t.access;
    refreshing ||= requestToken({ grant_type: 'refresh_token', refresh_token: t.refresh })
      .finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) {
      if (e.status === 400 || e.status === 401) {
        logout();
        throw new Error('Ta connexion Spotify a expiré, reconnecte-toi.');
      }
      throw e;
    }
    return token().access;
  }

  async function call(path, options = {}) {
    const url = path.startsWith('https://') ? path : API + path;
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url, { ...options, headers: { Authorization: 'Bearer ' + await accessToken() } });
      if (r.ok) {
        const text = await r.text();
        return text ? JSON.parse(text) : null;
      }
      const wait = Number(r.headers.get('Retry-After')) || 2;
      if (r.status === 429 && attempt < 2 && wait <= 10) {
        await new Promise(ok => setTimeout(ok, wait * 1000));
        continue;
      }
      if (r.status === 401) { logout(); throw new Error('Ta connexion Spotify a expiré, reconnecte-toi.'); }
      const messages = {
        403: 'Spotify refuse l\'accès. Vérifie que le propriétaire de l\'appli a Premium et que ton compte y est ajouté.',
        404: 'Spotify ne donne pas accès à cette playlist.',
        429: 'Spotify limite les demandes, réessaie plus tard.'
      };
      throw new Error(messages[r.status] || 'Erreur Spotify (' + r.status + ').');
    }
  }

  async function allPages(path) {
    const out = [];
    for (let next = path; next;) {
      const page = await call(next);
      out.push(...page.items);
      next = page.next;
    }
    return out;
  }

  const playlists = async () => (await allPages('/me/playlists?limit=50')).filter(Boolean).map(p => ({
    id: p.id, name: p.name, image: p.images?.at(-1)?.url || '', total: (p.items || p.tracks)?.total ?? null
  }));

  const playlistTracks = async id => (await allPages('/playlists/' + encodeURIComponent(id) + '/items?limit=100'))
    .map(x => x.item || x.track)
    .filter(t => t && t.type === 'track' && t.artists?.length)
    .map(t => ({ title: t.name, artists: t.artists.map(a => a.name) }));

  async function saveTrack(track, same) {
    const search = async q => (await call('/search?' + new URLSearchParams({ q, type: 'track', limit: 5 }))).tracks.items;
    let hit = track.isrc && (await search('isrc:' + track.isrc))[0];
    hit ||= (await search(track.title + ' ' + track.artist))
      .find(t => same(t.name, track.title) && t.artists.some(a => same(a.name, track.artist)));
    if (!hit) throw new Error('Titre introuvable sur Spotify.');
    await call('/me/library?uris=' + encodeURIComponent(hit.uri), { method: 'PUT' });
    return 'https://open.spotify.com/track/' + hit.id;
  }

  function logout() { localStorage.removeItem(TOKEN); }

  window.Spotify = {
    login, logout, finishLogin, playlists, playlistTracks, saveTrack, redirectUri, clientId,
    connected: () => !!token(),
    setClientId: id => localStorage.setItem(ID, id)
  };
})();
