// Fond animé : une cheminée. Le décor est dessiné une seule fois ; seules les
// flammes bougent, dans un petit canvas WebGL agrandi, pour ménager la batterie.
(() => {
  const FPS = 30, BASE = 130; // BASE : hauteur du foyer au-dessus du menu, en px
  const root = document.getElementById('fire');
  const [wall, flames, logs] = root.children;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let animated = localStorage.getItem('trouvaille.fire') !== 'off';

  // ---------- Décor ----------
  function rng(seed) { return () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0) >>> 0) / 4294967296; }
  const fit = (canvas, w, h, scale) => {
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    return c;
  };
  const size = (w, h) => Math.min(w * .5, h * .4, 330);

  function brick(c, x, y, w, h, rand, hue, light) {
    c.fillStyle = `hsl(${hue + rand() * 8} ${38 + rand() * 14}% ${light + rand() * 5}%)`;
    c.beginPath(); c.roundRect(x, y, w, h, 3); c.fill();
    c.fillStyle = 'rgb(255 190 130 / .07)'; c.fillRect(x + 2, y, w - 4, 2);
    c.fillStyle = 'rgb(0 0 0 / .22)'; c.fillRect(x + 2, y + h - 3, w - 4, 3);
    for (let i = 0; i < 5; i++) {
      c.fillStyle = `rgb(0 0 0 / ${rand() * .16})`;
      c.fillRect(x + rand() * w * .8, y + rand() * h * .8, 3 + rand() * w * .2, 2 + rand() * 4);
    }
  }

  function drawWall(w, h, scale) {
    const c = fit(wall, w, h, scale), rand = rng(7);
    const floor = h - BASE + 26, open = Math.min(w - 36, 860), left = (w - open) / 2, beam = 34;
    c.fillStyle = '#0d0503'; c.fillRect(0, 0, w, h);
    // Fond du foyer
    for (let y = beam, r = 0; y < floor; y += 30, r++)
      for (let x = left - (r % 2) * 36; x < left + open; x += 72) brick(c, x + 1, y + 1, 70, 28, rand, 12, 13);
    // Lumière du feu sur les briques, ombre au-dessus
    let g = c.createRadialGradient(w / 2, floor, 20, w / 2, floor, size(w, h) * 2.3);
    g.addColorStop(0, 'rgb(255 120 30 / .42)'); g.addColorStop(.5, 'rgb(190 60 12 / .16)'); g.addColorStop(1, 'rgb(6 2 1 / .6)');
    c.fillStyle = g; c.fillRect(left, 0, open, floor);
    // Sol en pierre
    g = c.createLinearGradient(0, floor, 0, h);
    g.addColorStop(0, '#6b3517'); g.addColorStop(.25, '#3a1c0e'); g.addColorStop(1, '#1d0d07');
    c.fillStyle = g; c.fillRect(0, floor, w, h - floor);
    c.strokeStyle = 'rgb(0 0 0 / .35)'; c.lineWidth = 2;
    for (let i = -6; i <= 6; i++) { c.beginPath(); c.moveTo(w / 2 + i * 74, floor); c.lineTo(w / 2 + i * 118, h); c.stroke(); }
    // Montants en brique claire
    for (const side of [0, 1]) {
      const x0 = side ? left + open : 0, x1 = side ? w : left;
      c.save(); c.beginPath(); c.rect(x0, 0, x1 - x0, floor + 8); c.clip();
      c.fillStyle = '#1a0b06'; c.fillRect(x0, 0, x1 - x0, h);
      for (let y = beam, r = 0; y < floor + 8; y += 38, r++)
        for (let x = side ? x0 - (r % 2) * 46 : x1 + (r % 2) * 46 - 92; side ? x < x1 : x > x0 - 92; x += side ? 92 : -92)
          brick(c, x + 1, y + 1, 90, 36, rand, 14, 19);
      const edge = side ? x0 : x1, far = side ? Math.min(x1, x0 + 360) : Math.max(x0, x1 - 360);
      g = c.createLinearGradient(edge, 0, far, 0);
      g.addColorStop(0, 'rgb(255 140 50 / .12)'); g.addColorStop(1, 'rgb(10 4 2 / .5)');
      c.fillStyle = g; c.fillRect(x0, 0, x1 - x0, h);
      c.restore();
      c.fillStyle = 'rgb(0 0 0 / .5)'; c.fillRect(side ? edge - 7 : edge, beam, 7, floor - beam);
    }
    // Poutre
    g = c.createLinearGradient(0, 0, 0, beam);
    g.addColorStop(0, '#4a2814'); g.addColorStop(.7, '#6d3d1d'); g.addColorStop(1, '#8a4c20');
    c.fillStyle = g; c.fillRect(0, 0, w, beam);
    for (let i = 0; i < 26; i++) {
      const y = rand() * beam;
      c.strokeStyle = `rgb(30 12 4 / ${.15 + rand() * .25})`; c.lineWidth = .6 + rand() * 1.4;
      c.beginPath(); c.moveTo(0, y);
      c.bezierCurveTo(w * .3, y + rand() * 8 - 4, w * .7, y + rand() * 8 - 4, w, y + rand() * 4 - 2); c.stroke();
    }
    g = c.createLinearGradient(0, beam, 0, beam + 36);
    g.addColorStop(0, 'rgb(0 0 0 / .75)'); g.addColorStop(1, 'rgb(0 0 0 / 0)');
    c.fillStyle = g; c.fillRect(0, beam, w, 36);
  }

  function log(c, x, y, len, r, angle, seed) {
    const rand = rng(seed);
    c.save(); c.translate(x, y); c.rotate(angle);
    let g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#8a4a20'); g.addColorStop(.35, '#4b2611'); g.addColorStop(1, '#170a05');
    c.fillStyle = g; c.beginPath(); c.roundRect(-len / 2, -r, len, r * 2, r * .7); c.fill(); c.clip();
    for (let i = 0; i < 34; i++) { // écorce
      const px = (rand() - .5) * len, py = (rand() - .5) * 2 * r;
      c.strokeStyle = `rgb(12 5 2 / ${.25 + rand() * .4})`; c.lineWidth = 1 + rand() * 2;
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + 18 + rand() * 44, py + rand() * 5 - 2.5); c.stroke();
    }
    c.shadowColor = '#ff6a10'; c.shadowBlur = 9;
    for (let i = 0; i < 13; i++) { // braises
      const px = (rand() - .5) * len * .75, py = (rand() - .15) * r;
      c.strokeStyle = `hsl(${16 + rand() * 20} 100% ${50 + rand() * 12}% / ${.5 + rand() * .5})`; c.lineWidth = 1 + rand() * 2;
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + 7 + rand() * 9, py + rand() * 8 - 4); c.lineTo(px + 16 + rand() * 18, py + rand() * 8 - 4); c.stroke();
    }
    c.restore();
    c.save(); c.translate(x, y); c.rotate(angle); // coupe du bois
    const e = (len / 2 - r * .45) * (seed % 2 ? 1 : -1);
    for (const [k, color] of [[1, '#3b1c0c'], [.86, '#b5713a'], [.64, '#9a5a2b'], [.52, '#b5713a'], [.3, '#8a4d23'], [.18, '#a9662f']]) {
      c.fillStyle = color; c.beginPath(); c.ellipse(e, 0, r * .55 * k, r * k, 0, 0, 7); c.fill();
    }
    c.restore();
  }

  function drawLogs(w, h, scale) {
    const c = fit(logs, w, h, scale), s = size(w, h), y = h - BASE + 16, r = s * .1;
    const g = c.createRadialGradient(w / 2, y + r, 4, w / 2, y + r, s * 1.05);
    g.addColorStop(0, 'rgb(255 120 30 / .55)'); g.addColorStop(1, 'rgb(255 90 10 / 0)');
    c.save(); c.translate(0, (y + r) * .82); c.scale(1, .18); c.fillStyle = g; c.fillRect(0, 0, w, h * 6); c.restore();
    log(c, w / 2 - s * .3, y - r * .5, s * 1.05, r * .92, .2, 12);
    log(c, w / 2 + s * .32, y - r * .4, s * 1.05, r * .92, -.22, 21);
    log(c, w / 2, y + r * .35, s * 1.35, r, .02, 33);
  }

  // ---------- Flammes ----------
  const FRAGMENT = `
precision highp float;
uniform vec2 size; uniform float scale, base, time;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; }
  return v;
}
// Une langue de feu : large en bas, effilée en haut, déchirée par le bruit qui monte.
float tongue(vec2 p, float x, float w, float h, float seed){
  p.x -= x;
  if (p.y < -.1) return 0.;
  float y = p.y / h, up = max(y, 0.);
  p.x += (noise(vec2(seed, p.y * 1.7 - time * 1.5)) - .5) * .42 * up;
  float n = fbm(vec2(p.x * 4.2 + seed, p.y * 2.3 - time * 2.4));
  float width = w * (1. - up * .82) * smoothstep(-.1, .1, p.y);
  float body = 1. - abs(p.x) / max(width, .001);
  return clamp(body * 1.25 + (n - .5) * (1.5 + up * 2.6) - up * up * .95, 0., 1.);
}
void main(){
  vec2 px = gl_FragCoord.xy / scale;
  vec2 p = vec2(px.x - size.x * .5, px.y - base) / min(min(size.x * .5, size.y * .4), 330.);
  float gust = noise(vec2(time * .7, 3.));
  float f = 0.;
  if (p.y < 2.2 && abs(p.x) < 1.3) {
    f = tongue(p, 0., .5, 1.45 + gust * .4, 1.);
    f = max(f, tongue(p, -.34, .36, 1. + noise(vec2(time * .9, 9.)) * .4, 7.3));
    f = max(f, tongue(p, .36, .36, 1.05 + noise(vec2(time * .8, 21.)) * .4, 13.7));
    f = max(f, tongue(p, -.62, .2, .55 + gust * .3, 19.1));
    f = max(f, tongue(p, .64, .2, .6 + gust * .25, 27.9));
  }
  f = smoothstep(.06, .95, f) * smoothstep(1.75, 1.2, p.y);
  float cool = clamp(1. - p.y * .42, .45, 1.); // plus orange vers la pointe
  vec3 color = vec3(1.25 * f, .84 * pow(f, 1.8) * cool, .42 * pow(f, 4.5) * cool);
  float alpha = smoothstep(0., .5, f) * .85;
  // Lueur vacillante sur les murs
  float flicker = .75 + .25 * noise(vec2(time * 3., 40.)) + .15 * gust;
  float glow = flicker * exp(-dot(p * vec2(.95, .75) - vec2(0., .25), p * vec2(.95, .75) - vec2(0., .25)) * 1.5);
  color += vec3(.34, .115, .025) * glow;
  // Étincelles
  for (int i = 0; i < 9; i++) {
    float k = float(i), life = fract(time * (.13 + .06 * hash(vec2(k, 2.))) + hash(vec2(k, 5.)));
    float turn = floor(time * (.13 + .06 * hash(vec2(k, 2.))) + hash(vec2(k, 5.)));
    vec2 q = vec2((hash(vec2(k, turn)) - .5) * 1.1 + sin(life * 9. + k) * .09, life * 2.5);
    float d = length(p - q);
    color += vec3(1., .5, .14) * (1. - life) * smoothstep(.019, .004, d) * step(px.y, size.y - 34.);
  }
  gl_FragColor = vec4(min(color, 1.), alpha);
}`;

  let gl = null, uniforms, scale = 1;
  function initGL() {
    gl = flames.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0, 1); }'], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'a');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(program)); gl = null; return; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    uniforms = Object.fromEntries(['size', 'scale', 'base', 'time'].map(n => [n, gl.getUniformLocation(program, n)]));
  }

  let w = 0, h = 0, clock = 20, last = 0, frame = 0;
  function render() {
    if (!gl || gl.isContextLost()) return;
    gl.uniform1f(uniforms.time, clock);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const elapsed = now - last;
    if (elapsed < 1000 / FPS - 4) return;
    last = now;
    clock += Math.min(elapsed, 100) / 1000;
    render();
  }
  function update() {
    cancelAnimationFrame(frame); frame = 0;
    if (animated && !still.matches && !document.hidden && gl) { last = performance.now(); frame = requestAnimationFrame(tick); }
    else render();
  }
  function resize() {
    const nw = root.clientWidth, nh = root.clientHeight;
    if (!nw || !nh || (nw === w && nh === h)) return;
    w = nw; h = nh;
    const sharp = Math.min(devicePixelRatio || 1, 2);
    drawWall(w, h, sharp); drawLogs(w, h, sharp);
    if (gl) {
      scale = Math.min(1, Math.sqrt(150000 / (w * h))); // environ 150 000 pixels, quel que soit l'écran
      flames.width = Math.round(w * scale); flames.height = Math.round(h * scale);
      gl.viewport(0, 0, flames.width, flames.height);
      gl.uniform2f(uniforms.size, w, h); gl.uniform1f(uniforms.scale, scale); gl.uniform1f(uniforms.base, BASE - 22);
      render();
    }
  }

  initGL();
  resize();
  update();
  new ResizeObserver(resize).observe(root);
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);
  flames.addEventListener('webglcontextlost', e => e.preventDefault());
  flames.addEventListener('webglcontextrestored', () => { initGL(); w = 0; resize(); update(); });

  window.Fire = {
    get on() { return animated; },
    toggle() { animated = !animated; localStorage.setItem('trouvaille.fire', animated ? 'on' : 'off'); update(); }
  };
})();
