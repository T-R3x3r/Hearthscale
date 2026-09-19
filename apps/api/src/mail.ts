import { config } from './config.js';

/** A reply-to address sends replies to the person who wrote the message. */
export async function sendMail(
  to: string,
  subject: string,
  text: string,
  replyTo?: string,
  options?: {
    html: string;
    idempotencyKey: string;
    attachments: { filename: string; content_id: string; content: string }[];
  },
): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.mail.resendApiKey}`,
      'content-type': 'application/json',
      ...(options && { 'Idempotency-Key': options.idempotencyKey }),
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from: config.mail.from,
      to,
      subject,
      text,
      ...(options && { html: options.html, attachments: options.attachments }),
      ...(replyTo && { reply_to: replyTo }),
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}`);
  }
}
