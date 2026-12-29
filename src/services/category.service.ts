import { prisma } from "../lib/prisma";

export function createCategory(data: { name: string }) {
  return prisma.category.create({ data });
}

export function getCategories() {
  return prisma.category.findMany();
}
