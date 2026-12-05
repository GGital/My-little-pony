// Run with DATABASE_URL set to the TEST database: `tsx scripts/e2e-end-event.ts <eventId>` moves that event so it
// ended a minute ago. This is what "the clock moves past the end" means on the E2E server, whose clock is the real one
// (S3-04, JRN-05). Test database only.
import { PrismaClient } from '@prisma/client'

const test = process.env.DATABASE_URL_TEST
if (!test || process.env.DATABASE_URL !== test) {
  throw new Error('e2e-end-event.ts runs only with DATABASE_URL set to DATABASE_URL_TEST')
}
const id = Number(process.argv[2])
if (!Number.isInteger(id) || id < 1) throw new Error('usage: e2e-end-event.ts <eventId>')

const prisma = new PrismaClient()
try {
  const now = Date.now()
  await prisma.event.update({
    where: { id },
    data: { startAt: new Date(now - 5 * 3_600_000), endAt: new Date(now - 60_000) },
  })
} finally {
  await prisma.$disconnect()
}
