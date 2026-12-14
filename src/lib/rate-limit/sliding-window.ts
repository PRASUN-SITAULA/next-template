import { connectRedis } from "../redis"

// Atomic sliding-window log: prune -> count -> decide -> record, in one
// script, so concurrent requests cannot interleave between count and add.
// KEYS[1]: sorted-set key
// ARGV: now, windowStart, limit, windowMs, member
// Returns: { allowed (1/0), remaining, retryAfterMs }
const RATE_LIMIT_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[2])

local now = tonumber(ARGV[1])
local limit = tonumber(ARGV[3])
local windowMs = tonumber(ARGV[4])
local count = redis.call('ZCARD', KEYS[1])

if count >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local retryAfterMs = 0
  if oldest[2] then
    retryAfterMs = math.max(0, tonumber(oldest[2]) + windowMs - now)
  end
  redis.call('PEXPIRE', KEYS[1], windowMs)
  return {0, 0, retryAfterMs}
end

redis.call('ZADD', KEYS[1], now, ARGV[5])
redis.call('PEXPIRE', KEYS[1], windowMs)
return {1, limit - count - 1, 0}
`

export async function rateLimit(
  limit: number,
  windowMs: number,
  identifier: string,
  actionName: string
): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }> {
  const key = `rl:${identifier}:${actionName}`
  const now = Date.now()
  const windowStart = now - windowMs
  const member = `${now}:${crypto.randomUUID()}`

  const client = await connectRedis()

  const reply = await client.eval(RATE_LIMIT_SCRIPT, {
    arguments: [
      String(now),
      String(windowStart),
      String(limit),
      String(windowMs),
      member,
    ],
    keys: [key],
  })

  const [allowedFlag, remaining, retryAfterMs] = Array.isArray(reply)
    ? reply
    : []

  if (
    typeof allowedFlag !== "number" ||
    typeof remaining !== "number" ||
    typeof retryAfterMs !== "number"
  ) {
    throw new Error("Unexpected reply from Redis rate-limit script")
  }

  return { allowed: allowedFlag === 1, remaining, retryAfterMs }
}
