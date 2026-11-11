import {
  Button,
  ChevronRightGlyph,
  Chip,
  DownloadGlyph,
  GoGlyph,
  SegmentedControl,
  TextInput,
  ThemeRoot,
  Toggle,
} from '@hearthscale/ui';
import { Slider } from '@hearthscale/ui/kit';
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Wordmark } from '../Wordmark.tsx';
import lightFile from './fonts/hearthscale-rebellion-light.woff2';
import regularFile from './fonts/hearthscale-rebellion-regular.woff2';
import boldFile from './fonts/hearthscale-rebellion-bold.woff2';
import blackFile from './fonts/hearthscale-rebellion-black.woff2';
import { DRAWN_FORMS, GLYPH_GROUPS, SET_LINES, SWASH_FORMS, WEIGHT_METRICS } from './glyphs.ts';
import { mountDrift, mountStory, mountWipe, mountZoom, pinnedStages } from './motion.ts';
import { FAMILY, brushMask } from './paint.ts';
import { mountPlaces, type Places as PlacesEngine } from './places.ts';
import teeBlack from './pictures/tee-black.webp';
import teeWhite from './pictures/tee-white.webp';
import { INKS, mountTester, type Ink, type Tester as TesterEngine } from './tester.ts';
import { mountWall, type Paint, type Wall } from './wall.ts';

const DOWNLOAD = '/downloads/hearthscale-rebellion.zip';
const AUTHOR = 'Simon Ole Wagenfuehrer';
const COMMERCIAL = 'simon@wagenfuehrer.com';
const LICENCE = 'https://creativecommons.org/licenses/by-nc/4.0/';

/** What goes on the wall and on every surface until someone types. */
const FIRST_PHRASE = 'Own your Intelligence';

const WEIGHTS = [
  { value: '300', label: 'Light', file: lightFile },
  { value: '400', label: 'Regular', file: regularFile },
  { value: '700', label: 'Bold', file: boldFile },
  { value: '900', label: 'Black', file: blackFile },
] as const;
type Weight = (typeof WEIGHTS)[number]['value'];

const CANS: readonly { paint: Paint; name: string }[] = [
  { paint: 'gold', name: 'Gold' },
  { paint: 'white', name: 'White' },
  { paint: 'black', name: 'Black' },
];

const ROWS = [
  { weight: 300, name: 'Light', text: 'Own your Intelligence' },
  { weight: 400, name: 'Regular', text: 'Run AI on your own devices' },
  { weight: 700, name: 'Bold', text: 'Your models, your files' },
  { weight: 900, name: 'Black', text: 'Your conversations. Yours.' },
];

const HELLOS: readonly (readonly (readonly [string, string])[])[] = [
  [
    ['Hello', 'English'],
    ['Hallo', 'German'],
    ['Bonjour', 'French'],
  ],
  [
    ['Привет', 'Russian'],
    ['Hola', 'Spanish'],
    ['Olá', 'Portuguese'],
    ['Ciao', 'Italian'],
  ],
  [
    ['Γειά σου', 'Greek'],
    ['Cześć', 'Polish'],
    ['Ahoj', 'Czech'],
  ],
  [
    ['Merhaba', 'Turkish'],
    ['Вітаю', 'Ukrainian'],
    ['Szia', 'Hungarian'],
    ['Hej', 'Swedish'],
  ],
  [
    ['Grüß Gott', 'Austrian German'],
    ['Здравей', 'Bulgarian'],
  ],
  [
    ['Bună', 'Romanian'],
    ['Góðan dag', 'Icelandic'],
    ['Tere', 'Estonian'],
    ['Hei', 'Finnish'],
  ],
  [
    ['Здраво', 'Serbian'],
    ['Sveiki', 'Lithuanian'],
    ['Goeiedag', 'Dutch'],
  ],
];

/** The letters shown beside their contextual alternates. */
const FORM_LETTERS = ['e', 'a', 'n', 'S'];

const FACTS: readonly (readonly [string, string])[] = [
  ['Family', 'Hearthscale Rebellion'],
  ['Classification', 'Brush script, display'],
  ['Best for', 'Wordmarks and short phrases, set large'],
  ['Weights', 'Light 300, Regular 400, Bold 700 and Black 900'],
  ['Version', '1.011'],
  ['Glyphs', '651 in each weight'],
  ['OpenType features', 'Contextual alternates (calt) and kerning (kern)'],
  ['Format', 'OpenType (CFF), four files'],
  [
    'Language support',
    'Every European language in the Latin alphabet, Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian and modern Greek',
  ],
];

/** The phrase on the wall and the surfaces, and where it was typed. */
interface Phrase {
  text: string;
  from: 'wall' | 'places';
}

/** Settles once the face's weight has loaded. */
const face = (weight = 400): Promise<unknown> =>
  document.fonts.load(`${weight} 64px '${FAMILY}'`, 'Hearthscale');

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const char = (code: number): string => String.fromCodePoint(code);

/** A glyph's code point, as Unicode writes it. */
const codePoint = (glyph: string): string =>
  `U+${glyph.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;

/** What a contextual alternate is for, from the suffix of its glyph name. */
function formName(letter: string, suffix: string): string {
  if (suffix.includes('swsh')) {
    return suffix.includes('nar')
      ? `${letter}, swash capital with a shortened arm`
      : `${letter}, swash capital for the start of a word`;
  }
  if (suffix.includes('nar')) return `${letter} with a shortened arm, before a lowercase letter`;
  if (suffix.startsWith('w')) return `${letter}, an alternate of the Hearthscale wordmark`;
  if (suffix.startsWith('t')) return `${letter}, an alternate of the tagline`;
  return letter;
}

/** Keeps a phrase on one line with no wrap inside a word. */
const fitLine = (line: HTMLElement, width: number, cap: number): void => {
  line.style.display = 'inline-block';
  line.style.fontSize = '100px';
  const measured = line.getBoundingClientRect().width || 1;
  line.style.display = '';
  line.style.fontSize = `${Math.min(cap, (100 * width) / measured)}px`;
};

/** The field inside a wrapper around a TextInput. */
const inputOf = (wrapper: { current: HTMLElement | null }): HTMLInputElement =>
  wrapper.current!.querySelector('input')!;

/** Puts the caret in a field: after its text, or around all of it while
 *  `selectAll` holds, so the first key replaces it. */
const takeCaret = (input: HTMLInputElement, selectAll: boolean): void => {
  input.focus({ preventScroll: true });
  if (selectAll) input.select();
  else input.setSelectionRange(input.value.length, input.value.length);
};

// ── the wall ────────────────────────────────────────────────────────────────

/** One spray can, its body in the colour of the paint it holds. */
function Can({ paint }: { paint: Paint }) {
  const id = `can-${useId().replace(/[^\w-]/g, '')}`;
  const body = paint === 'gold' ? `url(#${id}-gold)` : 'currentColor';
  const outline =
    'M5 41c0-7 5-13 11-15h16c6 2 11 8 11 15v64.5c0 2-1.5 3.5-3.5 3.5H8.5C6.5 109 5 107.5 5 105.5z';
  const cap = 'M17 3.5c0-1 .8-1.5 1.6-1.5h10.8c.8 0 1.6.5 1.6 1.5V20H17z';
  return (
    <svg viewBox="0 0 48 112" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-shade`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".62" />
          <stop offset=".16" stopColor="#000" stopOpacity=".12" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".44" />
          <stop offset=".4" stopColor="#fff" stopOpacity=".06" />
          <stop offset=".72" stopColor="#000" stopOpacity=".1" />
          <stop offset="1" stopColor="#000" stopOpacity=".72" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" className="rb-stop-hi" />
          <stop offset="1" className="rb-stop-lo" />
        </linearGradient>
      </defs>
      <path d="M15 19h18v8H15z" fill="#8e9196" />
      <path d="M15 19h18v8H15z" fill={`url(#${id}-shade)`} />
      <path d={cap} fill={body} />
      <path d={cap} fill={`url(#${id}-shade)`} />
      <path d="M21.5 6h5v5h-5z" fill="#050506" />
      <path d={outline} fill={body} />
      <path d="M5 41h38v5H5z" fill="#fff" opacity=".2" />
      <path d="M5 92h38v3H5z" fill="#000" opacity=".28" />
      <path d={outline} fill={`url(#${id}-shade)`} />
      <path
        d="M33 46c.5 4 .3 9 0 13.5l-.8 6"
        fill="none"
        stroke={body}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface Typing {
  /** Moves the caret to a typing surface; whether one took it. */
  wall: { current: (() => boolean) | null };
  tester: { current: TesterEngine | null };
  places: { current: (() => boolean) | null };
}

function Hero({
  phrase,
  onPhrase,
  typing,
}: {
  phrase: Phrase;
  onPhrase: (text: string) => void;
  typing: Typing;
}) {
  const host = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const wall = useRef<Wall | null>(null);
  // While the first phrase is still there, one press selects it, so the
  // first key replaces it.
  const pristine = useRef(true);
  const [paint, setPaint] = useState<Paint>('gold');

  useEffect(() => {
    const input = inputOf(field);
    const engine = mountWall({
      host: host.current!,
      canvas: canvas.current!,
      text: input.value,
      paint: 'gold',
      calm: reducedMotion(),
    });
    wall.current = engine;
    void face().then(() => engine.fontReady());
    // With a keyboard the first phrase waits selected.
    if (window.matchMedia('(hover:hover) and (pointer:fine)').matches) {
      input.focus({ preventScroll: true });
    }
    typing.wall.current = () => {
      const box = host.current!.getBoundingClientRect();
      if (box.bottom < window.innerHeight * 0.5) return false;
      takeCaret(input, pristine.current);
      return true;
    };
    return () => {
      typing.wall.current = null;
      engine.dispose();
    };
  }, [typing]);

  useEffect(() => wall.current?.setText(phrase.text, phrase.from === 'wall'), [phrase]);
  useEffect(() => wall.current?.setPaint(paint), [paint]);

  const shown = phrase.text.trim();
  return (
    <section ref={host} className="rb-hero">
      <canvas
        ref={canvas}
        className="rb-wall"
        role="img"
        aria-label={
          shown
            ? `${shown}, spray-painted across the doors of server racks`
            : 'The doors of server racks in a data centre at night'
        }
        onClick={() => {
          const input = inputOf(field);
          if (document.activeElement !== input) takeCaret(input, pristine.current);
        }}
      />
      <div ref={field} className="rb-field rb-hero-field">
        <TextInput
          aria-label="Text on the wall"
          placeholder="Type something"
          maxLength={44}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          value={phrase.text}
          onChange={(event) => {
            pristine.current = false;
            onPhrase(event.target.value);
          }}
          onFocus={(event) => {
            if (!pristine.current) return;
            pristine.current = false;
            event.target.select();
          }}
          onMouseDown={(event) => {
            if (!pristine.current) return;
            // The press would otherwise place a caret and drop the selection again.
            event.preventDefault();
            inputOf(field).focus({ preventScroll: true });
          }}
        />
      </div>
      <div className="rb-hero-side">
        <Button size="md" onClick={() => wall.current?.save()}>
          Save image
        </Button>
        <div className="rb-cans" role="group" aria-label="Spray can">
          {CANS.map((can) => (
            <button
              key={can.paint}
              type="button"
              className="rb-can"
              data-paint={can.paint}
              aria-label={can.name}
              aria-pressed={paint === can.paint}
              onClick={() => setPaint(can.paint)}
            >
              <Can paint={can.paint} />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── why ─────────────────────────────────────────────────────────────────────

function Story() {
  const section = useRef<HTMLElement>(null);
  const paint = useRef<HTMLDivElement>(null);
  const phrase = useRef<HTMLDivElement>(null);
  const smears = useRef<HTMLCanvasElement[]>([]);
  const beats = useRef<HTMLParagraphElement[]>([]);

  useEffect(() => {
    const stages = pinnedStages();
    mountStory(stages, {
      section: section.current!,
      paint: paint.current!,
      phrase: phrase.current!,
      smears: smears.current,
      beats: beats.current,
    });
    void face().then(stages.relayout);
    return stages.dispose;
  }, []);

  return (
    <section ref={section} className="rb-story">
      <div className="rb-story-stick">
        {[
          { className: 'rb-smear rb-smear-1', height: 420 },
          { className: 'rb-smear rb-smear-2', height: 420 },
          { className: 'rb-smear rb-smear-3', height: 110 },
        ].map((smear, i) => (
          <canvas
            key={i}
            ref={(node) => {
              if (node) smears.current[i] = node;
            }}
            className={smear.className}
            width={1300}
            height={smear.height}
            aria-hidden="true"
          />
        ))}
        <div ref={paint} className="rb-story-paint">
          <div
            ref={phrase}
            className="rb-story-phrase rb-type"
            role="img"
            aria-label={FIRST_PHRASE}
          >
            {'Own your\nIntelligence'}
          </div>
        </div>
        <div className="rb-story-copy">
          <h2 className="rb-h2">Why Rebellion.</h2>
          <div className="rb-beats">
            <p
              ref={(node) => {
                if (node) beats.current[0] = node;
              }}
              className="rb-beat"
            >
              Most AI runs in the data centres of a few large companies. Hearthscale runs it on your
              own devices, so your models, your files and your conversations stay yours. Owning your
              intelligence is a small rebellion.
            </p>
            <p
              ref={(node) => {
                if (node) beats.current[1] = node;
              }}
              className="rb-beat"
            >
              Rebellions have a look: graffiti, paint smeared across a wall, broad strokes put down
              by hand. Hearthscale Rebellion is that look as a typeface, with the dry streaks and
              frayed terminals of a real brush in every glyph.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ── the tester ──────────────────────────────────────────────────────────────

function Tester({
  weight,
  onWeight,
  typing,
}: {
  weight: Weight;
  onWeight: (weight: Weight) => void;
  typing: Typing;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const edit = useRef<HTMLDivElement>(null);
  const flecks = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(120);
  const [fit, setFit] = useState(true);
  const [tracking, setTracking] = useState(0);
  const [calt, setCalt] = useState(true);
  const [ink, setInk] = useState<Ink>('gold');
  const inkNow = useRef(ink);
  inkNow.current = ink;

  useEffect(() => {
    const engine = mountTester({
      stage: stage.current!,
      bar: bar.current!,
      box: box.current!,
      edit: edit.current!,
      flecks: flecks.current!,
      calm: reducedMotion(),
      ink: () => inkNow.current,
      onSize: setSize,
    });
    typing.tester.current = engine;
    void face().then(engine.refit);
    return () => {
      typing.tester.current = null;
      engine.dispose();
    };
  }, [typing]);

  useEffect(() => {
    typing.tester.current?.refit();
  }, [typing, weight, tracking, calt]);

  const features = {
    letterSpacing: `${tracking / 1000}em`,
    '--calt': calt ? 1 : 0,
  } as CSSProperties;

  return (
    <section className="rb-test" aria-label="Type tester">
      <div ref={stage} className="rb-stage" data-ink={ink}>
        <div ref={box} className="rb-fit">
          <div
            ref={edit}
            className="rb-edit rb-type"
            style={features}
            contentEditable="plaintext-only"
            suppressContentEditableWarning
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            role="textbox"
            aria-multiline="true"
            aria-label="Type here to try Hearthscale Rebellion"
          >
            Hearthscale
          </div>
        </div>
        <canvas ref={flecks} className="rb-flecks" aria-hidden="true" />
      </div>
      <div ref={bar} className="rb-tools">
        <SegmentedControl
          label="Weight"
          value={weight}
          options={WEIGHTS.map((w) => ({ value: w.value, label: w.label }))}
          onChange={onWeight}
        />
        <div className="rb-ctl rb-ctl-size">
          <span>Size</span>
          <Slider
            label="Size"
            value={size}
            min={14}
            max={Math.max(400, size)}
            step={1}
            shown={`${size} px`}
            onChange={(px) => {
              setFit(false);
              typing.tester.current?.setSize(px);
            }}
          />
          <span>Fit</span>
          <Toggle
            checked={fit}
            aria-label="Fit to the box"
            onChange={(on) => {
              setFit(on);
              typing.tester.current?.setSize(on ? null : size);
            }}
          />
        </div>
        <div className="rb-ctl">
          <span>Tracking</span>
          <Slider
            label="Tracking"
            value={tracking}
            min={-60}
            max={220}
            step={1}
            shown={String(tracking)}
            onChange={setTracking}
          />
        </div>
        <div className="rb-ctl">
          <span>Contextual alternates</span>
          <Toggle checked={calt} aria-label="Contextual alternates" onChange={setCalt} />
        </div>
        <div className="rb-inks" role="group" aria-label="Colour">
          {INKS.map((each) => (
            <button
              key={each.id}
              type="button"
              className="rb-ink"
              data-ink={each.id}
              aria-label={each.name}
              aria-pressed={ink === each.id}
              onClick={() => setInk(each.id)}
            />
          ))}
        </div>
        <div className="rb-actions">
          <Button onClick={() => typing.tester.current?.shuffle()}>Shuffle</Button>
          <Button
            onClick={() =>
              void typing.tester.current?.save({
                weight: Number(weight),
                tracking,
                calt,
                ink,
                file: WEIGHTS.find((w) => w.value === weight)!.file,
              })
            }
          >
            Save image
          </Button>
        </div>
      </div>
    </section>
  );
}

// ── out in the world ────────────────────────────────────────────────────────

function Places({
  phrase,
  onPhrase,
  typing,
}: {
  phrase: Phrase;
  onPhrase: (text: string) => void;
  typing: Typing;
}) {
  const head = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLCanvasElement>(null);
  const rack = useRef<HTMLCanvasElement>(null);
  const shutter = useRef<HTMLCanvasElement>(null);
  const sticker = useRef<HTMLCanvasElement>(null);
  const places = useRef<PlacesEngine | null>(null);
  const shown = phrase.text.trim() || FIRST_PHRASE;

  useEffect(() => {
    const engine = mountPlaces(
      {
        poster: poster.current!,
        rack: rack.current!,
        shutter: shutter.current!,
        sticker: sticker.current!,
      },
      inputOf(field).value.trim() || FIRST_PHRASE,
    );
    places.current = engine;
    void face().then(engine.fontReady);
    typing.places.current = () => {
      const box = head.current!.getBoundingClientRect();
      if (box.top > window.innerHeight * 0.7 || box.bottom < window.innerHeight * 0.1) {
        return false;
      }
      takeCaret(inputOf(field), false);
      return true;
    };
    return () => {
      typing.places.current = null;
      engine.dispose();
    };
  }, [typing]);

  useEffect(() => places.current?.setText(shown), [shown]);

  return (
    <section className="rb-places">
      <div className="rb-places-grid">
        <div ref={head} className="rb-places-head">
          <h2 className="rb-h2">A word or a short phrase.</h2>
          <p className="rb-p">
            Hearthscale Rebellion is a display face for wordmarks, headlines and short phrases. Set
            it large, where every stroke shows.
          </p>
          <div ref={field} className="rb-field">
            <TextInput
              aria-label="Text on every surface"
              placeholder="Type something"
              maxLength={44}
              spellCheck={false}
              autoComplete="off"
              value={phrase.text}
              onChange={(event) => onPhrase(event.target.value)}
            />
          </div>
        </div>
        <figure className="rb-place rb-poster">
          <canvas
            ref={poster}
            role="img"
            aria-label={`${shown}, on a wheat-pasted poster on a concrete wall`}
          />
        </figure>
        <figure className="rb-place rb-rack">
          <canvas
            ref={rack}
            role="img"
            aria-label={`${shown}, stencilled up a perforated server rack door`}
          />
        </figure>
        <figure className="rb-place rb-shutter">
          <canvas
            ref={shutter}
            role="img"
            aria-label={`${shown}, in paint marker across a roller shutter`}
          />
        </figure>
        <figure className="rb-place rb-sticker">
          <canvas ref={sticker} role="img" aria-label={`${shown}, as a die-cut sticker`} />
        </figure>
        <figure className="rb-shirt rb-shirt-black">
          <img
            src={teeBlack}
            alt="A black shirt printed with the Hearthscale mark above the name"
            width={1024}
            height={1280}
            loading="lazy"
          />
        </figure>
        <figure className="rb-shirt rb-shirt-white">
          <img
            src={teeWhite}
            alt="An off-white shirt printed with the Hearthscale mark beside the name"
            width={1024}
            height={1280}
            loading="lazy"
          />
        </figure>
      </div>
    </section>
  );
}

// ── the zoom into a stroke ──────────────────────────────────────────────────

function Zoom() {
  const section = useRef<HTMLElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stages = pinnedStages();
    mountZoom(stages, { section: section.current!, stick: stick.current!, word: word.current! });
    void face().then(stages.relayout);
    return stages.dispose;
  }, []);
  return (
    <section ref={section} className="rb-zoom" aria-hidden="true">
      <div ref={stick} className="rb-zoom-stick">
        <div ref={word} className="rb-zoom-word rb-type">
          Hearthscale
        </div>
      </div>
    </section>
  );
}

// ── contextual alternates ───────────────────────────────────────────────────

/** A shaped line set glyph by glyph, so one glyph's whole stroke can be lit. */
function Anatomy() {
  const stage = useRef<HTMLDivElement>(null);
  const [lineIndex, setLineIndex] = useState(0);
  const [active, setActive] = useState(-1);
  const [pointing, setPointing] = useState(false);
  const [touch, setTouch] = useState(false);
  const line = SET_LINES[lineIndex]!;
  const x = line.x;
  const total = x[x.length - 1]!;
  const letters = line.glyphs.flatMap(([code], i) => (code === 0x20 ? [] : [i]));

  useEffect(() => setTouch(!window.matchMedia('(hover:hover)').matches), []);

  // While nothing points at it and it is on screen, the light walks from
  // glyph to glyph.
  useEffect(() => {
    if (reducedMotion() || pointing) return;
    let inView = false;
    let timer = 0;
    const walk = (): void => {
      if (!inView) return;
      setActive((now) => {
        const order = SET_LINES[lineIndex]!.glyphs.flatMap(([code], i) =>
          code === 0x20 ? [] : [i],
        );
        return order[(order.indexOf(now) + 1) % order.length]!;
      });
      timer = window.setTimeout(walk, 1050);
    };
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        window.clearTimeout(timer);
        if (inView) timer = window.setTimeout(walk, 500);
      },
      { threshold: 0.4 },
    );
    io.observe(stage.current!);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [lineIndex, pointing]);

  const pointAt = (clientX: number): void => {
    const node = stage.current!;
    const box = node.getBoundingClientRect();
    const size = Math.min((box.width * 0.92 * 1000) / total, box.height * 0.7);
    const left = (box.width - (total * size) / 1000) / 2;
    const local = ((clientX - box.left - left) * 1000) / size;
    const hit = letters.find((i) => local >= x[i]! && local < x[i + 1]!);
    if (hit !== undefined) setActive(hit);
  };

  const form = active >= 0 ? line.glyphs[active] : undefined;
  return (
    <div className="rb-anat">
      <div
        ref={stage}
        className="rb-anat-stage rb-type"
        data-live={active >= 0}
        style={{ '--total': total } as CSSProperties}
        role="img"
        aria-label={line.text}
        onPointerMove={(event) => {
          setPointing(true);
          pointAt(event.clientX);
        }}
        onPointerDown={(event) => {
          setPointing(true);
          pointAt(event.clientX);
        }}
        onPointerLeave={() => {
          setPointing(false);
          if (reducedMotion()) setActive(-1);
        }}
      >
        <div
          className="rb-anat-band"
          style={
            active >= 0
              ? ({ '--x0': x[active], '--x1': x[active + 1] } as CSSProperties)
              : undefined
          }
        />
        {line.glyphs.map(([code], i) => (
          <span
            key={`${lineIndex}-${i}`}
            className="rb-anat-glyph"
            data-on={i === active}
            style={{ '--x': x[i] } as CSSProperties}
            aria-hidden="true"
          >
            {char(code)}
          </span>
        ))}
      </div>
      <div className="rb-anat-foot">
        <p aria-live="polite">
          {form
            ? formName(form[1], form[2])
            : touch
              ? 'Tap a glyph to see its whole stroke.'
              : 'Point at a glyph to see its whole stroke.'}
        </p>
        <SegmentedControl
          label="Line"
          value={String(lineIndex)}
          options={SET_LINES.map((set, i) => ({ value: String(i), label: set.text }))}
          onChange={(value) => {
            setLineIndex(Number(value));
            setActive(-1);
          }}
        />
      </div>
    </div>
  );
}

/** The face with and without contextual alternates, divided by a line at the angle of the letters. */
function Compare({ weight }: { weight: Weight }) {
  const wrap = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const on = useRef<HTMLSpanElement>(null);
  const off = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState('');
  const word = text || 'Hearthscale';

  useEffect(
    () =>
      mountWipe({ wrap: wrap.current!, top: top.current!, line: line.current! }, reducedMotion()),
    [],
  );

  useEffect(() => {
    const layOut = (): void => {
      const box = wrap.current!;
      on.current!.style.fontSize = '100px';
      const measured = on.current!.getBoundingClientRect().width || 1;
      const size = Math.min(box.clientHeight * 0.66, (100 * box.clientWidth * 0.92) / measured);
      on.current!.style.fontSize = `${size}px`;
      off.current!.style.fontSize = `${size}px`;
    };
    layOut();
    void face(Number(weight)).then(layOut);
    const resize = new ResizeObserver(layOut);
    resize.observe(wrap.current!);
    return () => resize.disconnect();
  }, [word, weight]);

  return (
    <>
      <div ref={wrap} className="rb-wipe">
        <div className="rb-wipe-base">
          <div className="rb-forms-word rb-type">
            <span ref={on}>{word}</span>
          </div>
        </div>
        <div ref={top} className="rb-wipe-top">
          <div className="rb-forms-word rb-type" data-calt="off">
            <span ref={off}>{word}</span>
          </div>
        </div>
        <div
          ref={line}
          className="rb-wipe-line"
          role="slider"
          tabIndex={0}
          aria-label="Compare the face with and without contextual alternates"
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="rb-wipe-grip">
            <ChevronRightGlyph size={22} />
            <ChevronRightGlyph size={22} />
          </div>
        </div>
        <div className="rb-wipe-tag" data-side="start">
          calt on
        </div>
        <div className="rb-wipe-tag" data-side="end">
          calt off
        </div>
      </div>
      <div className="rb-field rb-compare-field">
        <TextInput
          aria-label="Text to compare with and without contextual alternates"
          placeholder="Try your own line"
          maxLength={60}
          spellCheck={false}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
    </>
  );
}

function Alternates({ weight }: { weight: Weight }) {
  return (
    <section className="rb-adapt">
      <div className="rb-adapt-head">
        <h2 className="rb-h2">Contextual alternates.</h2>
        <p className="rb-p">
          The calt feature replaces each glyph with the form that fits its place in the word and the
          glyphs beside it. Each weight holds 199 alternates, and the substitution happens as you
          type.
        </p>
        <p className="rb-p">
          Swash capitals open a word, the S shortens its arm before a lowercase letter, and
          terminals overlap and overhang the next glyph. Set this way, a word reads as painted
          rather than typed.
        </p>
      </div>
      <Anatomy />
      <div className="rb-strip rb-type">
        {FORM_LETTERS.map((letter) => (
          <div key={letter} className="rb-strip-glyphs">
            <span>{letter}</span>
            {[...SWASH_FORMS, ...DRAWN_FORMS]
              .filter(([, base]) => base === letter)
              .map(([code]) => (
                <span key={code}>{char(code)}</span>
              ))}
          </div>
        ))}
      </div>
      <Compare weight={weight} />
    </section>
  );
}

// ── weights ─────────────────────────────────────────────────────────────────

function Weights() {
  const section = useRef<HTMLElement>(null);
  const tracks = useRef<HTMLDivElement[]>([]);
  useEffect(() => {
    if (reducedMotion()) return;
    return mountDrift(section.current!, tracks.current);
  }, []);
  return (
    <section ref={section} className="rb-weights">
      <div className="rb-weights-head">
        <h2 className="rb-h2">Four weights.</h2>
        <p className="rb-p">
          Light, Regular, Bold and Black share one set of strokes, thinned or thickened with a round
          brush, so the frayed terminals stay frayed. Regular shows the texture of the brush best.
        </p>
      </div>
      {ROWS.map((row, i) => (
        <div key={row.name} className="rb-row rb-type">
          <div className="rb-row-name">
            {row.name} {row.weight}
          </div>
          <div
            ref={(node) => {
              if (node) tracks.current[i] = node;
            }}
            className="rb-track"
            style={{ '--row-weight': row.weight } as CSSProperties}
          >
            {`${row.text}   `.repeat(6)}
          </div>
        </div>
      ))}
    </section>
  );
}

// ── glyphs ──────────────────────────────────────────────────────────────────

interface Cell {
  ch: string;
  name: string;
}

const plain = (chars: string): Cell[] => Array.from(chars).map((ch) => ({ ch, name: ch }));

const GLYPH_TABS: readonly { name: string; cells: Cell[] }[] = [
  {
    name: 'Letters and figures',
    cells: plain(GLYPH_GROUPS.caps + GLYPH_GROUPS.lower + GLYPH_GROUPS.figures),
  },
  { name: 'Accented', cells: plain(GLYPH_GROUPS.accented) },
  { name: 'Cyrillic', cells: plain(GLYPH_GROUPS.cyrillic) },
  { name: 'Greek', cells: plain(GLYPH_GROUPS.greek) },
  { name: 'Symbols', cells: plain(GLYPH_GROUPS.symbols) },
  {
    name: 'Swash capitals',
    cells: SWASH_FORMS.map(([code, base]) => ({ ch: char(code), name: `${base}, swash capital` })),
  },
  {
    name: 'Contextual alternates',
    cells: DRAWN_FORMS.map(([code, base, suffix]) => ({
      ch: char(code),
      name: formName(base, suffix),
    })),
  },
];

const GUIDES = [
  { key: 'cap', label: 'Cap height' },
  { key: 'x', label: 'x-height' },
  { key: 'base', label: 'Baseline' },
] as const;

function Glyphs({ weight }: { weight: Weight }) {
  const [tab, setTab] = useState(0);
  const cells = GLYPH_TABS[tab]!.cells;
  const [picked, setPicked] = useState<Cell>(cells.find((cell) => cell.ch === 'R')!);
  const metrics = WEIGHT_METRICS[Number(weight)]!;
  const pick = (cell: Cell | undefined): void => {
    if (cell) setPicked(cell);
  };
  return (
    <section className="rb-glyphs">
      <div className="rb-glyphs-head">
        <h2 className="rb-h2">651 glyphs.</h2>
        <p className="rb-p">
          Every character in each weight, with the swash capitals and the contextual alternates that
          calt substitutes as you type. Choose a glyph to see it on its cap height, x-height and
          baseline.
        </p>
      </div>
      <div className="rb-g">
        <div className="rb-g-view">
          <div
            className="rb-g-box"
            style={{ '--asc': metrics.asc, '--desc': metrics.desc } as CSSProperties}
          >
            {GUIDES.map((guide) => (
              <div
                key={guide.key}
                className="rb-g-guide"
                style={
                  {
                    '--units':
                      guide.key === 'cap' ? metrics.cap : guide.key === 'x' ? metrics.x : 0,
                  } as CSSProperties
                }
              >
                <span>{guide.label}</span>
              </div>
            ))}
            <div className="rb-g-glyph rb-type" aria-live="polite">
              {picked.ch}
            </div>
          </div>
          <div className="rb-g-meta">
            <span>{picked.name}</span>
            <span>{codePoint(picked.ch)}</span>
          </div>
        </div>
        <div>
          <div className="rb-g-tabs" role="group" aria-label="Glyph set">
            {GLYPH_TABS.map((each, i) => (
              <Chip
                key={each.name}
                selected={tab === i}
                onClick={() => {
                  setTab(i);
                  const next = GLYPH_TABS[i]!.cells;
                  pick(next.find((cell) => cell.ch === 'R') ?? next[0]);
                }}
              >
                {each.name}
              </Chip>
            ))}
          </div>
          <div className="rb-g-grid rb-type">
            {cells.map((cell) => (
              <button
                key={cell.ch}
                type="button"
                className="rb-g-cell"
                aria-label={cell.name}
                aria-pressed={cell.ch === picked.ch}
                onPointerEnter={() => pick(cell)}
                onFocus={() => pick(cell)}
                onClick={() => pick(cell)}
              >
                {cell.ch}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── languages ───────────────────────────────────────────────────────────────

function Languages() {
  const wall = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLSpanElement[]>([]);
  const [language, setLanguage] = useState('');
  useEffect(() => {
    const layOut = (): void => {
      const width = wall.current!.clientWidth - 24;
      if (width <= 0) return;
      for (const line of lines.current) fitLine(line, width * 0.98, window.innerHeight * 0.22);
    };
    layOut();
    void face().then(layOut);
    const resize = new ResizeObserver(layOut);
    resize.observe(wall.current!);
    return () => resize.disconnect();
  }, []);
  return (
    <section className="rb-hello">
      <div className="rb-hello-head">
        <h2 className="rb-h2">Languages.</h2>
        <p className="rb-p">
          Hearthscale Rebellion covers every European language written in the Latin alphabet,
          Russian, Ukrainian, Belarusian, Bulgarian, Serbian and Macedonian in Cyrillic, and modern
          Greek. The Cyrillic and Greek letters are built from the strokes of the same capitals, so
          they keep the same frayed terminals. Other scripts fall back to another typeface.
        </p>
      </div>
      <div ref={wall} className="rb-langs rb-type" onPointerLeave={() => setLanguage('')}>
        {HELLOS.map((words, i) => (
          <span
            key={i}
            ref={(node) => {
              if (node) lines.current[i] = node;
            }}
            className="rb-lang-line"
          >
            {words.map(([word, name], at) => (
              <Fragment key={word}>
                {at > 0 && '  '}
                <span className="rb-lang-word" onPointerEnter={() => setLanguage(name)}>
                  {word}
                </span>
              </Fragment>
            ))}
          </span>
        ))}
      </div>
      <p className="rb-lang-name" aria-live="polite">
        {language}
      </p>
    </section>
  );
}

// ── details ─────────────────────────────────────────────────────────────────

function Details() {
  return (
    <section id="download" className="rb-end">
      <h2 className="rb-h2">Details.</h2>
      <dl className="rb-facts">
        {FACTS.map(([term, detail]) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{detail}</dd>
          </Fragment>
        ))}
        <dt>Licence</dt>
        <dd>
          <a href={LICENCE}>CC BY-NC 4.0</a>: free for non-commercial use under the Creative Commons
          Attribution-NonCommercial 4.0 licence.
        </dd>
        <dt>Attribution</dt>
        <dd>Credit the typeface as “Hearthscale Rebellion by {AUTHOR}”.</dd>
        <dt>Commercial use</dt>
        <dd>
          Requires written approval: <a href={`mailto:${COMMERCIAL}`}>{COMMERCIAL}</a>.
        </dd>
      </dl>
      <div className="rb-out">
        <Button variant="primary" size="lg" icon={<DownloadGlyph size={16} />} href={DOWNLOAD}>
          Download Hearthscale Rebellion
        </Button>
        <Button size="lg" trailingIcon={<GoGlyph size={16} />} href="https://hearthscale.com">
          Hearthscale
        </Button>
      </div>
    </section>
  );
}

/** font.hearthscale.com: the specimen of Hearthscale Rebellion. */
export function FontSite() {
  const root = useRef<HTMLDivElement>(null);
  const [phrase, setPhrase] = useState<Phrase>({ text: FIRST_PHRASE, from: 'wall' });
  const [weight, setWeight] = useState<Weight>('400');
  const typing = useRef<Typing>({
    wall: { current: null },
    tester: { current: null },
    places: { current: null },
  }).current;

  useEffect(() => {
    root.current!.style.setProperty('--rb-brush', brushMask());
  }, []);

  // A key pressed while a typing surface is on screen goes to it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement) return;
      if (active instanceof HTMLInputElement && active.type !== 'range') return;
      if (
        e.key === ' ' &&
        (active instanceof HTMLButtonElement || active instanceof HTMLAnchorElement)
      ) {
        return;
      }
      if (active instanceof HTMLElement && active.isContentEditable) return;
      if (typing.wall.current?.()) return;
      if (typing.tester.current?.wantsKeys()) {
        typing.tester.current.takeKeys();
        return;
      }
      typing.places.current?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [typing]);

  return (
    <ThemeRoot theme="dark" className="rb">
      <div ref={root} className="rb-page" style={{ '--w': weight } as CSSProperties}>
        <header className="rb-bar">
          <a href="https://hearthscale.com" className="rb-brand" aria-label="Hearthscale">
            <Wordmark />
          </a>
          <h1 className="rb-title">Hearthscale Rebellion</h1>
          <Button variant="primary" icon={<DownloadGlyph size={14} />} href={DOWNLOAD}>
            Download
          </Button>
        </header>
        <main>
          <Hero
            phrase={phrase}
            onPhrase={(text) => setPhrase({ text, from: 'wall' })}
            typing={typing}
          />
          <Story />
          <Tester weight={weight} onWeight={setWeight} typing={typing} />
          <Places
            phrase={phrase}
            onPhrase={(text) => setPhrase({ text, from: 'places' })}
            typing={typing}
          />
          <Zoom />
          <Alternates weight={weight} />
          <Weights />
          <Glyphs weight={weight} />
          <Languages />
          <Details />
        </main>
        <footer className="rb-footer">
          <a href="https://hearthscale.com" aria-label="Hearthscale">
            <Wordmark />
          </a>
          <p>
            Hearthscale Rebellion by {AUTHOR}, made for Hearthscale. Licensed under{' '}
            <a href={LICENCE}>CC BY-NC 4.0</a>.
          </p>
        </footer>
      </div>
    </ThemeRoot>
  );
}
