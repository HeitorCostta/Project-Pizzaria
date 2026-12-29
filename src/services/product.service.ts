import { prisma } from "../lib/prisma";

type ProductData = {
  name: string;
  price: number;
  categoryId: string;
  description?: string | null;
  banner?: string | null;
};

export function getProducts() {
  return prisma.product.findMany();
}

export function createProduct({ categoryId, ...data }: ProductData) {
  return prisma.product.create({
    data: { ...data, category: { connect: { id: categoryId } } },
  });
}

export function getProductsByCategory(categoryId: string) {
  return prisma.product.findMany({ where: { categoryId } });
}

export function deleteProduct(id: string) {
  return prisma.product.delete({ where: { id } });
}

export function updateProduct(id: string, { categoryId, ...data }: Partial<Omit<ProductData, "name">>) {
  return prisma.product.update({
    where: { id },
    data: { ...data, category: categoryId ? { connect: { id: categoryId } } : undefined },
  });
}
