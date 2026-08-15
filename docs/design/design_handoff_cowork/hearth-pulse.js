/* <hearth-pulse> — the Hearthscale five-bar mark as a waiting / thinking indicator.
   Attributes: variant (medley|flame|ember|spark|fan|wave) · state (idle|thinking) · size (mark height px, like <Mark height>)
   Five bars, nothing else: every behaviour only moves the bars the mark already has. */
(() => {
  const XS = [14, 23, 32, 41, 50], REST = [15, 22, 27, 22, 15], FLOOR = 46;
  const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
  const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const ZERO = { hs: 1, b1: 0, b2: 0, b3: 0, op: 1, w: 6, hl: 0 };

  // fn(u, i) -> deltas from the resting bar. hs scales height, b1/b2/b3 bow the bar
  // (offsets in mark units at 34% / 70% / tip), op opacity, w stroke width, hl highlight.
  const V = {
    flame: {
      // bars soften and lick upward, then settle back onto the mark
      env: u => 0.5 - 0.5 * Math.cos((2 * Math.PI * (u % 3.4)) / 3.4),
      fn(u, i) {
        const p = i * 0.9;
        const s = Math.sin(u * 3.1 + p), s2 = Math.sin(u * 5.3 + p * 1.7);
        return { hs: 1 + 0.34 * Math.sin(u * 4.2 + p * 1.3) + 0.1 * s2, b1: 0.2 * s, b2: 1.5 * s + 0.35 * s2, b3: 2.7 * s + 0.9 * s2, op: 0.84 + 0.16 * Math.abs(Math.sin(u * 6 + p)), w: 6 - 1.2 * Math.abs(s), hl: 0 };
      }
    },
    ember: {
      // the quiet one: a slow breath through the five bars
      env: () => 1,
      fn(u, i) {
        const p = i * 0.8, s = Math.sin(u * 1.7 + p * 0.75);
        return { hs: 1 + 0.17 * Math.sin(u * 2.2 + p), b1: 0, b2: 0.45 * s, b3: 0.8 * s, op: 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(u * 2.6 + p * 1.4)), w: 6, hl: 0 };
      }
    },
    spark: {
      // heights hold; a bright ember travels across the bars
      env: () => 1,
      fn(u, i) {
        const pos = ((u * 2.1) % 6.6) - 0.8;
        const g = Math.exp(-((i - pos) ** 2) / 0.55);
        return { hs: 1 + 0.4 * g, b1: 0, b2: 0, b3: 0, op: 0.9 + 0.1 * g, w: 6 + 1.1 * g, hl: 0.85 * g };
      }
    },
    fan: {
      // the mark opens from the feet and closes again
      env: u => 0.5 - 0.5 * Math.cos((2 * Math.PI * (u % 2.8)) / 2.8),
      fn(u, i) {
        const a = (i - 2) * 0.22 * Math.sin(u * 1.9);
        const tip = REST[i] * Math.sin(a);
        return { hs: Math.cos(a), b1: tip * 0.2, b2: tip * 0.62, b3: tip, op: 0.86 + 0.14 * Math.cos(a * 2), w: 6, hl: 0 };
      }
    },
    wave: {
      // a swell running through the bars
      env: () => 1,
      fn(u, i) {
        const ph = u * 3 - i * 0.85, r = 0.5 + 0.5 * Math.sin(ph);
        return { hs: 0.6 + 0.55 * r, b1: 0, b2: 0.35 * Math.sin(ph), b3: 0.6 * Math.sin(ph), op: 0.66 + 0.34 * r, w: 6, hl: 0 };
      }
    }
  };
  const POOL = ['flame', 'ember', 'spark', 'fan', 'wave'];

  const path = (x, hs, b1, b2, b3, i) => {
    const h = REST[i] * hs, top = FLOOR - h;
    return `M ${x} ${FLOOR} C ${(x + b1).toFixed(2)} ${(FLOOR - h * 0.34).toFixed(2)} ${(x + b2).toFixed(2)} ${(FLOOR - h * 0.7).toFixed(2)} ${(x + b3).toFixed(2)} ${top.toFixed(2)}`;
  };
  // one variant's deltas, already scaled by its own envelope
  const enveloped = (k, u, i) => {
    const v = V[k], d = v.fn(u, i), e = v.env(u);
    return { hs: 1 + (d.hs - 1) * e, b1: d.b1 * e, b2: d.b2 * e, b3: d.b3 * e, op: 1 + (d.op - 1) * e, w: 6 + (d.w - 6) * e, hl: d.hl * e };
  };
  const lerp = (a, b, w) => ({ hs: a.hs + (b.hs - a.hs) * w, b1: a.b1 + (b.b1 - a.b1) * w, b2: a.b2 + (b.b2 - a.b2) * w, b3: a.b3 + (b.b3 - a.b3) * w, op: a.op + (b.op - a.op) * w, w: a.w + (b.w - a.w) * w, hl: a.hl + (b.hl - a.hl) * w });

  class HearthPulse extends HTMLElement {
    static get observedAttributes() { return ['variant', 'state', 'size']; }
    connectedCallback() { if (!this.root) this.build(); this.sync(); }
    disconnectedCallback() { cancelAnimationFrame(this.raf); this.raf = 0; }
    attributeChangedCallback() { if (this.root) this.sync(); }
    build() {
      this.mix = 0; this.t0 = performance.now();
      this.cur = POOL[(Math.random() * POOL.length) | 0]; this.nxt = null; this.hold = 3.2; this.fadeAt = 0;
      this.root = this.attachShadow({ mode: 'open' });
      this.root.innerHTML = `<style>:host{display:inline-flex;line-height:0}svg{display:block;overflow:visible;transition:filter .35s ease}</style>
<svg viewBox="1 2 62 48" fill="none" aria-hidden="true"><defs>
<linearGradient id="g" x1="32" y1="12" x2="32" y2="46" gradientUnits="userSpaceOnUse"><stop stop-color="#ffd074"/><stop offset="1" stop-color="#ff9d2e"/></linearGradient>
<linearGradient id="h" x1="32" y1="12" x2="32" y2="46" gradientUnits="userSpaceOnUse"><stop stop-color="#fff4dd"/><stop offset="1" stop-color="#ffd074"/></linearGradient>
</defs><g stroke="url(#g)" stroke-width="6" stroke-linecap="round">${XS.map(() => '<path/>').join('')}</g><g stroke="url(#h)" stroke-width="6" stroke-linecap="round">${XS.map(() => '<path opacity="0"/>').join('')}</g></svg>`;
      this.svg = this.root.querySelector('svg');
      const gs = [...this.root.querySelectorAll('svg > g')];
      this.bars = [...gs[0].children];
      this.hls = [...gs[1].children];
    }
    sync() {
      const s = Number(this.getAttribute('size') || 21);
      this.svg.setAttribute('height', (s * 48 / 36).toFixed(1));
      this.svg.setAttribute('width', (s * 62 / 36).toFixed(1));
      this.draw(performance.now());
      if (!this.raf) this.loop();
    }
    loop() { this.raf = requestAnimationFrame(t => { this.draw(t); this.loop(); }); }
    // the medley: hold one behaviour, then cross-fade into a different one
    schedule(u) {
      const FADE = 1.1;
      if (!this.nxt && u > this.fadeAt + this.hold) {
        let n = this.cur; while (n === this.cur) n = POOL[(Math.random() * POOL.length) | 0];
        this.nxt = n; this.fadeAt = u;
      }
      if (this.nxt && u > this.fadeAt + FADE) { this.cur = this.nxt; this.nxt = null; this.hold = 2.6 + Math.random() * 2.4; this.fadeAt = u; }
      return this.nxt ? smooth((u - this.fadeAt) / FADE) : 0;
    }
    draw(now) {
      const on = this.getAttribute('state') === 'thinking';
      const u = (now - this.t0) / 1000;
      this.mix += ((on ? 1 : 0) - this.mix) * 0.09;
      const m = smooth(this.mix);
      const key = this.getAttribute('variant') || 'medley';
      let get;
      if (V[key]) { get = i => enveloped(key, u, i); }
      else { const w = this.schedule(u), a = this.cur, b = this.nxt; get = i => w ? lerp(enveloped(a, u, i), enveloped(b, u, i), w) : enveloped(a, u, i); }
      let live = 0;
      for (let i = 0; i < 5; i++) {
        const d = get(i);
        live = Math.max(live, Math.abs(d.hs - 1) + Math.abs(1 - d.op));
        const hs = 1 + (d.hs - 1) * m, b = this.bars[i];
        b.setAttribute('d', path(XS[i], hs, d.b1 * m, d.b2 * m, d.b3 * m, i));
        b.setAttribute('opacity', (1 + (d.op - 1) * m).toFixed(3));
        b.setAttribute('stroke-width', (6 + (d.w - 6) * m).toFixed(2));
        const hl = this.hls[i];
        hl.setAttribute('d', b.getAttribute('d'));
        hl.setAttribute('opacity', (d.hl * m).toFixed(3));
        hl.setAttribute('stroke-width', b.getAttribute('stroke-width'));
      }
      const glow = m * clamp01(live * 1.6);
      this.svg.style.filter = glow > 0.01 ? `drop-shadow(0 0 ${(4 * glow).toFixed(2)}px rgba(255,157,46,${(0.42 * glow).toFixed(3)}))` : 'none';
      if (!on && this.mix < 0.002) { this.mix = 0; cancelAnimationFrame(this.raf); this.raf = 0; this.rest(); }
    }
    rest() {
      for (let i = 0; i < 5; i++) {
        this.bars[i].setAttribute('d', path(XS[i], 1, 0, 0, 0, i));
        this.bars[i].setAttribute('opacity', '1');
        this.bars[i].setAttribute('stroke-width', '6');
        this.hls[i].setAttribute('opacity', '0');
      }
      this.svg.style.filter = 'none';
    }
  }
  customElements.define('hearth-pulse', HearthPulse);
})();
