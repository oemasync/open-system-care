import type { ScanResult } from "../services/junkFileScanner";
import type { SystemMetrics } from "../services/systemMetrics";
import type { ProcessInfo } from "../services/ramOptimizer";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Type guard for ScanResult
 */
export function isValidScanResult(obj: unknown): obj is ScanResult {
  return (
    isRecord(obj) &&
    Array.isArray(obj.files) &&
    typeof obj.totalSize === "number" &&
    obj.totalSize >= 0
  );
}

/**
 * Type guard for SystemMetrics
 */
export function isValidSystemMetrics(obj: unknown): obj is SystemMetrics {
  if (!isRecord(obj)) return false;
  const cpu = isRecord(obj.cpu) ? obj.cpu : null;
  const memory = isRecord(obj.memory) ? obj.memory : null;
  const disk = isRecord(obj.disk) ? obj.disk : null;
  return (
    cpu !== null &&
    typeof cpu.usage === "number" &&
    memory !== null &&
    typeof memory.total === "number" &&
    memory.total > 0 &&
    disk !== null &&
    typeof disk.total === "number" &&
    disk.total > 0
  );
}

/**
 * Type guard for ProcessInfo array
 */
export function isValidProcessInfoArray(obj: unknown): obj is ProcessInfo[] {
  return (
    Array.isArray(obj) &&
    obj.every(
      (p) =>
        isRecord(p) &&
        typeof p.pid === "number" &&
        typeof p.name === "string" &&
        typeof p.memory === "number",
    )
  );
}

/**
 * Type guard for string array
 */
export function isValidStringArray(obj: unknown): obj is string[] {
  return Array.isArray(obj) && obj.every((item) => typeof item === "string");
}

/**
 * Validate file paths (prevent path traversal)
 */
export function sanitizeFilePath(filePath: string): string {
  // Normalize path
  const normalized = filePath.replace(/\\/g, "/");

  // Remove path traversal attempts
  const sanitized = normalized
    .replace(/^(\.\.\/)+/, "")
    .replace(/\/\.\.\//g, "/");

  return sanitized;
}

/**
 * Validate that an array is non-empty
 */
export function isNonEmptyArray<T>(obj: unknown): obj is T[] {
  return Array.isArray(obj) && obj.length > 0;
}

/**
 * Validate file extension is safe
 */
export function isSafeFileExtension(
  ext: string,
  protectedExts: string[],
): boolean {
  const lowerExt = ext.toLowerCase();
  return !protectedExts.includes(lowerExt);
}
