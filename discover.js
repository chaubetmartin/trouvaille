// Trouve des titres proches des goûts choisis, via l'API publique de Deezer.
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

  async function resolve(seed) {
    if (seed.id) return seed.id;
    const hits = (await cached('/search/artist', { q: seed.name, limit: 5 })).data;
    const hit = hits.find(a => same(a.name, seed.name));
    if (hit) seed.id = hit.id;
    return hit?.id;
  }

  function pick(list, weight) {
    let r = Math.random() * list.reduce((s, x) => s + weight(x), 0);
    return list.find(x => (r -= weight(x)) < 0) || list.at(-1);
  }

  // seeds : [{name, id?, weight}] ; known : clés des titres déjà connus ;
  // seen : clés déjà proposées ; blocked : ids d'artistes refusés.
  function create({ seeds, known, seen, blocked }) {
    const pool = seeds.map(s => ({ ...s }));
    const seedNames = new Set(pool.map(s => norm(s.name)));
    const recent = [];

    async function attempt() {
      const seed = pick(pool, s => s.weight);
      const id = await resolve(seed);
      if (!id) { drop(seed); return null; }
      let artists = (await cached('/artist/' + id + '/related', { limit: 25 })).data;
      // Une fois sur quatre, on va un cran plus loin pour varier.
      if (artists.length && Math.random() < .25) {
        const hop = artists[Math.floor(Math.random() * artists.length)];
        const further = (await cached('/artist/' + hop.id + '/related', { limit: 25 })).data;
        if (further.length) artists = further;
      }
      artists = artists.filter(a => !seedNames.has(norm(a.name)) && !blocked.has(a.id) && !recent.includes(a.id));
      if (!artists.length) { weaken(seed); return null; }
      const artist = artists[Math.floor(Math.random() * artists.length)];
      const tracks = (await cached('/artist/' + artist.id + '/top', { limit: 20 })).data.filter(t => {
        const key = trackKey(t.artist.name, t.title);
        return t.preview && !known.has(key) && !seen.has(key);
      });
      if (!tracks.length) { weaken(seed); return null; }
      const t = tracks[Math.floor(Math.random() * tracks.length)];
      const key = trackKey(t.artist.name, t.title);
      seen.add(key);
      recent.push(artist.id);
      if (recent.length > 10) recent.shift();
      return {
        id: t.id, key, title: t.title, artist: t.artist.name, artistId: t.artist.id,
        cover: t.album.cover_big || '', thumb: t.album.cover_medium || t.album.cover_small || '',
        preview: t.preview, why: seed.name
      };
    }
    const weaken = seed => { seed.weight *= .6; };
    const drop = seed => { const i = pool.indexOf(seed); if (i >= 0) pool.splice(i, 1); };

    async function next() {
      let error = null;
      for (let i = 0; i < 14 && pool.length; i++) {
        try {
          const t = await attempt();
          if (t) return t;
        } catch (e) {
          error = e;
          await new Promise(ok => setTimeout(ok, 700));
          if (i >= 3) throw e;
        }
      }
      if (error) throw error;
      return null;
    }
    // Un titre gardé oriente la suite vers son artiste.
    function like(track) {
      if (seedNames.has(norm(track.artist))) return;
      seedNames.add(norm(track.artist));
      const average = pool.reduce((s, x) => s + x.weight, 0) / (pool.length || 1) || 1;
      pool.push({ id: track.artistId, name: track.artist, weight: average * 2 });
    }
    return { next, like };
  }

  // Les liens d'extraits expirent : on en redemande un frais au besoin.
  const details = id => jsonp('/track/' + id);

  window.Discover = { create, searchArtists, details, same, trackKey };
})();
