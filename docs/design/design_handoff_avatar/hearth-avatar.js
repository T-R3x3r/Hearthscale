/* <hearth-avatar> — the Hearthscale five-bar mark as a character avatar.
   The five bars never leave their columns: they only change height, bow, width,
   opacity and (outer two only) a small lean. Expression is carried by two eyes
   punched THROUGH the second and fourth bar as true holes (mask), inset so a rim
   of gold stays on every side. No mouth — brows + eyes only.
   Attributes:
     shape       mark | flame | ember | spark | fan | wave | face
     expression  neutral|happy|sad|surprised|sleepy|thinking|alert|love|wink  (shape="face")
     colorway    ember|coral|rose|berry|violet|sapphire|sky|teal|moss|slate
     size        px height of the mark */
(() => {
  const XS = [14, 23, 32, 41, 50], REST = [15, 22, 27, 22, 15], FLOOR = 46;
  const bar = (x, a, len, b1 = 0, b2 = 0, b3 = 0, w = 6, op = 1) => ({ x, y: FLOOR, a, len, b1, b2, b3, w, op });

  const SHAPES = {
    mark: () => XS.map((x, i) => bar(x, 0, REST[i])),
    flame: (u) => XS.map((x, i) => {
      const p = i * 0.9, s = Math.sin(u * 3.1 + p), s2 = Math.sin(u * 5.3 + p * 1.7);
      return bar(x, 0, REST[i] * (1 + 0.3 * Math.sin(u * 4.2 + p * 1.3) + 0.09 * s2), 0.2 * s, 1.5 * s + 0.35 * s2, 2.7 * s + 0.9 * s2, 6 - 1.2 * Math.abs(s), 0.84 + 0.16 * Math.abs(Math.sin(u * 6 + p)));
    }),
    ember: (u) => XS.map((x, i) => {
      const p = i * 0.8, s = Math.sin(u * 1.7 + p * 0.75);
      return bar(x, 0, REST[i] * (1 + 0.17 * Math.sin(u * 2.2 + p)), 0, 0.45 * s, 0.8 * s, 6, 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(u * 2.6 + p * 1.4)));
    }),
    spark: (u) => XS.map((x, i) => {
      const pos = ((u * 2.1) % 6.6) - 0.8, g = Math.exp(-((i - pos) ** 2) / 0.55);
      return bar(x, 0, REST[i] * (1 + 0.4 * g), 0, 0, 0, 6 + 1.1 * g, 0.9 + 0.1 * g);
    }),
    fan: (u) => XS.map((x, i) => {
      const a = (i - 2) * 0.22 * Math.sin(u * 1.9), tip = REST[i] * Math.sin(a);
      return bar(x, 0, REST[i] * Math.cos(a), tip * 0.2, tip * 0.62, tip, 6, 0.86 + 0.14 * Math.cos(a * 2));
    }),
    wave: (u) => XS.map((x, i) => {
      const ph = u * 3 - i * 0.85, r = 0.5 + 0.5 * Math.sin(ph);
      return bar(x, 0, REST[i] * (0.6 + 0.55 * r), 0, 0.35 * Math.sin(ph), 0.6 * Math.sin(ph), 6, 0.66 + 0.34 * r);
    })
  };
  const ALT_SHAPES = ['flame', 'ember', 'spark', 'fan', 'wave'];

  // eye hole: w ≤ 3.6 so ~1.2 of gold rim survives either side of the 6-wide bar
  const eye = (w, h, cy) => ({ w, h, cy });
  /* browLean: degrees the outer bars tip outward(+)/inward(−) · browLen/midLen: bar heights */
  const F = (browLean, browLen, midLen, eyeL, eyeR) => ({
    bars: [bar(XS[0], -browLean, browLen), bar(XS[1], 0, REST[1]), bar(XS[2], 0, midLen), bar(XS[3], 0, REST[3]), bar(XS[4], browLean, browLen)],
    eyeL, eyeR
  });
  const FACE = {
    neutral: () => F(0, 15, 27, eye(3.4, 6, 33), eye(3.4, 6, 33)),
    happy: () => F(-7, 13, 29, eye(3.4, 2.4, 32), eye(3.4, 2.4, 32)),
    sad: () => F(8, 17, 23, eye(3.4, 5, 35), eye(3.4, 5, 35)),
    surprised: () => F(-2, 19, 30, eye(3.6, 9.5, 32), eye(3.6, 9.5, 32)),
    sleepy: () => F(-5, 10, 21, eye(3.4, 1.4, 34), eye(3.4, 1.4, 34)),
    thinking: () => F(8, 17, 25, eye(3.4, 4, 31), eye(3.4, 7, 34)),
    alert: () => F(-8, 19, 29, eye(3.6, 7.5, 31), eye(3.6, 7.5, 31)),
    love: () => F(-8, 13, 28, eye(3.6, 3, 32), eye(3.6, 3, 32)),
    wink: () => F(-6, 14, 28, eye(3.4, 1.2, 33), eye(3.6, 7, 32))
  };
  const EXPRESSIONS = Object.keys(FACE);

  /* every colorway is the same three-stop fade as the gold mark: light crown → body → deep foot */
  const COLORWAYS = {
    ember: ['#fff0c9', '#ffd074', '#ff9d2e'], coral: ['#ffe6d2', '#ffab86', '#ff5a3c'],
    rose: ['#ffe1ec', '#ff9ec4', '#ef4f92'], berry: ['#fbe0ff', '#e192f5', '#b23bd6'],
    violet: ['#ece2ff', '#b79bff', '#7c53e6'], sapphire: ['#e0ebff', '#93b4ff', '#4a6fe8'],
    sky: ['#dcf5ff', '#7fd4f5', '#2ea0d8'], teal: ['#d8fbf2', '#6fe3cb', '#1fae94'],
    moss: ['#eef9d8', '#aede7f', '#63ad3e'], slate: ['#f2f4f7', '#c2c9d4', '#8a94a6']
  };

  let uid = 0;
  const flat = () => XS.map((x, i) => bar(x, 0, REST[i]));
  const NOEYE = { w: 3.4, h: 0, cy: 33 };

  class HearthAvatar extends HTMLElement {
    static get observedAttributes() { return ['shape', 'expression', 'colorway', 'size']; }
    connectedCallback() { if (!this.root) this.build(); this.sync(); }
    disconnectedCallback() { cancelAnimationFrame(this.raf); this.raf = 0; }
    attributeChangedCallback() { if (this.root) this.sync(); }
    build() {
      const id = 'ha' + (uid++);
      this.gid = id + 'g'; this.mid = id + 'm';
      this.root = this.attachShadow({ mode: 'open' });
      this.root.innerHTML = `<style>:host{display:inline-flex;line-height:0}svg{display:block;overflow:visible}</style>
<svg viewBox="1 2 62 48" fill="none" aria-hidden="true"><defs>
<linearGradient id="${this.gid}" x1="32" y1="12" x2="32" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff0c9"/><stop offset="0.42" stop-color="#ffd074"/><stop offset="1" stop-color="#ff9d2e"/></linearGradient>
<mask id="${this.mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
<g stroke="#fff" stroke-linecap="round" fill="none">${'<path/>'.repeat(5)}</g>
<rect class="eyeL" fill="#000" rx="1.7"/><rect class="eyeR" fill="#000" rx="1.7"/></mask>
</defs><rect x="0" y="0" width="64" height="64" fill="url(#${this.gid})" mask="url(#${this.mid})"/></svg>`;
      this.svg = this.root.querySelector('svg');
      this.stops = [...this.root.querySelectorAll('stop')];
      this.bars = [...this.root.querySelectorAll('mask path')];
      this.eL = this.root.querySelector('.eyeL'); this.eR = this.root.querySelector('.eyeR');
      this.cur = flat();
      this.cL = { ...NOEYE }; this.cR = { ...NOEYE };
      this.blinkAt = 2 + Math.random() * 3;
      this.t0 = performance.now();
    }
    sync() {
      const s = Number(this.getAttribute('size') || 36);
      this.svg.setAttribute('height', (s * 48 / 36).toFixed(1));
      this.svg.setAttribute('width', (s * 62 / 36).toFixed(1));
      const c = COLORWAYS[this.getAttribute('colorway')] || COLORWAYS.ember;
      c.forEach((col, i) => this.stops[i].setAttribute('stop-color', col));
      if (!this.raf) this.loop();
    }
    loop() { this.raf = requestAnimationFrame(t => { this.tick(t); this.loop(); }); }
    tick(now) {
      const u = (now - this.t0) / 1000;
      const shape = this.getAttribute('shape') || 'mark';
      const expr = this.getAttribute('expression') || 'neutral';
      let tBars, tL, tR;
      if (shape === 'face') {
        const f = (FACE[expr] || FACE.neutral)();
        tBars = f.bars; tL = f.eyeL; tR = f.eyeR;
        if (expr !== 'sleepy' && expr !== 'wink') {
          if (u > this.blinkAt && u < this.blinkAt + 0.11) { tL = { ...tL, h: 1.1 }; tR = { ...tR, h: 1.1 }; }
          else if (u > this.blinkAt + 0.26) this.blinkAt = u + 2.5 + Math.random() * 3.5;
        }
        const sway = 0.35 * Math.sin(u * 1.1);
        tBars = tBars.map((b, i) => i === 0 || i === 4 ? { ...b, a: b.a + (i === 0 ? -sway : sway) } : b);
      } else {
        tBars = (SHAPES[shape] || SHAPES.mark)(u); tL = NOEYE; tR = NOEYE;
      }
      const k = 0.16;
      for (let i = 0; i < 5; i++) {
        const c = this.cur[i], t = tBars[i];
        for (const p of ['a', 'len', 'b1', 'b2', 'b3', 'w', 'op']) c[p] += (t[p] - c[p]) * k;
        const d = `M0 0 C ${c.b1.toFixed(2)} ${(-c.len * 0.34).toFixed(2)} ${c.b2.toFixed(2)} ${(-c.len * 0.7).toFixed(2)} ${c.b3.toFixed(2)} ${(-c.len).toFixed(2)}`;
        const b = this.bars[i];
        b.setAttribute('d', d);
        b.setAttribute('transform', `translate(${c.x} ${FLOOR}) rotate(${c.a.toFixed(2)})`);
        b.setAttribute('stroke-width', Math.max(0.5, c.w).toFixed(2));
        b.setAttribute('opacity', Math.max(0, Math.min(1, c.op)).toFixed(3));
      }
      const le = (c, t) => { c.w += (t.w - c.w) * k; c.h += (t.h - c.h) * k; c.cy += (t.cy - c.cy) * k; };
      le(this.cL, tL); le(this.cR, tR);
      const paint = (el, x, c) => {
        el.setAttribute('x', (x - c.w / 2).toFixed(2)); el.setAttribute('y', (c.cy - c.h / 2).toFixed(2));
        el.setAttribute('width', c.w.toFixed(2)); el.setAttribute('height', Math.max(0, c.h).toFixed(2));
      };
      paint(this.eL, XS[1], this.cL); paint(this.eR, XS[3], this.cR);
    }
  }
  window.HearthAvatarMeta = { shapes: ['mark', ...ALT_SHAPES, 'face'], altShapes: ALT_SHAPES, expressions: EXPRESSIONS, colorways: COLORWAYS };
  if (!customElements.get('hearth-avatar')) customElements.define('hearth-avatar', HearthAvatar);
})();
