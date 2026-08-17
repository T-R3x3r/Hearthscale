/**
 * The renderer half: runs in the desktop renderer through the host
 * `require`. Registers a workspace view built from the design system —
 * the avatar included — a settings tab, and a chip for its harness. Plain
 * CommonJS with React.createElement, so the folder needs no build step.
 */
const React = require('react');
const { Button, Card, HearthAvatar, MonoLabel, PageTitle } = require('@hearthscale/ui');

const h = React.createElement;

function HaikuView({ api }) {
  const [reply, setReply] = React.useState(null);
  const [busy, setBusy] = React.useState(false);

  // One throwaway session under the plugin's harness per press; the reply
  // is read back from the stored session once the turn settles.
  const compose = async () => {
    setBusy(true);
    setReply(null);
    try {
      const created = await (
        await api.request('/session', { method: 'POST', body: JSON.stringify({ harness: 'haiku' }) })
      ).json();
      await api.request(`/session/${created.id}/message`, {
        method: 'POST',
        body: JSON.stringify({ text: 'Compose a haiku about a warm hearth in winter.' }),
      });
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        const session = await (await api.request(`/session/${created.id}`)).json();
        const last = session.messages[session.messages.length - 1];
        if (last && last.role === 'assistant' && last.content) {
          setReply(last.content);
          break;
        }
      }
    } catch (e) {
      setReply(String(e));
    }
    setBusy(false);
  };

  return h(
    'div',
    { style: { height: '100%', overflowY: 'auto', background: 'var(--bg)' } },
    h(
      'div',
      { style: { maxWidth: 560, margin: '0 auto', padding: '36px 24px', textAlign: 'center' } },
      h(HearthAvatar, { state: busy ? 'thinking' : 'idle', size: 84 }),
      h('div', { style: { height: 18 } }),
      h(PageTitle, { hero: true }, 'Haiku'),
      h(
        Card,
        null,
        h(
          'div',
          { style: { padding: 20 } },
          reply
            ? h(
                'p',
                { style: { whiteSpace: 'pre-wrap', margin: '0 0 16px', fontSize: 15, lineHeight: 1.8 } },
                reply,
              )
            : h(
                'p',
                { style: { margin: '0 0 16px', color: 'var(--fg2)', fontSize: 13.5 } },
                'Ask the local model for a haiku about the hearth.',
              ),
          h(Button, { variant: 'gold', disabled: busy, onClick: compose }, busy ? 'Composing…' : 'Compose'),
        ),
      ),
    ),
  );
}

exports.activate = (api) => {
  api.registerView({
    id: 'haiku',
    title: 'Haiku',
    icon: h('span', { style: { fontSize: 15, lineHeight: 1 } }, '俳'),
    component: () => h(HaikuView, { api }),
  });
  api.registerSettingsTab({
    title: 'Haiku',
    component: () =>
      h(
        'p',
        { style: { fontSize: 13.5, color: 'var(--fg2)', margin: '8px 0 0' } },
        'The reference plugin has no settings; this tab proves the surface.',
      ),
  });
  api.registerToolChip('haiku', { name: 'haiku', verb: 'compose' });
};
