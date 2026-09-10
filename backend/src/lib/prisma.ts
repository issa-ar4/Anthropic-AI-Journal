import { PrismaClient } from '@prisma/client';

/**
 * A single shared PrismaClient.
 *
 * Serverless platforms (Vercel) reuse a warm process across invocations, so a
 * client created at module scope in several files would open several connection
 * pools per instance and exhaust Supabase's connection limit. Caching on
 * globalThis keeps exactly one client per process, and survives the module
 * re-evaluation that hot reload and warm starts cause.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

globalForPrisma.prisma = prisma;

export default prisma;
