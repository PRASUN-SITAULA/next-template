import { beforeEach, describe, expect, it, vi } from "vitest"
import { publicRateLimitMiddleware } from "@/actions/middleware"
import { ActionError } from "@/actions/safe-action"
import { rateLimit } from "@/lib/rate-limit/sliding-window"

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
}))

vi.mock("@/lib/rate-limit/sliding-window", () => ({
  rateLimit: vi.fn(),
}))

import { headers } from "next/headers"

const runMiddleware = publicRateLimitMiddleware as unknown as (args: {
  next: ReturnType<typeof vi.fn>
  metadata: { name: string }
}) => Promise<unknown>

const rateLimitMock = vi.mocked(rateLimit)
const headersMock = vi.mocked(headers)

function setupNext() {
  return vi.fn().mockResolvedValue("next-result")
}

beforeEach(() => {
  vi.clearAllMocks()
  headersMock.mockResolvedValue(
    new Headers({ "x-forwarded-for": "203.0.113.1, 70.41.3.18" })
  )
})

describe("publicRateLimitMiddleware", () => {
  it("allows the request and keys the limit by IP + action name", async () => {
    rateLimitMock.mockResolvedValue({
      allowed: true,
      remaining: 29,
      retryAfterMs: 0,
    })
    const next = setupNext()

    await runMiddleware({ metadata: { name: "contact-form" }, next })

    expect(rateLimitMock).toHaveBeenCalledWith(
      30,
      60_000,
      "ip:203.0.113.1",
      "contact-form"
    )
    expect(next).toHaveBeenCalledOnce()
  })

  it("uses the shared unknown bucket when no IP header is present", async () => {
    headersMock.mockResolvedValue(new Headers())
    rateLimitMock.mockResolvedValue({
      allowed: true,
      remaining: 29,
      retryAfterMs: 0,
    })
    const next = setupNext()

    await runMiddleware({ metadata: { name: "contact-form" }, next })

    expect(rateLimitMock).toHaveBeenCalledWith(
      30,
      60_000,
      "ip:unknown",
      "contact-form"
    )
    expect(next).toHaveBeenCalledOnce()
  })

  it("blocks the request when the limit is exceeded", async () => {
    rateLimitMock.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 5000,
    })
    const next = setupNext()

    await expect(
      runMiddleware({ metadata: { name: "contact-form" }, next })
    ).rejects.toBeInstanceOf(ActionError)
    expect(next).not.toHaveBeenCalled()
  })

  it("fails closed when Redis is unavailable", async () => {
    rateLimitMock.mockRejectedValue(new Error("Redis connection refused"))
    const next = setupNext()

    await expect(
      runMiddleware({ metadata: { name: "contact-form" }, next })
    ).rejects.toThrow("Redis connection refused")
    expect(next).not.toHaveBeenCalled()
  })
})
