import { Router } from "express";
import {
  createProductController,
  deleteProductController,
  getProductsByCategoryController,
  getProductsController,
  updateProductController,
} from "../controllers/product.controller";

const productRoutes = Router();

productRoutes.get("/", getProductsController);
productRoutes.post("/", createProductController);
productRoutes.get("/category/:categoryId", getProductsByCategoryController);
productRoutes.delete("/:id", deleteProductController);
productRoutes.put("/:id", updateProductController);

export default productRoutes;
