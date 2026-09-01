/**
 * The reference client half: the diff panel's body, drawn inside the
 * app's own realm from the served design system. The shell draws the tab;
 * this module only supplies content.
 */
export default function activate(app) {
  app.panel('diff', (element) => {
    element.style.cssText = 'padding:16px;font-family:var(--font-mono);font-size:12px;';
    const title = document.createElement('div');
    title.textContent = `Diff panel — drawn by ${app.app.name} in its own realm`;
    title.style.cssText = 'color:var(--text);margin-bottom:8px;font-weight:600;';
    const body = document.createElement('pre');
    body.textContent = ['--- a/example.txt', '+++ b/example.txt', '-old line', '+new line'].join(
      '\n',
    );
    body.style.cssText = 'color:var(--mut);white-space:pre;';
    element.append(title, body);
    return () => element.replaceChildren();
  });
}
