/**
 * The reference provider plugin's shell panel: one field that delivers the
 * upstream key to the inference client's write-only key route. The key
 * lands in this machine's OS keychain; no read-back route exists, so the
 * field never shows a stored key.
 */
const React = require('react');
const { Button, Card, TextField } = require('@hearthscale/ui');

const h = React.createElement;

function KeyPanel({ api }) {
  const [key, setKey] = React.useState('');
  const [state, setState] = React.useState('idle');
  const provider = api.manifest.providers[0];

  const save = async () => {
    setState('saving');
    try {
      const res = await fetch(`${api.controlUrl}/control/provider/key`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ keyRef: provider.keyRef, key }),
      });
      setState(res.ok ? 'saved' : 'error');
    } catch {
      setState('error');
    }
    setKey('');
  };

  return h(
    Card,
    null,
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: 14, padding: 18 } },
      h(TextField, {
        label: 'API key',
        labelNote: '(stored in this machine’s keychain, write-only)',
        type: 'password',
        value: key,
        onChange: (e) => {
          setKey(e.target.value);
          setState('idle');
        },
        hint: `Requests for ${provider.models.join(', ')} are sent to ${provider.baseUrl} with this key.`,
      }),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 12 } },
        h(
          Button,
          { variant: 'gold', size: 'sm', disabled: !key || state === 'saving', onClick: save },
          state === 'saving' ? 'Saving…' : 'Save key',
        ),
        state === 'saved' &&
          h('span', { style: { fontSize: 12.5, color: 'var(--fg2)' } }, 'Saved to the keychain.'),
        state === 'error' &&
          h('span', { style: { fontSize: 12.5, color: 'var(--danger)' } }, 'Could not save the key.'),
      ),
    ),
  );
}

exports.activate = (api) => {
  api.registerPanel({
    title: api.manifest.name,
    component: () => h(KeyPanel, { api }),
  });
};
