// Run with DATABASE_URL set to the TEST database: `tsx scripts/e2e-age-sign-in.ts <email>` moves that email's sign-in
// attempts 11 minutes into the past. This is what "signs in after the window" means on the E2E server, whose clock is
// the real one (S3-09, JRN-06; the same approach as e2e-end-event.ts for JRN-05). Test database only.
import { PrismaClient } from '@prisma/client'

const test = process.env.DATABASE_URL_TEST
if (!test || process.env.DATABASE_URL !== test) {
  throw new Error('e2e-age-sign-in.ts runs only with DATABASE_URL set to DATABASE_URL_TEST')
}
const email = (process.argv[2] ?? '').trim().toLowerCase()
if (!email.includes('@')) throw new Error('usage: e2e-age-sign-in.ts <email>')

const prisma = new PrismaClient()
try {
  await prisma.$executeRaw`UPDATE "LoginAttempt" SET "attemptedAt" = "attemptedAt" - interval '11 minutes' WHERE "email" = ${email}`
} finally {
  await prisma.$disconnect()
}
