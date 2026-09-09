import { ChatIcon, SettingsButton, Walkthrough } from '@hearthscale/ui';

/**
 * The sequence of cards a first run, an app's introduction and the installer all draw. A
 * `transform` on the wrapper makes it the containing block for the dialog's `position: fixed`, so
 * it is captured inside the card instead of against the whole viewport; in the client it covers
 * the window.
 */
const stage: React.CSSProperties = {
  position: 'relative',
  transform: 'translateZ(0)',
  height: 660,
  width: '100%',
  overflow: 'hidden',
  borderRadius: 12,
  background:
    'radial-gradient(320px 220px at 20% 10%, rgba(94,150,196,.22), transparent 70%), radial-gradient(300px 260px at 85% 90%, rgba(255,157,46,.16), transparent 70%), var(--bg)',
};

/** The opening card: a picture band, the title and its line, and two rows. */
export function Rows() {
  return (
    <div className="hs-shell" style={stage}>
      <Walkthrough
        cards={[
          {
            image: <ChatIcon name="terminal" size={72} style={{ color: 'var(--mut)' }} />,
            title: 'Work in the terminal',
            text: 'Run a command, read what it printed, and keep the result in the conversation.',
            rows: [
              {
                icon: <ChatIcon name="terminal" size={22} />,
                title: 'One shell, one session',
                text: 'Every command runs in the folder the conversation is about.',
              },
              {
                icon: <ChatIcon name="eye" size={22} />,
                title: 'Nothing runs unasked',
                text: 'A command that changes something waits for your press.',
              },
            ],
          },
          { title: 'A second card', text: 'So the dots and Back have something to walk to.' },
        ]}
        index={0}
        onIndex={() => {}}
        onClose={() => {}}
        onDone={() => {}}
      />
    </div>
  );
}

/** The last card, whose live content sits in the bordered plate. */
export function Plate() {
  return (
    <div className="hs-shell" style={stage}>
      <Walkthrough
        cards={[
          { title: 'A first card', text: 'So Back has somewhere to go.' },
          {
            title: 'Install a voice model',
            text: 'Speech recognition runs on this computer, on a model it holds.',
            body: (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: '14px 0 0',
                }}
              >
                <span style={{ flex: 1, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
                  Voxtral
                </span>
                <span style={{ fontSize: 'var(--fs-body)', color: 'var(--dim)' }}>3.18 GB</span>
                <SettingsButton strong label="Download" onClick={() => {}} />
              </div>
            ),
          },
        ]}
        index={1}
        onIndex={() => {}}
        onClose={() => {}}
        onDone={() => {}}
      />
    </div>
  );
}
