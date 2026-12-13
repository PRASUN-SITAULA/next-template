import "server-only"

import { createClient, type RedisClientType } from "redis"

const globalForRedis = global as unknown as {
  redisClient: RedisClientType | undefined
}

function createRedisClient(): RedisClientType {
  const client = createClient({
    url: process.env.REDIS_URL,
  })

  client.on("error", (error) => {
    console.error("Redis Client Error:", error)
  })

  return client
}

const redis = globalForRedis.redisClient ?? createRedisClient()

if (process.env.NODE_ENV !== "production") {
  globalForRedis.redisClient = redis
}

let connectionPromise: Promise<typeof redis> | null = null

export async function connectRedis() {
  if (redis.isReady) {
    return redis
  }

  if (!connectionPromise) {
    connectionPromise = redis
      .connect()
      .then(() => redis)
      .catch((error) => {
        connectionPromise = null
        throw error
      })
  }

  return await connectionPromise
}
