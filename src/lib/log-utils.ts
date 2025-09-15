/**
 * Utility functions for secure logging with redaction
 */

/**
 * Redacts sensitive fields from objects
 * @param obj Object to redact
 * @returns Redacted object
 */
function redactUnknown(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;

  const sensitiveKeys = ['key', 'private', 'signature'];
  if (Array.isArray(value)) {
    return value.map((v) => redactUnknown(v));
  }

  const input = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};

  for (const [key, v] of Object.entries(input)) {
    const lowerKey = key.toLowerCase();

    if (sensitiveKeys.some(k => lowerKey.includes(k))) {
      output[key] = '***REDACTED***';
      continue;
    }

    if (typeof v === 'string' && v.length > 20) {
      output[key] = `${v.substring(0, 4)}...${v.substring(v.length - 4)}`;
      continue;
    }

    output[key] = redactUnknown(v);
  }

  return output;
}

/**
 * Redacts sensitive fields from objects
 * @param obj Object to redact
 * @returns Redacted object
 */
export function redactSensitiveFields<T>(obj: T): T {
  return redactUnknown(obj) as T;
}

/**
 * Formats a debug log entry
 * @param endpoint API endpoint
 * @param data Log data
 * @returns Formatted log string
 */
export function formatDebugLog(endpoint: string, data: unknown): string {
  const timestamp = new Date().toISOString();
  return `[DEBUG][${timestamp}] Endpoint: ${endpoint}\n${JSON.stringify(data, null, 2)}`;
}