import { config } from './config.js';

/** One plain-text message through Resend's HTTP API. A reply-to address
 *  makes an answer go to the person who wrote, not to the sender. */
export async function sendMail(
  to: string,
  subject: string,
  text: string,
  replyTo?: string,
): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.mail.resendApiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: config.mail.from,
      to,
      subject,
      text,
      ...(replyTo && { reply_to: replyTo }),
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${await response.text()}`);
  }
}
