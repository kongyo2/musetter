import { attempt, run, saveDb, type Row } from "./db";

export const logAudit = (action: string, o: Row = {}) =>
  attempt("Failed to write audit log:", () => {
    run(
      "INSERT INTO audit_logs (action, user_id, target_user_id, ip_address, user_agent, details) VALUES (?, ?, ?, ?, ?, ?)",
      action,
      o.userId ?? null,
      o.targetUserId ?? null,
      o.ipAddress ?? null,
      o.userAgent ?? null,
      o.details ?? null,
    );
    saveDb();
  });
