import type { NotificationChannel } from "./channel";

export const telegramChannel: NotificationChannel = {
  name: "telegram",
  isConfigured: () =>
    !!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_CHAT_ID,
  async send({ subject, text }) {
    const res = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: process.env.TELEGRAM_CHAT_ID,
          text: `${subject}\n${text}`,
        }),
      },
    );
    // Don't include the URL in the error: it contains the bot token.
    if (!res.ok) throw new Error(`telegram responded ${res.status}`);
  },
};
