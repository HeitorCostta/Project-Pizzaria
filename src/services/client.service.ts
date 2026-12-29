import { prisma } from "../lib/prisma";

export function createClient(data: { username: string; telephone: string }) {
  return prisma.client.create({ data });
}
