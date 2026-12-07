import nodemailer from 'nodemailer';

export interface ResetEmailPayload {
  toEmail: string;
  toName: string;
  resetLink: string;
  expiresMinutes: number;
}

export function isEmailServiceConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendPasswordResetEmail(
  payload: ResetEmailPayload
): Promise<{ sent: boolean; provider: 'smtp' | 'unconfigured' }> {
  if (!isEmailServiceConfigured()) {
    return { sent: false, provider: 'unconfigured' };
  }

  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const fromAddress = process.env.SMTP_FROM?.trim() || 'VoltEdge AI <no-reply@voltedge.ai>';

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  const safeName = escapeHtml(payload.toName || 'VoltEdge Operator');
  const safeLink = escapeHtml(payload.resetLink);

  await transporter.sendMail({
    from: fromAddress,
    to: payload.toEmail,
    subject: 'Reset your VoltEdge AI password',
    text: [
      `Hello ${payload.toName || 'VoltEdge User'},`,
      '',
      'We received a request to reset your VoltEdge AI account password.',
      `Open the link below within ${payload.expiresMinutes} minutes to choose a new password:`,
      payload.resetLink,
      '',
      'If you did not request a password reset, you can safely ignore this message.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #131B2E;">
        <div style="background: #0A1325; color: #FFFFFF; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 20px;">VoltEdge AI</h2>
          <p style="margin: 4px 0 0; color: #4EDEA3; font-size: 13px;">Smart EV Charging Platform</p>
        </div>
        <div style="border: 1px solid #C2C6D8; border-top: none; padding: 24px; border-radius: 0 0 8px 8px; background: #FFFFFF;">
          <p style="margin-top: 0;">Hello ${safeName},</p>
          <p>We received a request to reset your VoltEdge AI password. This link expires in <strong>${payload.expiresMinutes} minutes</strong> and can only be used once.</p>
          <p style="margin: 24px 0;">
            <a href="${safeLink}" style="display: inline-block; background: #0066FF; color: #FFFFFF; text-decoration: none; padding: 12px 20px; border-radius: 6px; font-weight: 600;">Reset Password</a>
          </p>
          <p style="font-size: 12px; color: #424656;">If the button does not open, copy this link into your browser:<br />${safeLink}</p>
          <p style="font-size: 12px; color: #727687; margin-bottom: 0;">If you did not request this reset, no changes were made to your account.</p>
        </div>
      </div>
    `,
  });

  return { sent: true, provider: 'smtp' };
}
