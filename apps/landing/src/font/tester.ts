/* The type tester: an editable line set as large as its box allows. Until
   someone types, it types a few lines by itself; flecks of ink fly off each
   new letter; and it saves what it shows as a PNG. The page's controls set
   the weight, tracking and features on the text, and call `refit` after. */

import { WEIGHT_METRICS } from './glyphs.ts';
import { download, goldOf } from './paint.ts';

/** The lean of the letters, in run per unit of rise, measured on the face's own stems. */
export const LEAN = 0.42;

/** What the tester types by itself until someone takes over. */
const GHOST_LINES = ['Hearthscale', 'Own your Intelligence', 'Type anything'];

/** What Shuffle sets, in turn. */
const SAMPLES = [
  'Own your Intelligence',
  'Your models, your files, your conversations.',
  'AI on your own devices.',
  'The quick brown fox jumps over the lazy dog',
  'Sphinx of black quartz, judge my vow!',
  'How vexingly quick daft zebras jump?',
  'Größe, Übung, Ärger: schön, für, über, Straße.',
  'Où est le café ?',
  '¿Dónde está el niño?',
  'Zażółć gęślą jaźń',
  'Съешь ещё этих мягких булок',
  'Γειά σου Κόσμε',
  'Hearthscale',
];

/** The inks of the tester: the text's colour on the ground's. */
export const INKS = [
  { id: 'gold', name: 'Gold on black', text: 'gold', ground: 'black' },
  { id: 'white', name: 'White on black', text: 'white', ground: 'black' },
  { id: 'on-gold', name: 'Black on gold', text: 'black', ground: 'gold' },
  { id: 'on-white', name: 'Black on white', text: 'black', ground: 'white' },
] as const;

export type Ink = (typeof INKS)[number]['id'];
type Colour = 'gold' | 'black' | 'white';

/** How the text is set, for the saved picture. */
interface Setting {
  weight: number;
  /** Tracking in thousandths of an em. */
  tracking: number;
  calt: boolean;
  ink: Ink;
  /** The file of the weight, to embed in the picture. */
  file: string;
}

interface TesterParts {
  stage: HTMLElement;
  /** The tester's controls; a press there shows the line being typed whole. */
  bar: HTMLElement;
  box: HTMLElement;
  edit: HTMLElement;
  flecks: HTMLCanvasElement;
  calm: boolean;
  /** The ink the text is in now. */
  ink: () => Ink;
  /** The size the text is set at, after every fit. */
  onSize: (px: number) => void;
}

export interface Tester {
  refit: () => void;
  /** Sets the size by hand; `null` fits the text to its box again. */
  setSize: (px: number | null) => void;
  shuffle: () => void;
  save: (setting: Setting) => Promise<void>;
  /** Whether a key pressed now belongs to the tester. */
  wantsKeys: () => boolean;
  /** Puts the caret at the end of the text. */
  takeKeys: () => void;
  dispose: () => void;
}

/** The largest size at which `text` stays inside `box`, set on `text` and returned. */
export function fitText(text: HTMLElement, box: HTMLElement, max: number, min = 12): number {
  const h = box.clientHeight;
  let lo = min;
  let hi = max;
  for (let i = 0; i < 11 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    text.style.fontSize = `${mid}px`;
    if (text.scrollWidth <= text.clientWidth + 1 && text.offsetHeight <= h) lo = mid;
    else hi = mid;
  }
  text.style.fontSize = `${lo}px`;
  return lo;
}

/** The text of `node` as it is broken into lines on screen, with each line's position. */
function readLines(node: HTMLElement): { text: string; left: number; top: number }[] {
  const out: { text: string; left: number; top: number }[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    const value = t.data;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '\n') continue;
      range.setStart(t, i);
      range.setEnd(t, i + 1);
      const rect = range.getClientRects()[0];
      if (!rect) continue;
      const line = out[out.length - 1];
      if (line && Math.abs(line.top - rect.top) < rect.height / 3) line.text += value[i];
      else out.push({ text: value[i] ?? '', left: rect.left, top: rect.top });
    }
  }
  return out;
}

const escapeXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

interface Fleck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  age: number;
  life: number;
}

export function mountTester(parts: TesterParts): Tester {
  const { stage, bar, box, edit, flecks, calm } = parts;
  const stops: (() => void)[] = [];
  let fit = true;
  let size = 120;
  let pristine = true;
  let ghostTimer = 0;
  let ghostTarget = '';
  let sampleAt = -1;
  let inView = false;

  /** The page's ground, white and the mark's gold, as values a canvas takes. */
  const colours = () => {
    const gold = goldOf(edit);
    const ground = getComputedStyle(edit).getPropertyValue('--bg').trim();
    if (!ground) throw new Error('The theme sets no --bg.');
    return { gold, black: ground, white: '#f4f4ef' };
  };
  const inkOf = () => INKS.find((ink) => ink.id === parts.ink()) ?? INKS[0];

  const maxSize = (): number => Math.min(box.clientHeight * 0.82, box.clientWidth * 0.44);
  const refit = (): void => {
    if (!box.clientHeight) return;
    if (fit) size = fitText(edit, box, maxSize());
    else edit.style.fontSize = `${size}px`;
    parts.onSize(Math.round(size));
  };

  const paint = (): void => {
    if (calm) return;
    edit.classList.remove('rb-paint');
    void edit.offsetWidth;
    edit.classList.add('rb-paint');
  };
  const painted = (): void => edit.classList.remove('rb-paint');
  edit.addEventListener('animationend', painted);
  stops.push(() => edit.removeEventListener('animationend', painted));

  const placeCaretAtEnd = (): void => {
    if (document.activeElement !== edit) return;
    const selection = window.getSelection();
    selection?.selectAllChildren(edit);
    selection?.collapseToEnd();
  };

  // ── flecks of ink off each new letter ─────────────────────────────────────
  const particles: Fleck[] = [];
  let fleckRaf = 0;
  const drawFlecks = (): void => {
    fleckRaf = 0;
    const c = flecks.getContext('2d');
    if (!c) return;
    const dpr = flecks.width / (flecks.clientWidth || 1);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, flecks.clientWidth, flecks.clientHeight);
    const all = colours();
    const ink = inkOf().text;
    c.strokeStyle = ink === 'gold' ? all.gold.hi : all[ink];
    c.lineCap = 'round';
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]!;
      p.age += 1;
      if (p.age > p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.93;
      p.vy = p.vy * 0.93 + 0.05;
      c.globalAlpha = 1 - p.age / p.life;
      c.lineWidth = 1 + (1 - p.age / p.life) * 1.4;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x - p.vx * p.len, p.y - p.vy * p.len);
      c.stroke();
    }
    if (particles.length) fleckRaf = requestAnimationFrame(drawFlecks);
    else c.clearRect(0, 0, flecks.clientWidth, flecks.clientHeight);
  };
  const spray = (): void => {
    if (calm) return;
    const text = edit.lastChild;
    if (!(text instanceof Text) || !text.length) return;
    const selection = window.getSelection();
    const end =
      selection?.focusNode === text && selection.focusOffset > 0
        ? selection.focusOffset
        : text.length;
    const range = document.createRange();
    range.setStart(text, end - 1);
    range.setEnd(text, end);
    const rect = range.getClientRects()[0];
    if (!rect) return;
    const origin = stage.getBoundingClientRect();
    const force = Math.min(1.8, 0.55 + rect.height / 240);
    for (let i = 0; i < 14; i++) {
      const up = Math.random() < 0.5 ? -1 : 1;
      const speed = (0.8 + Math.random() * 3.6) * force;
      particles.push({
        x: rect.right - origin.left - Math.random() * rect.width * 0.4,
        y: rect.top - origin.top + rect.height * (0.25 + Math.random() * 0.5),
        vx: up * LEAN * speed + (Math.random() - 0.3) * speed * 0.9,
        vy: -up * speed * (0.5 + Math.random() * 0.5),
        len: 2 + Math.random() * 5,
        age: 0,
        life: 16 + Math.random() * 24,
      });
    }
    if (!fleckRaf) fleckRaf = requestAnimationFrame(drawFlecks);
  };
  stops.push(() => cancelAnimationFrame(fleckRaf));

  // ── the tester types by itself until someone takes over ───────────────────
  const stopGhost = (): void => {
    clearTimeout(ghostTimer);
    ghostTimer = 0;
  };
  stops.push(stopGhost);

  const setGhostText = (text: string): void => {
    edit.textContent = text;
    placeCaretAtEnd();
  };

  /** Stops the self-typing mid-line and shows that line whole. */
  const finishGhost = (): void => {
    if (!ghostTimer) return;
    stopGhost();
    setGhostText(ghostTarget);
    refit();
  };

  const runGhost = (line: number): void => {
    const next = GHOST_LINES[line];
    if (next === undefined) {
      ghostTimer = 0;
      return;
    }
    const typeOn = (at: number): void => {
      if (at >= next.length) {
        ghostTimer = window.setTimeout(() => runGhost(line + 1), 2300);
        return;
      }
      setGhostText(next.slice(0, at + 1));
      spray();
      ghostTimer = window.setTimeout(() => typeOn(at + 1), 62 + Math.random() * 70);
    };
    const erase = (): void => {
      const value = edit.textContent ?? '';
      if (value.length) {
        setGhostText(value.slice(0, -1));
        ghostTimer = window.setTimeout(erase, 24);
        return;
      }
      // The size for the whole line, chosen up front, so the letters land at
      // their final size instead of shrinking as the line grows.
      ghostTarget = next;
      edit.textContent = next;
      refit();
      edit.textContent = '';
      typeOn(0);
    };
    erase();
  };

  /** The first key replaces whatever the tester typed by itself. */
  const onBeforeInput = (e: InputEvent): void => {
    if (pristine) {
      stopGhost();
      pristine = false;
      edit.textContent = '';
    }
    if ((edit.textContent?.length ?? 0) >= 400 && e.inputType.startsWith('insert')) {
      e.preventDefault();
    }
  };
  const onInput = (e: Event): void => {
    refit();
    if ((e as InputEvent).inputType.startsWith('insert')) spray();
  };
  const onPaste = (e: ClipboardEvent): void => {
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') ?? '';
    document.execCommand('insertText', false, text);
  };
  /** A press on the text keeps it, so it can be edited rather than replaced. */
  const onPress = (e: PointerEvent): void => {
    finishGhost();
    pristine = false;
    if (!edit.contains(e.target as Node)) {
      e.preventDefault();
      edit.focus({ preventScroll: true });
      placeCaretAtEnd();
    }
  };
  edit.addEventListener('beforeinput', onBeforeInput);
  edit.addEventListener('input', onInput);
  edit.addEventListener('paste', onPaste);
  stage.addEventListener('pointerdown', onPress);
  bar.addEventListener('pointerdown', finishGhost);
  stops.push(() => {
    bar.removeEventListener('pointerdown', finishGhost);
    edit.removeEventListener('beforeinput', onBeforeInput);
    edit.removeEventListener('input', onInput);
    edit.removeEventListener('paste', onPaste);
    stage.removeEventListener('pointerdown', onPress);
  });

  const sizeFlecks = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    flecks.width = Math.round(stage.clientWidth * dpr);
    flecks.height = Math.round(stage.clientHeight * dpr);
  };
  const resize = new ResizeObserver(() => {
    sizeFlecks();
    // While typing by itself the tester holds the size of the whole line.
    if (!ghostTimer) refit();
  });
  resize.observe(stage);
  stops.push(() => resize.disconnect());

  let ghostStarted = false;
  const seen = new IntersectionObserver(
    (entries) => {
      inView = entries.some((entry) => entry.isIntersecting);
      // With a keyboard, the caret waits in the tester while it is on screen.
      if (window.matchMedia('(hover:hover) and (pointer:fine)').matches) {
        if (inView && document.activeElement === document.body) {
          edit.focus({ preventScroll: true });
          placeCaretAtEnd();
        } else if (!inView && document.activeElement === edit) {
          edit.blur();
        }
      }
      if (!inView || ghostStarted || !pristine) return;
      ghostStarted = true;
      if (calm) return;
      paint();
      ghostTimer = window.setTimeout(() => runGhost(1), 2600);
    },
    { threshold: 0.5 },
  );
  seen.observe(stage);
  stops.push(() => seen.disconnect());

  edit.textContent = calm ? GHOST_LINES[GHOST_LINES.length - 1]! : GHOST_LINES[0]!;
  ghostTarget = edit.textContent;
  sizeFlecks();
  refit();
  edit.dataset.ready = '';

  /** The tester as it shows, written out as a PNG. */
  const save = async (setting: Setting): Promise<void> => {
    const frame = stage.getBoundingClientRect();
    const lines = readLines(edit);
    const metrics = WEIGHT_METRICS[setting.weight];
    if (!metrics || !lines.length) return;
    const fontSize = parseFloat(edit.style.fontSize);
    const ink = INKS.find((each) => each.id === setting.ink) ?? INKS[0];
    const all = colours();
    const paintOf = (colour: Colour) => (colour === 'gold' ? 'url(#gold)' : all[colour]);
    const font = toBase64(await (await fetch(setting.file)).arrayBuffer());
    // A character's box is the face's whole ascent and descent, so its
    // baseline sits at the box top plus the ascent.
    const text = lines
      .map((line) => {
        const baseline = line.top - frame.top + (fontSize * metrics.asc) / 1000;
        return `<text xml:space="preserve" x="${line.left - frame.left}" y="${baseline}">${escapeXml(line.text.trimEnd())}</text>`;
      })
      .join('');
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.width}" height="${frame.height}">` +
      `<defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0" stop-color="${all.gold.hi}"/><stop offset="1" stop-color="${all.gold.lo}"/>` +
      `</linearGradient></defs>` +
      `<style>@font-face{font-family:R;src:url(data:font/woff2;base64,${font})}` +
      `text{font-family:R;font-size:${fontSize}px;letter-spacing:${setting.tracking / 1000}em;` +
      `fill:${paintOf(ink.text)};font-kerning:normal;` +
      `font-feature-settings:"kern" 1,"calt" ${setting.calt ? 1 : 0}}</style>` +
      `<rect width="100%" height="100%" fill="${paintOf(ink.ground)}"/>${text}</svg>`;
    const picture = new Image();
    picture.src = `data:image/svg+xml;base64,${toBase64(new TextEncoder().encode(svg).buffer as ArrayBuffer)}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(frame.width * 2);
    canvas.height = Math.round(frame.height * 2);
    canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) download(blob, 'hearthscale-rebellion.png');
    }, 'image/png');
  };

  return {
    refit,
    setSize: (px) => {
      fit = px === null;
      if (px !== null) size = px;
      refit();
    },
    shuffle: () => {
      stopGhost();
      pristine = false;
      sampleAt = (sampleAt + 1) % SAMPLES.length;
      edit.textContent = SAMPLES[sampleAt]!;
      placeCaretAtEnd();
      refit();
      paint();
    },
    save,
    wantsKeys: () => inView,
    takeKeys: () => {
      edit.focus({ preventScroll: true });
      placeCaretAtEnd();
    },
    dispose: () => stops.forEach((stop) => stop()),
  };
}
