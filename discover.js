// Trouve des titres proches des goûts choisis. Chaque proposition part d'UN seul
// son (ou artiste), tiré sans tenir compte des autres.
// - Avec une clé Last.fm : sons proches de ce titre précis (track.getSimilar).
// - Sinon, ou si Last.fm ne connaît pas le titre : artistes proches selon Deezer.
// Les extraits et les pochettes viennent toujours de Deezer.
(() => {
  let n = 0;
  // Deezer n'autorise pas fetch() depuis un autre site : on passe par JSONP.
  function jsonp(path, params = {}) {
    return new Promise((ok, ko) => {
      const name = '__deezer' + (++n), script = document.createElement('script');
      const done = (fn, value) => {
        clearTimeout(timer); script.remove();
        window[name] = () => {};
        fn(value);
      };
      const timer = setTimeout(() => done(ko, new Error('Deezer ne répond pas.')), 12000);
      window[name] = data => data?.error
        ? done(ko, new Error('Deezer : ' + (data.error.message || 'erreur')))
        : done(ok, data);
      script.onerror = () => done(ko, new Error('Pas de connexion à Deezer.'));
      script.src = 'https://api.deezer.com' + path + '?' + new URLSearchParams({ ...params, output: 'jsonp', callback: name });
      document.head.append(script);
    });
  }

  const cache = new Map();
  function cached(path, params) {
    const key = path + JSON.stringify(params || {});
    if (!cache.has(key)) {
      const p = jsonp(path, params);
      p.catch(() => cache.delete(key));
      cache.set(key, p);
    }
    return cache.get(key);
  }

  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[([](feat|ft|with|avec|remaster|live|version|radio)[^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+.*(remaster|version|edit|live).*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
  const same = (a, b) => norm(a) === norm(b);
  const trackKey = (artist, title) => norm(artist) + '|' + norm(title);

  const searchArtists = async q => (await jsonp('/search/artist', { q, limit: 6 })).data
    .map(a => ({ id: a.id, name: a.name, image: a.picture_medium }));

  const quote = x => '"' + String(x).replace(/"/g, ' ') + '"';
  const clean = title => title.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '').trim() || title;

  // Le titre sur Deezer. Passer par lui évite aussi de confondre deux artistes du même nom.
  async function findTrack(artist, title) {
    const hits = (await cached('/search', { q: 'artist:' + quote(artist) + ' track:' + quote(clean(title)), limit: 8 })).data;
    const right = hits.filter(t => same(t.artist.name, artist) && same(clean(t.title), clean(title)));
    return right.find(t => t.preview) || right[0] || null;
  }

  async function artistId(seed) {
    if (seed.id) return seed.id;
    const track = seed.title && await findTrack(seed.artist, seed.title);
    if (track) return (seed.id = track.artist.id);
    const hits = (await cached('/search/artist', { q: seed.artist, limit: 5 })).data;
    return (seed.id = hits.find(a => same(a.name, seed.artist))?.id);
  }

  const similar = new Map();
  async function similarTracks(seed) {
    const key = window.TROUVAILLE_CONFIG?.lastfmKey;
    if (!key || !seed.title) return [];
    if (similar.has(seed)) return similar.get(seed);
    let list = [];
    try {
      const r = await fetch('https://ws.audioscrobbler.com/2.0/?' + new URLSearchParams({
        method: 'track.getsimilar', artist: seed.artist, track: clean(seed.title),
        autocorrect: 1, limit: 60, api_key: key, format: 'json'
      }));
      const tracks = (await r.json()).similartracks?.track;
      if (!tracks) return []; // erreur de Last.fm : on réessaiera au prochain passage
      list = tracks.map(t => ({ title: t.name, artist: t.artist.name, match: Number(t.match) || .01 }));
    } catch { return []; }
    similar.set(seed, list);
    return list;
  }

  const random = list => list[Math.floor(Math.random() * list.length)];
  function pick(list, weight) {
    let r = Math.random() * list.reduce((s, x) => s + weight(x), 0);
    return list.find(x => (r -= weight(x)) < 0) || list.at(-1);
  }

  // seeds : [{artist, title?, id?}] ; known : clés des titres déjà connus ;
  // seen : clés déjà proposées ; blocked : ids d'artistes refusés.
  function create({ seeds, known, seen, blocked }) {
    let pool = [...seeds];
    const recent = [];
    let deck = [];

    // Comme un paquet de cartes : chaque son passe une fois avant que l'un d'eux revienne.
    function draw() {
      if (!deck.length) {
        deck = [...pool];
        for (let i = deck.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
      }
      return deck.pop();
    }

    const fresh = (artist, title) => {
      const key = trackKey(artist, title);
      return !known.has(key) && !seen.has(key);
    };
    const allowed = id => !blocked.has(id) && !recent.includes(id);

    async function bySong(seed) {
      const list = (await similarTracks(seed)).filter(t => !same(t.artist, seed.artist) && fresh(t.artist, t.title));
      for (let i = 0; i < 4 && list.length; i++) {
        const choice = pick(list, t => t.match);
        list.splice(list.indexOf(choice), 1);
        const t = await findTrack(choice.artist, choice.title);
        if (t?.preview && allowed(t.artist.id) && fresh(t.artist.name, t.title)) return t;
      }
      return null;
    }

    async function byArtist(seed) {
      const id = await artistId(seed);
      if (!id) { pool.splice(pool.indexOf(seed), 1); return null; }
      const artists = (await cached('/artist/' + id + '/related', { limit: 25 })).data.filter(a => a.id !== id && allowed(a.id));
      if (!artists.length) return null;
      const tracks = (await cached('/artist/' + random(artists).id + '/top', { limit: 20 })).data
        .filter(t => t.preview && fresh(t.artist.name, t.title));
      return tracks.length ? random(tracks) : null;
    }

    async function attempt() {
      const seed = draw();
      const song = await bySong(seed);
      const t = song || await byArtist(seed);
      if (!t) return null;
      const key = trackKey(t.artist.name, t.title);
      seen.add(key);
      recent.push(t.artist.id);
      if (recent.length > 10) recent.shift();
      return {
        id: t.id, key, title: t.title, artist: t.artist.name, artistId: t.artist.id,
        cover: t.album.cover_big || '', thumb: t.album.cover_medium || t.album.cover_small || '',
        preview: t.preview,
        why: !seed.title ? 'Parce que tu aimes ' + seed.artist
          : (song ? 'Proche de' : 'À partir de') + ' «\u00a0' + seed.title + '\u00a0» de ' + seed.artist
      };
    }

    async function next() {
      let errors = 0;
      for (let i = 0; i < 30 && pool.length; i++) {
        try {
          const t = await attempt();
          if (t) return t;
        } catch (e) {
          if (++errors > 3) throw e;
          await new Promise(ok => setTimeout(ok, 700));
        }
      }
      return null;
    }
    const seedKey = s => s.title ? trackKey(s.artist, s.title) : 'artiste|' + s.id;
    // Glisse un nouveau point de départ parmi les prochains tirages, sans attendre la fin du paquet.
    const soon = seed => deck.splice(Math.max(0, deck.length - Math.floor(Math.random() * 6)), 0, seed);

    // Un titre gardé devient un point de départ de plus, à égalité avec les autres.
    function like(track) {
      if (pool.some(s => seedKey(s) === track.key)) return;
      const seed = { artist: track.artist, title: track.title, id: track.artistId };
      pool.push(seed);
      soon(seed);
    }
    function unlike(track) {
      const other = s => seedKey(s) !== track.key;
      pool = pool.filter(other);
      deck = deck.filter(other);
    }
    // Remplace les points de départ quand les playlists ont changé, sans perdre le fil.
    function update(taste) {
      const before = new Set(pool.map(seedKey)), after = new Set(taste.seeds.map(seedKey));
      pool = [...taste.seeds];
      deck = deck.filter(s => after.has(seedKey(s)));
      for (const s of pool) if (!before.has(seedKey(s))) soon(s);
      for (const key of taste.known) known.add(key);
    }
    return { next, like, unlike, update };
  }

  // Les liens d'extraits expirent : on en redemande un frais au besoin.
  const details = id => jsonp('/track/' + id);

  window.Discover = { create, searchArtists, details, same, trackKey };
})();
