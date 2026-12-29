import { z } from "zod";
import { asyncHandler } from "../middleware/http";
import {
  createProduct,
  deleteProduct,
  getProducts,
  getProductsByCategory,
  updateProduct,
} from "../services/product.service";
import { idSchema, moneySchema, requiredText } from "../validation/common";

const productFields = z.object({
  price: moneySchema,
  categoryId: idSchema,
  description: z.string().nullish(),
  banner: z.string().nullish(),
});
const createProductSchema = productFields.extend({ name: requiredText });
const updateProductSchema = productFields.partial();

export const getProductsController = asyncHandler(async (_req, res) => {
  res.json(await getProducts());
});

export const createProductController = asyncHandler(async (req, res) => {
  const product = await createProduct(createProductSchema.parse(req.body));
  res.status(201).json({ product, message: "Produto criado com sucesso! 🍕" });
});

export const getProductsByCategoryController = asyncHandler(async (req, res) => {
  res.json(await getProductsByCategory(idSchema.parse(req.params.categoryId)));
});

export const deleteProductController = asyncHandler(async (req, res) => {
  const productDelete = await deleteProduct(idSchema.parse(req.params.id));
  res.json({ productDelete, message: "Produto deletado com sucesso." });
});

export const updateProductController = asyncHandler(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const productUpdate = await updateProduct(id, updateProductSchema.parse(req.body));
  res.json({ productUpdate, message: "Produto atualizado com sucesso." });
});
