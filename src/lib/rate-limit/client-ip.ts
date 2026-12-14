export const UNKNOWN_CLIENT_IP = "unknown"

interface HeaderSource {
  get: (name: string) => string | null
}

function firstForwardedFor(value: string | null): string | undefined {
  const first = value
    ?.split(",")
    .map((part) => part.trim())
    .find((part) => part.length > 0)
  return first
}

/**
 * Best-effort client IP from proxy headers, in priority order:
 * `x-forwarded-for` (first entry), `x-real-ip`, then `cf-connecting-ip`.
 *
 * These headers are only trustworthy when a proxy you control sets or
 * overwrites them (e.g. your platform/CDN). Without such a proxy a client
 * can spoof them. Falls back to a shared "unknown" bucket so requests are
 * still limited (collectively) rather than exempt.
 */
export function getClientIp(headers: HeaderSource): string {
  const forwardedFor = firstForwardedFor(headers.get("x-forwarded-for"))
  if (forwardedFor) {
    return forwardedFor
  }

  const realIp = headers.get("x-real-ip")?.trim()
  if (realIp) {
    return realIp
  }

  const cloudflareIp = headers.get("cf-connecting-ip")?.trim()
  if (cloudflareIp) {
    return cloudflareIp
  }

  return UNKNOWN_CLIENT_IP
}
