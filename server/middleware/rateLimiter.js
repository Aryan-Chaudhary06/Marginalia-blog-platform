// Manual token bucket implementation — demonstrates concurrent request
// handling with shared mutable state.
//
// Why token bucket over a naive fixed-window counter:
//   - A fixed window ("max 5 requests per 60s window") allows a burst of
//     2x the limit right at the window boundary (5 at 0:59, 5 more at 1:00).
//   - A token bucket refills continuously and smooths bursts: each client
//     gets a bucket of `capacity` tokens that drains 1 token per request and
//     refills at `refillRatePerSec` tokens/sec, so the long-run admitted
//     rate is bounded even though short bursts up to `capacity` are allowed.
//
// Storage: a plain JS object keyed by client IP, living in the Node process
// memory: `{ ip: { tokens, lastRefill } }`. This is intentionally simple
// (no Redis) for a single-process demo; the in-memory map IS the shared
// mutable state every concurrent request reads and mutates, which is the
// part worth highlighting on a resume — it shows the candidate understands
// race conditions on shared state even without a real distributed system.
// In a multi-instance deployment this would need to move to a shared store
// (e.g. Redis) since each Node process would otherwise keep its own bucket.

const buckets = {}; // { [ip]: { tokens: number, lastRefill: number (ms epoch) } }

const DEFAULT_CAPACITY = 5; // max burst size
const DEFAULT_REFILL_RATE_PER_SEC = 5 / 60; // 5 tokens per 60 seconds

/**
 * Refill the bucket for a given key based on elapsed time, then attempt to
 * consume one token. Returns true if the request is allowed.
 *
 * NOTE on concurrency: Node.js executes JS on a single thread, so this
 * function body runs to completion before the event loop can interleave
 * another request's synchronous logic. That single-threaded execution model
 * is exactly what makes a plain object safe to use here as "shared mutable
 * state" without a mutex — there is no preemption mid-function. This is
 * worth calling out explicitly because it's a common interview question:
 * "is this thread-safe?" Answer: yes, by virtue of the JS event loop, not
 * because of any locking we wrote ourselves.
 */
function consumeToken(key, capacity, refillRatePerSec) {
  const now = Date.now();
  let bucket = buckets[key];

  if (!bucket) {
    bucket = { tokens: capacity, lastRefill: now };
    buckets[key] = bucket;
  }

  // Refill proportional to elapsed time since last check.
  const elapsedSec = (now - bucket.lastRefill) / 1000;
  const refillAmount = elapsedSec * refillRatePerSec;

  if (refillAmount > 0) {
    bucket.tokens = Math.min(capacity, bucket.tokens + refillAmount);
    bucket.lastRefill = now;
  }

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { allowed: true, remaining: Math.floor(bucket.tokens) };
  }

  return { allowed: false, remaining: 0 };
}

/**
 * Express middleware factory. Pass custom capacity/refill rate per route if
 * needed (e.g. stricter limits on /login than on general read endpoints).
 */
function tokenBucketRateLimiter(options = {}) {
  const capacity = options.capacity || DEFAULT_CAPACITY;
  const refillRatePerSec = options.refillRatePerSec || DEFAULT_REFILL_RATE_PER_SEC;

  return function rateLimiterMiddleware(req, res, next) {
    // Prefer X-Forwarded-For if behind a proxy/load balancer, fall back to
    // the raw socket address. In production this should be hardened against
    // header spoofing (e.g. only trust X-Forwarded-For from a known proxy).
    const key = req.ip || req.connection.remoteAddress || 'unknown';

    const { allowed, remaining } = consumeToken(key, capacity, refillRatePerSec);

    res.setHeader('X-RateLimit-Limit', capacity);
    res.setHeader('X-RateLimit-Remaining', remaining);

    if (!allowed) {
      res.setHeader('Retry-After', Math.ceil(1 / refillRatePerSec));
      return res.status(429).json({
        message: 'Too many requests. Please try again later.',
      });
    }

    next();
  };
}

// Periodic cleanup so the `buckets` object doesn't grow unbounded with
// one-off IPs that never come back. Runs every 10 minutes, evicts buckets
// untouched for over 30 minutes. Not strictly required for correctness, but
// matters for long-running processes — otherwise this is a slow memory leak.
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const STALE_THRESHOLD_MS = 30 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const key of Object.keys(buckets)) {
    if (now - buckets[key].lastRefill > STALE_THRESHOLD_MS) {
      delete buckets[key];
    }
  }
}, CLEANUP_INTERVAL_MS);

module.exports = { tokenBucketRateLimiter, buckets };
