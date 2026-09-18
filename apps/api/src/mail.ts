import { config } from './config.js';

/** One plain-text message through Resend's HTTP API. */
export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.mail.resendApiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from: config.mail.from, to, subject, text }),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
}
