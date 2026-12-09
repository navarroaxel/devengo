import type { NotificationChannel } from "./channel";
import { emailChannel } from "./resend";
import { telegramChannel } from "./telegram";

export const configuredChannels = (): NotificationChannel[] =>
  [emailChannel, telegramChannel].filter((c) => c.isConfigured());
