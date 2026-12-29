import { z } from "zod";
import { asyncHandler } from "../middleware/http";
import { createCategory, getCategories } from "../services/category.service";
import { requiredText } from "../validation/common";

const categorySchema = z.object({ name: requiredText });

export const createCategoryController = asyncHandler(async (req, res) => {
  const category = await createCategory(categorySchema.parse(req.body));
  res.status(201).json({ category, message: "Categoria criada com sucesso!" });
});

export const getCategoriesController = asyncHandler(async (_req, res) => {
  res.json(await getCategories());
});
