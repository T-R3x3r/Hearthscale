import { useEffect, useRef } from 'react';
import { Terminal, type TerminalHandle } from '@hearthscale/ui';

const frame: React.CSSProperties = {
  width: 620,
  height: 280,
  background: 'var(--win)',
  borderRadius: 'var(--r-card)',
  overflow: 'hidden',
};

/** A prompt and a command, as a shell writes them. */
export function Session() {
  const grid = useRef<TerminalHandle | null>(null);
  useEffect(() => {
    grid.current?.write(
      [
        '\u001b[32mPS\u001b[0m C:\\code\\hearthscale> git status',
        'On branch \u001b[36mfeat/greenfield\u001b[0m',
        'Changes not staged for commit:',
        '  \u001b[31mmodified:   packages/ui/src/Terminal.tsx\u001b[0m',
        '',
        '\u001b[32mPS\u001b[0m C:\\code\\hearthscale> ',
      ].join('\r\n'),
    );
  }, []);
  return (
    <div style={frame}>
      <Terminal ref={grid} paint="dark" onData={() => {}} onResize={() => {}} onLink={() => {}} />
    </div>
  );
}

/** The sixteen ANSI colours the grid fixes per scheme. */
export function Colours() {
  const grid = useRef<TerminalHandle | null>(null);
  useEffect(() => {
    const row = (from: number) =>
      Array.from({ length: 8 }, (_, i) => `\u001b[${from + i}m  ${from + i}  \u001b[0m`).join('');
    grid.current?.write(`${row(30)}\r\n${row(90)}\r\n`);
  }, []);
  return (
    <div style={{ ...frame, height: 120 }}>
      <Terminal ref={grid} paint="dark" onData={() => {}} onResize={() => {}} onLink={() => {}} />
    </div>
  );
}
