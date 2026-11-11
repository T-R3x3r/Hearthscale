import { Button, DownloadGlyph, Mark, SegmentedControl, ThemeRoot, Toggle } from '@hearthscale/ui';
import { Slider } from '@hearthscale/ui/kit';
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { BrushWord, brushWords } from '../BrushWord.tsx';
import { Wordmark } from '../Wordmark.tsx';
import { CHARACTERS, FORMS } from './glyphs.ts';
import aisle from './pictures/aisle.webp';
import racks from './pictures/racks.webp';
import shutter from './pictures/shutter.webp';
import teeBlack from './pictures/tee-black.webp';
import teeWhite from './pictures/tee-white.webp';

const DOWNLOAD = '/downloads/hearthscale-rebellion.zip';
const AUTHOR = 'Simon Ole Wagenfuehrer';
const COMMERCIAL = 'simon@wagenfuehrer.com';
const LICENCE = 'https://creativecommons.org/licenses/by-nc/4.0/';

const WEIGHTS = [
  { value: '300', label: 'Light' },
  { value: '400', label: 'Regular' },
  { value: '700', label: 'Bold' },
  { value: '900', label: 'Black' },
] as const;

/** The paints of the tester and the shutter, by name. */
const PAINTS = [
  { name: 'White', ink: '#f4f1ea' },
  { name: 'Gold', ink: '#ffc628' },
  { name: 'Ember', ink: '#ff8a1f' },
  { name: 'Blue', ink: '#5b8cff' },
  { name: 'Red', ink: '#ff4d4d' },
] as const;

const FACTS: readonly (readonly [string, string])[] = [
  ['Family', 'Hearthscale Rebellion'],
  ['Best for', 'Wordmarks and short phrases, set large'],
  ['Weights', 'Light, Regular, Bold and Black'],
  ['Version', '1.011'],
  ['Glyphs', '651 in each weight'],
  ['Features', 'Contextual alternates and kerning'],
  ['Formats', 'OpenType, as four files'],
  [
    'Languages',
    'Every European language in the Latin alphabet, Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian and modern Greek',
  ],
];

/** A random number generator that gives the same numbers for the same
 *  seed, so the server's render and the page's agree. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One wide stroke of a dry brush, as bristle tracks that run along it. The
 * tracks start and stop unevenly, skip where the brush ran dry and shorten
 * toward both edges, each with one of three amounts of paint.
 */
function Smear({ seed, className }: { seed: number; className: string }) {
  const random = seeded(seed);
  const coats = ['', '', ''];
  for (let track = 0; track < 72; track++) {
    const edge = Math.pow(Math.abs(track / 71 - 0.5) * 2, 2);
    const end = 3000 - edge * 620 - random() * 460;
    const thickness = 0.45 + random() * 0.75;
    let x = edge * 420 + random() * 300;
    while (x < end) {
      const stop = Math.min(end, x + 120 + random() * 760);
      coats[Math.floor(random() * 3)] +=
        `M${Math.round(x)} ${track}H${Math.round(stop)}V${(track + thickness).toFixed(2)}H${Math.round(x)}Z`;
      x = stop + (random() < 0.7 ? 4 + random() * 24 : 60 + random() * 260);
    }
  }
  return (
    <svg className={className} viewBox="0 0 3000 72" preserveAspectRatio="none" aria-hidden="true">
      {coats.map((d, i) => (
        <path key={i} d={d} opacity={[1, 0.62, 0.3][i]} />
      ))}
    </svg>
  );
}

/**
 * A phrase sprayed on: the brush paints each word, and runs of paint slide
 * down from under it once the brush has passed above them.
 */
function Sprayed({ text, seed }: { text: string; seed: number }) {
  const random = seeded(seed);
  return brushWords(text).map(({ word, at, time, lead, tail }, i) => (
    <Fragment key={i}>
      {lead && ' '}
      <span className="rb-word">
        <BrushWord word={word} at={at} lead={lead} tail={tail} />
        {[0, 1].map((drip) => {
          const along = 0.15 + 0.35 * drip + random() * 0.3;
          const style = {
            left: `${(along * 100).toFixed(1)}%`,
            '--drip': `${(0.16 + random() * 0.42).toFixed(2)}em`,
            '--when': `${(at + along * time).toFixed(2)}s`,
          } as CSSProperties;
          return <span key={drip} className="rb-drip" aria-hidden="true" style={style} />;
        })}
      </span>
    </Fragment>
  ));
}

/** A phrase that fills `share` of its box's width, at any length. */
function Fitted({ text, share, className }: { text: string; share: number; className: string }) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(96);
  useLayoutEffect(() => {
    const fit = () => {
      if (!box.current || !line.current) return;
      line.current.style.fontSize = '100px';
      const wide = line.current.getBoundingClientRect().width;
      setSize(wide ? Math.min(260, (100 * share * box.current.clientWidth) / wide) : 96);
    };
    fit();
    const observer = new ResizeObserver(fit);
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [text, share]);
  return (
    <div ref={box} className={className}>
      <span ref={line} style={{ fontSize: size }}>
        {text || ' '}
      </span>
    </div>
  );
}

function Section({
  id,
  title,
  children,
  lead,
}: {
  id?: string;
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section id={id} className="rb-section">
      <div className="rb-wrap">
        <h2 className="rb-h2">{title}</h2>
        {lead && <div className="rb-lead">{lead}</div>}
        {children}
      </div>
    </section>
  );
}

function Hero() {
  return (
    <header className="rb-hero">
      <img className="rb-hero-photo" src={racks} alt="" width={1600} height={896} />
      <div className="rb-hero-tag site-painting">
        <Sprayed text="Own your Intelligence." seed={7} />
      </div>
      <div className="rb-wrap rb-hero-copy">
        <h1 className="rb-h1">Hearthscale Rebellion</h1>
        <p className="rb-hero-lead">
          A brush typeface for wordmarks and short phrases, made for Hearthscale. Free to download.
        </p>
        <div className="rb-actions">
          <Button variant="primary" size="lg" icon={<DownloadGlyph size={16} />} href={DOWNLOAD}>
            Download
          </Button>
          <Button size="lg" href="#try">
            Try it
          </Button>
        </div>
      </div>
    </header>
  );
}

function Story() {
  return (
    <section className="rb-story">
      <img className="rb-story-photo" src={aisle} alt="" width={1600} height={896} loading="lazy" />
      <div className="rb-wrap rb-story-copy">
        <div className="rb-story-mark">
          <Smear seed={3} className="rb-story-smear" />
          <h2 className="rb-story-title">A small rebellion.</h2>
        </div>
        <p>
          Most AI runs in the data centres of a few large companies. Hearthscale runs it on your own
          devices, so your models, your files and your conversations stay with you. Owning your
          intelligence is a small act of rebellion.
        </p>
        <p>
          Rebellions have a look: graffiti, paint across a wall, broad strokes put down fast by
          hand. Hearthscale Rebellion is that look as a typeface. Every letter keeps the dry
          streaks, the frayed ends and the strokes that run long.
        </p>
      </div>
    </section>
  );
}

function Tester({
  phrase,
  onPhrase,
  paint,
  onPaint,
}: {
  phrase: string;
  onPhrase: (phrase: string) => void;
  paint: string;
  onPaint: (ink: string) => void;
}) {
  const [weight, setWeight] = useState<(typeof WEIGHTS)[number]['value']>('400');
  const [size, setSize] = useState(140);
  const [forms, setForms] = useState(true);
  const [kerning, setKerning] = useState(true);
  const style = {
    fontWeight: Number(weight),
    fontSize: `min(${size}px, ${(size / 9).toFixed(1)}vw)`,
    color: paint,
    fontFeatureSettings: `"calt" ${forms ? 1 : 0}, "kern" ${kerning ? 1 : 0}`,
  };
  return (
    <Section
      id="try"
      title="Type anything."
      lead={<p>Made for words set large: a wordmark, a headline, a short phrase.</p>}
    >
      <div className="rb-tester">
        <textarea
          className="rb-tester-text"
          value={phrase}
          onChange={(event) => onPhrase(event.target.value)}
          spellCheck={false}
          rows={2}
          aria-label="Text to set in Hearthscale Rebellion"
          style={style}
        />
        <div className="rb-controls">
          <SegmentedControl
            label="Weight"
            value={weight}
            options={WEIGHTS.map((w) => ({ value: w.value, label: w.label }))}
            onChange={setWeight}
          />
          <label className="rb-control">
            Size
            <Slider
              label="Size"
              value={size}
              min={48}
              max={240}
              step={1}
              shown={`${size} px`}
              onChange={setSize}
            />
          </label>
          <span className="rb-control">
            Forms
            <Toggle checked={forms} onChange={setForms} aria-label="Contextual forms" />
          </span>
          <span className="rb-control">
            Kerning
            <Toggle checked={kerning} onChange={setKerning} aria-label="Kerning" />
          </span>
          <span className="rb-paints" role="radiogroup" aria-label="Paint">
            {PAINTS.map((p) => (
              <button
                key={p.name}
                type="button"
                role="radio"
                aria-checked={paint === p.ink}
                aria-label={p.name}
                title={p.name}
                className="rb-paint"
                style={{ '--ink': p.ink } as CSSProperties}
                onClick={() => onPaint(p.ink)}
              />
            ))}
          </span>
        </div>
      </div>
    </Section>
  );
}

/** The mark above the name, or beside it, as a shirt carries it. */
function Lockup({ stacked, className }: { stacked: boolean; className: string }) {
  return (
    <div className={className} data-stacked={stacked}>
      <Mark />
      <span>Hearthscale</span>
    </div>
  );
}

function World({ phrase, paint }: { phrase: string; paint: string }) {
  return (
    <Section
      title="Out in the world."
      lead={
        <p>
          On a shutter, a server rack or a shirt. Type a phrase above, and it goes up on the
          shutter.
        </p>
      }
    >
      <figure className="rb-scene rb-scene-wide" style={{ '--paint': paint } as CSSProperties}>
        <img
          src={shutter}
          alt="A roller shutter at night"
          width={1600}
          height={896}
          loading="lazy"
        />
        <Fitted text={phrase} share={0.74} className="rb-shutter-tag" />
      </figure>
      <div className="rb-shirts">
        <figure className="rb-scene">
          <img
            src={teeBlack}
            alt="A black shirt with the Hearthscale mark above the name"
            width={1024}
            height={1280}
            loading="lazy"
          />
          <Lockup stacked className="rb-print rb-print-light" />
        </figure>
        <figure className="rb-scene">
          <img
            src={teeWhite}
            alt="An off-white shirt with the Hearthscale mark beside the name"
            width={1024}
            height={1280}
            loading="lazy"
          />
          <Lockup stacked={false} className="rb-print rb-print-dark" />
        </figure>
      </div>
    </Section>
  );
}

function Forms() {
  return (
    <Section
      title="Letters that adapt."
      lead={
        <>
          <p>
            Each letter takes the form that suits where it sits and what it sits next to. Capitals
            grow at the start of a word, the S pulls in its arm before a lowercase letter, and
            strokes overlap their neighbours.
          </p>
          <p>
            More than 190 forms are chosen as you type, so a word looks painted rather than typed.
          </p>
        </>
      }
    >
      <div className="rb-compare">
        <p className="rb-label">As typed, one form for each letter</p>
        <p className="rb-sample rb-plain">Hearthscale</p>
        <p className="rb-label">As the typeface sets it</p>
        <p className="rb-sample">Hearthscale</p>
      </div>
      <div className="rb-forms">
        {FORMS.map(([letter, codes]) => (
          <div key={letter} className="rb-form-row">
            <span className="rb-plain">{letter}</span>
            {codes.map((code) => (
              <span key={code}>{String.fromCodePoint(code)}</span>
            ))}
          </div>
        ))}
      </div>
    </Section>
  );
}

function Kerning() {
  return (
    <Section
      title="Spaced by the stroke."
      lead={
        <p>
          Each pair of letters is spaced by the solid body of its strokes, not by the hairs around
          them, so frayed ends overlap while the letters keep an even rhythm. The pairs in
          Hearthscale and Own your Intelligence each have their own spacing.
        </p>
      }
    >
      <div className="rb-compare">
        <p className="rb-label">Kerning off</p>
        <p className="rb-sample rb-sample-long rb-unkerned">Own your Intelligence</p>
        <p className="rb-label">Kerning on</p>
        <p className="rb-sample rb-sample-long">Own your Intelligence</p>
      </div>
    </Section>
  );
}

function Weights() {
  return (
    <Section
      title="Four weights, one brush."
      lead={
        <p>
          Light, Regular, Bold and Black are the same strokes, thinned or thickened by a round
          brush, so the frayed ends stay frayed. Regular shows the brush best.
        </p>
      }
    >
      <div className="rb-weights">
        {WEIGHTS.map((w) => (
          <div key={w.value} className="rb-weight">
            <span className="rb-label">
              {w.label} {w.value}
            </span>
            <span className="rb-weight-sample" style={{ fontWeight: Number(w.value) }}>
              Rebellion
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Characters() {
  return (
    <Section
      title="Every letter."
      lead={
        <p>
          651 glyphs in each weight: every European language in the Latin alphabet, Russian,
          Ukrainian, Belarusian, Bulgarian, Serbian and Macedonian in Cyrillic, and modern Greek.
        </p>
      }
    >
      {CHARACTERS.map((group) => (
        <div key={group.name} className="rb-group">
          <h3 className="rb-label">{group.name}</h3>
          <div className="rb-glyphs">
            {[...group.letters].map((letter) => (
              <span key={letter}>{letter}</span>
            ))}
          </div>
        </div>
      ))}
    </Section>
  );
}

function Download() {
  return (
    <section id="download" className="rb-section rb-download">
      <div className="rb-wrap rb-download-grid">
        <div>
          <h2 className="rb-h2">Download.</h2>
          <p className="rb-download-lead">
            Free for non-commercial use under the Creative Commons Attribution-NonCommercial 4.0
            licence. Credit the typeface as “Hearthscale Rebellion by {AUTHOR}”.
          </p>
          <p className="rb-note">
            Commercial use requires written approval:{' '}
            <a href={`mailto:${COMMERCIAL}`}>{COMMERCIAL}</a>. The licence in full is at{' '}
            <a href={LICENCE}>creativecommons.org</a>.
          </p>
          <div className="rb-actions">
            <Button variant="primary" size="lg" icon={<DownloadGlyph size={16} />} href={DOWNLOAD}>
              Download Hearthscale Rebellion
            </Button>
          </div>
        </div>
        <dl className="rb-facts">
          {FACTS.map(([term, detail]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** font.hearthscale.com: the specimen of Hearthscale Rebellion. */
export function FontSite() {
  const [phrase, setPhrase] = useState('Own your Intelligence');
  const [paint, setPaint] = useState<string>(PAINTS[1].ink);
  return (
    <ThemeRoot theme="dark" className="rb">
      <nav className="rb-bar" aria-label="Hearthscale">
        <a href="https://hearthscale.com" className="rb-brand" aria-label="Hearthscale">
          <Wordmark />
        </a>
        <Button variant="primary" icon={<DownloadGlyph size={14} />} href={DOWNLOAD}>
          Download
        </Button>
      </nav>
      <main>
        <Hero />
        <Story />
        <Tester phrase={phrase} onPhrase={setPhrase} paint={paint} onPaint={setPaint} />
        <World phrase={phrase} paint={paint} />
        <Forms />
        <Kerning />
        <Weights />
        <Characters />
        <Download />
      </main>
      <footer className="rb-wrap rb-footer">
        <a href="https://hearthscale.com" aria-label="Hearthscale">
          <Wordmark />
        </a>
        <p>
          Hearthscale Rebellion by {AUTHOR}, made for Hearthscale. Licensed under{' '}
          <a href={LICENCE}>CC BY-NC 4.0</a>.
        </p>
      </footer>
    </ThemeRoot>
  );
}
