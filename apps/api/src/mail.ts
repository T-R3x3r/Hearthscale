import { config } from './config.js';

interface Mail {
  subject: string;
  text: string;
  html: string;
}

/** One message through Resend's HTTP API, as text and as HTML. */
export async function sendMail(to: string, mail: Mail): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.mail.resendApiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from: config.mail.from, to, ...mail }),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
}

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The one shape every mail takes: the mark, a title, a few lines, one gold
 * button, and the button's address in plain text beneath it for a reader
 * whose mail shows no buttons. Everything is inline and in tables, which
 * is what mail readers render the same way.
 */
function letter({
  title,
  lines,
  action,
  url,
  closing,
}: {
  title: string;
  lines: string[];
  action: string;
  url: string;
  closing: string;
}): string {
  const font =
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif";
  const paragraph = (text: string) =>
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#3f3f46;">${text}</p>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>${escape(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#eef0f2;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef0f2;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;">
            <tr>
              <td style="padding:0 0 20px;text-align:center;">
                <img src="${config.publicUrl}/apple-touch-icon.png" width="48" height="48" alt="Hearthscale" style="display:inline-block;width:48px;height:48px;border-radius:11px;" />
              </td>
            </tr>
            <tr>
              <td style="background:#ffffff;border:1px solid #dfe2e6;border-radius:12px;padding:32px 32px 28px;font-family:${font};">
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-0.01em;color:#141416;">${escape(title)}</h1>
                ${lines.map((line) => paragraph(escape(line))).join('\n                ')}
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 22px;">
                  <tr>
                    <td style="border-radius:8px;background:#ffb340;background-image:linear-gradient(180deg,#ffd074,#ff9d2e);">
                      <a href="${escape(url)}" style="display:inline-block;padding:12px 22px;font-family:${font};font-size:15px;font-weight:600;line-height:1;color:#1a1207;text-decoration:none;border-radius:8px;">${escape(action)}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 14px;font-size:13px;line-height:1.55;color:#71717a;word-break:break-all;">Or open this address: <a href="${escape(url)}" style="color:#71717a;">${escape(url)}</a></p>
                ${paragraph(escape(closing))}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 8px 0;text-align:center;font-family:${font};font-size:12px;line-height:1.5;color:#8b8b93;">
                Hearthscale &middot; <a href="${config.publicUrl}" style="color:#8b8b93;">hearthscale.com</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}

/** The mail behind "Forgot your password?", carrying the reset link. */
export function resetPasswordMail(email: string, url: string): Mail {
  const lines = [
    `Someone asked to reset the password of the Hearthscale account for ${email}.`,
    'If that was you, set a new one within the hour.',
  ];
  const closing = 'If it was not you, ignore this message. Nothing changes.';
  return {
    subject: 'Reset your Hearthscale password',
    text: `${lines.join(' ')}\n\n${url}\n\n${closing}`,
    html: letter({
      title: 'Reset your password',
      lines,
      action: 'Set a new password',
      url,
      closing,
    }),
  };
}
