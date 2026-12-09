export interface ReminderMessage {
  subject: string;
  text: string;
}

export interface NotificationChannel {
  /** Stored in notification_log.channel. */
  name: "email" | "telegram";
  isConfigured(): boolean;
  send(msg: ReminderMessage): Promise<void>;
}
