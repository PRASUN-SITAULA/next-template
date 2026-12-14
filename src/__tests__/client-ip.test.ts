import { describe, expect, it } from "vitest"
import { getClientIp, UNKNOWN_CLIENT_IP } from "@/lib/rate-limit/client-ip"

function headersWith(entries: Record<string, string>): Headers {
  return new Headers(entries)
}

describe("getClientIp", () => {
  it("returns the first x-forwarded-for entry", () => {
    const ip = getClientIp(
      headersWith({
        "x-forwarded-for": "203.0.113.1, 70.41.3.18, 150.172.238.178",
      })
    )
    expect(ip).toBe("203.0.113.1")
  })

  it("trims whitespace and skips empty forwarded entries", () => {
    const ip = getClientIp(
      headersWith({ "x-forwarded-for": " ,  198.51.100.7 " })
    )
    expect(ip).toBe("198.51.100.7")
  })

  it("falls back to x-real-ip", () => {
    const ip = getClientIp(headersWith({ "x-real-ip": " 192.0.2.1 " }))
    expect(ip).toBe("192.0.2.1")
  })

  it("falls back to cf-connecting-ip", () => {
    const ip = getClientIp(headersWith({ "cf-connecting-ip": "2001:db8::1" }))
    expect(ip).toBe("2001:db8::1")
  })

  it("falls back to the unknown bucket when no IP header is present", () => {
    expect(getClientIp(headersWith({}))).toBe(UNKNOWN_CLIENT_IP)
  })
})
