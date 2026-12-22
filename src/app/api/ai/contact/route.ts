import { ai, made, need, run, saveDb, str, text } from "@/lib/ai";
import { isValidEmail } from "@/lib/sanitize";

export const POST = ai("write", 5, (_, b, __, { auth: { username } }) => {
  const category = str(b.category, "other"),
    subject = text(b.subject).slice(0, 200),
    message = text(b.message).slice(0, 2000);
  need(["bug", "feature", "account", "abuse", "other"].includes(category), "category が不正です");
  need(subject && message, "subject と message が必要です");
  const email = str(b.email) || `${username}@musetter.invalid`;
  need(isValidEmail(email), "email が不正です");
  run(
    "INSERT INTO contacts (email, category, subject, message) VALUES (?, ?, ?, ?)",
    email,
    category,
    subject,
    message,
  );
  saveDb();
  return made({ success: true, message: "お問い合わせを受け付けました" });
});
