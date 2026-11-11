import { Fragment, useId, type CSSProperties } from 'react';
import { BRUSH_WORDS, type BrushWord as Strokes } from './brush-strokes.ts';

function strokesOf(word: string): Strokes {
  const strokes = BRUSH_WORDS[word];
  if (!strokes) throw new Error(`"${word}" has no brush strokes: run scripts/brush-strokes.py`);
  return strokes;
}

/**
 * A word in Hearthscale Rebellion as an inline SVG. The face draws the
 * letters under a mask of the brush's strokes, each a band that the
 * stylesheet grows along its centre line; `at` is when the brush reaches
 * the word, in seconds. Beside a space, `lead` and `tail` take the face's
 * kerning with the space.
 */
export function BrushWord({
  word,
  at = 0,
  lead = false,
  tail = false,
}: {
  word: string;
  at?: number;
  lead?: boolean;
  tail?: boolean;
}) {
  const mask = `brush-${useId().replace(/[^\w-]/g, '')}`;
  const strokes = strokesOf(word);
  const [x, y, width, height] = strokes.box;
  const style = {
    width: `${strokes.advance / 1000}em`,
    marginLeft: lead ? `${strokes.lead / 1000}em` : undefined,
    marginRight: tail ? `${strokes.tail / 1000}em` : undefined,
    '--at': `${at}s`,
    '--time': `${strokes.time}s`,
  };
  return (
    <svg
      className="site-brush-word"
      viewBox={`0 -900 ${strokes.advance} 1150`}
      style={style as CSSProperties}
      aria-hidden="true"
    >
      <mask id={mask} maskUnits="userSpaceOnUse" x={x} y={y} width={width} height={height}>
        <rect x={x} y={y} width={width} height={height} />
        {strokes.strokes.map((stroke, i) => (
          <path
            key={i}
            d={stroke.d}
            pathLength={1}
            strokeWidth={stroke.w}
            style={{ '--start': `${stroke.at}s`, '--run': `${stroke.for}s` } as CSSProperties}
          />
        ))}
      </mask>
      <text mask={`url(#${mask})`}>{word}</text>
    </svg>
  );
}

/** The words of a line in the order the brush paints them: each word,
 *  when the brush reaches it and how long it takes, and whether a space
 *  comes before or after it. */
export function brushWords(text: string) {
  const words = text.split(' ');
  let at = 0;
  return words.map((word, i) => {
    const start = at;
    const { time } = strokesOf(word);
    at += time;
    return { word, at: start, time, lead: i > 0, tail: i < words.length - 1 };
  });
}

/** Words the brush paints one after another, wrapping as text does. */
export function BrushLine({ text }: { text: string }) {
  return brushWords(text).map(({ word, at, lead, tail }, i) => (
    <Fragment key={i}>
      {lead && ' '}
      <BrushWord word={word} at={at} lead={lead} tail={tail} />
    </Fragment>
  ));
}
