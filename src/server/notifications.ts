export async function notifyAdminNewContactMessage(params: {
  fullName: string;
  email: string;
  phone?: string | null;
  organization?: string | null;
  subject?: string | null;
  message: string;
  messageId: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.CONTACT_NOTIFY_TO?.trim();
  const from =
    process.env.CONTACT_NOTIFY_FROM?.trim() ||
    'Portfolio <onboarding@resend.dev>';

  if (!apiKey || !to) {
    return false;
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: params.email,
        subject: params.subject
          ? `[Portfolio Contact] ${params.subject}`
          : `[Portfolio Contact] New message from ${params.fullName}`,
        text: [
          `Message ID: ${params.messageId}`,
          `From: ${params.fullName} <${params.email}>`,
          params.phone ? `Phone: ${params.phone}` : null,
          params.organization ? `Organization: ${params.organization}` : null,
          params.subject ? `Subject: ${params.subject}` : null,
          '',
          params.message,
        ]
          .filter((line) => line !== null)
          .join('\n'),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
