const buckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Simple in-memory rate limiter for auth and sensitive endpoints.
 */
export function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean } {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }
  if (entry.count >= maxRequests) {
    return { allowed: false };
  }
  entry.count += 1;
  return { allowed: true };
}
