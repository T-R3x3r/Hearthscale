/**
 * The sheet the quit raises over the shell: it says the app is closing and
 * counts the turns still finishing, in the look of the update's drain. It
 * draws nothing until a quit begins, and the window closes under it.
 */
import { useEffect, useState } from 'react';
import { ShellWait } from '@hearthscale/ui';
import { plural } from './words.ts';

export function QuitSheet() {
  const [closing, setClosing] = useState<{ running: number | null } | null>(null);
  useEffect(() => window.hearthscale.onQuit((running) => setClosing({ running })), []);
  if (!closing) return null;
  const running = closing.running;
  return (
    <ShellWait
      title="Closing Hearthscale."
      body={running ? `${plural(running, 'turn')} finishing…` : null}
    />
  );
}
