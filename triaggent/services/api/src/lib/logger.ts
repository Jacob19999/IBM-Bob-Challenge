import { Logger } from "@aws-lambda-powertools/logger";

// Shared Powertools structured logger for CloudWatch Logs. Emits JSON with
// serviceName + caseId context so CloudWatch Insights queries on caseId work.
export const logger = new Logger({
  serviceName: "triaggent-api",
  logLevel: (process.env.LOG_LEVEL as "INFO" | "DEBUG" | "WARN" | "ERROR") ?? "INFO",
});
