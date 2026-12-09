import type { NotificationChannel } from "./channel";

export const emailChannel: NotificationChannel = {
  name: "email",
  isConfigured: () =>
    !!process.env.RESEND_API_KEY &&
    !!(process.env.REMINDER_EMAIL_TO ?? process.env.ALLOWED_EMAIL),
  async send({ subject, text }) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        // onboarding@resend.dev works for testing until a domain is verified.
        from: process.env.RESEND_FROM ?? "Devengo <onboarding@resend.dev>",
        to: [process.env.REMINDER_EMAIL_TO ?? process.env.ALLOWED_EMAIL],
        subject,
        text,
      }),
    });
    if (!res.ok) throw new Error(`resend responded ${res.status}`);
  },
};
