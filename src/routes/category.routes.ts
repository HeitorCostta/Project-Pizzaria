import { Router } from "express";
import { createCategoryController, getCategoriesController } from "../controllers/category.controller";

const categoryRoutes = Router();

categoryRoutes.post("/", createCategoryController);
categoryRoutes.get("/", getCategoriesController);

export default categoryRoutes;
