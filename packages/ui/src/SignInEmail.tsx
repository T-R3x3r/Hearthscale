import type { CSSProperties } from 'react';

export interface SignInEmailProps {
  code: string;
  url: string;
  origin: string;
  logoUrl: string;
}

/** Inline styles and table layout survive email clients that strip stylesheets. */
export function SignInEmail({ code, url, origin, logoUrl }: SignInEmailProps) {
  const muted: CSSProperties = { color: '#4c5260', fontSize: 15, lineHeight: '24px' };
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <title>Your Hearthscale sign-in code</title>
        <style>{`@font-face{font-family:Inter;src:url('${origin}/ui/fonts/InterVariable.woff2') format('woff2');font-weight:100 900} .email-action,.email-action:visited{color:#ffffff!important;text-decoration:none!important} @media(max-width:480px){.email-content{padding:32px 20px!important}}`}</style>
      </head>
      <body
        style={{
          margin: 0,
          padding: 0,
          backgroundColor: '#f5f6f8',
          fontFamily: 'Inter, Arial, sans-serif',
          color: '#15181f',
        }}
      >
        <div style={{ display: 'none', maxHeight: 0, overflow: 'hidden' }}>
          Your sign-in code expires in 10 minutes. Enter it where you started signing in.
        </div>
        <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">
          <tbody>
            <tr>
              <td align="center" style={{ padding: '32px 12px' }}>
                <table
                  role="presentation"
                  width="100%"
                  cellPadding="0"
                  cellSpacing="0"
                  style={{ maxWidth: 560 }}
                >
                  <tbody>
                    <tr>
                      <td
                        className="email-content"
                        align="center"
                        style={{
                          padding: '40px 40px 32px',
                          backgroundColor: '#eef0f2',
                          backgroundImage:
                            'radial-gradient(ellipse 220px 160px at 0% 0%, rgba(150,192,228,.20), transparent 75%), radial-gradient(ellipse 200px 160px at 100% 100%, rgba(242,211,184,.18), transparent 75%)',
                          border: '1px solid #ffffff',
                          borderRadius: 12,
                        }}
                      >
                        <img
                          src={logoUrl}
                          alt="Hearthscale"
                          width="72"
                          height="72"
                          style={{ display: 'block', margin: '0 auto 24px', border: 0 }}
                        />
                        <h1
                          style={{
                            fontSize: 28,
                            fontWeight: 600,
                            lineHeight: '36px',
                            letterSpacing: '-0.8px',
                            margin: '0 0 12px',
                          }}
                        >
                          Your sign-in code
                        </h1>
                        <p style={{ ...muted, margin: '0 0 28px' }}>
                          Enter this code in the browser where you started signing in.
                        </p>
                        <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">
                          <tbody>
                            <tr>
                              <td
                                align="center"
                                style={{
                                  padding: '24px 8px',
                                  backgroundColor: '#f5f6f8',
                                  backgroundImage:
                                    'linear-gradient(135deg, rgba(255,255,255,.85), rgba(255,255,255,.25))',
                                  border: '1px solid #ffffff',
                                  borderRadius: 12,
                                  boxShadow: '0 4px 20px rgba(95,72,40,.06)',
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: 38,
                                    fontWeight: 650,
                                    letterSpacing: '8px',
                                    lineHeight: '48px',
                                    color: '#15181f',
                                  }}
                                >
                                  {code}
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        <p style={{ ...muted, margin: '16px 0 28px', fontSize: 13 }}>
                          This code expires in 10 minutes and works once.
                        </p>
                        <p style={{ ...muted, margin: '0 0 16px' }}>Signing in on this device?</p>
                        <table role="presentation" cellPadding="0" cellSpacing="0" align="center">
                          <tbody>
                            <tr>
                              <td
                                align="center"
                                style={{
                                  backgroundColor: '#15181f',
                                  borderRadius: 8,
                                  padding: '14px 24px',
                                }}
                              >
                                <a
                                  className="email-action"
                                  href={url}
                                  style={{
                                    display: 'inline-block',
                                    color: '#ffffff',
                                    textDecoration: 'none',
                                    fontSize: 14,
                                    fontWeight: 600,
                                  }}
                                >
                                  <span style={{ color: '#ffffff' }}>Continue to Hearthscale</span>
                                </a>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        <p
                          style={{ ...muted, fontSize: 12, lineHeight: '20px', margin: '24px 0 0' }}
                        >
                          The button opens a confirmation page. Use the code above to sign in on a
                          different device.
                        </p>
                      </td>
                    </tr>
                    <tr>
                      <td
                        align="center"
                        style={{ ...muted, fontSize: 12, lineHeight: '20px', padding: '24px 16px' }}
                      >
                        If you didn’t request this email, you can ignore it.
                        <br />
                        Never share this code with anyone.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}
