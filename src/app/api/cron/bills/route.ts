import { getTranslations } from "next-intl/server";
import { businessToday } from "@/lib/dates";
import {
  generateAll,
  markDue,
  sendReminders,
  type ReminderText,
} from "@/server/services/bills";

// Bearer-protected. Idempotent: safe to run more than once a day.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const today = businessToday();
  const locale = process.env.REMINDER_LOCALE === "en" ? "en" : "es";
  try {
    const created = await generateAll(today);
    const due = await markDue(today);

    const t = await getTranslations({ locale, namespace: "Reminders" });
    const text: ReminderText = {
      subject: ({ name, days }) => t("subject", { name, days }),
      body: ({ name, date, amount }) =>
        amount
          ? t("bodyWithAmount", { name, date, amount })
          : t("body", { name, date }),
    };
    const reminders = await sendReminders(today, text, locale);
    return Response.json({ created, due, reminders });
  } catch (error) {
    console.error("bills cron failed", error);
    return Response.json({ error: "bills_failed" }, { status: 502 });
  }
}
