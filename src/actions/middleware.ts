import { headers } from "next/headers"
import { createMiddleware } from "next-safe-action"
import { auth, type Session } from "@/lib/auth"
import { getClientIp } from "@/lib/rate-limit/client-ip"
import { rateLimit } from "@/lib/rate-limit/sliding-window"
import { ActionError } from "./safe-action"

const AUTHENTICATED_RATE_LIMIT_MAX_REQUESTS = 30
const PUBLIC_RATE_LIMIT_MAX_REQUESTS = 30
const RATE_LIMIT_WINDOW_MS = 60_000

// Authenticate the user
export const authenticationMiddleware = createMiddleware<{
  metadata: { name: string }
}>().define(async ({ next }) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    throw new ActionError("User is not authenticated")
  }
  return next({
    ctx: { session },
  })
})

export const authorizationMiddleware = createMiddleware<{
  metadata: { name: string }
  ctx: { session: Session }
}>().define(async ({ next, ctx }) => {
  if (ctx.session.user.role !== "admin") {
    throw new ActionError("User is not authorized")
  }
  return next({ ctx: { session: ctx.session } })
})

export const rateLimitMiddleware = createMiddleware<{
  metadata: { name: string }
  ctx: { session: Session }
}>().define(async ({ next, ctx, metadata }) => {
  const data = await rateLimit(
    AUTHENTICATED_RATE_LIMIT_MAX_REQUESTS,
    RATE_LIMIT_WINDOW_MS,
    `user:${ctx.session.user.id}`,
    metadata.name
  )

  if (data.allowed === false) {
    throw new ActionError("Too many requests. Try again later")
  }

  return next({ ctx: { session: ctx.session } })
})

// Rate-limit unauthenticated actions by client IP (per action name).
// Fails closed: if Redis is unreachable the request is rejected rather
// than leaving public actions unprotected during an outage.
export const publicRateLimitMiddleware = createMiddleware<{
  metadata: { name: string }
}>().define(async ({ next, metadata }) => {
  const ip = getClientIp(await headers())

  const data = await rateLimit(
    PUBLIC_RATE_LIMIT_MAX_REQUESTS,
    RATE_LIMIT_WINDOW_MS,
    `ip:${ip}`,
    metadata.name
  )

  if (data.allowed === false) {
    throw new ActionError("Too many requests. Try again later")
  }

  return next({ ctx: {} })
})
