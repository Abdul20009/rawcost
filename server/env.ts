export interface Env {
  DB: D1Database;
  GEMINI_API_KEY?: string;
  WHATSAPP_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_URL?: string;
  REMINDER_RECIPIENTS?: string;
}
