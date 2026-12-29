import { Router } from "express";
import {
  addItemController,
  addPaymentController,
  cancelOrderController,
  createOrderController,
  finishOrderController,
  getOrderDetailsController,
  getOrdersController,
  removeItemController,
  updateItemController,
} from "../controllers/order.controller";

const orderRoutes = Router();

orderRoutes.post("/", createOrderController);
orderRoutes.get("/", getOrdersController);
orderRoutes.post("/item", addItemController);
orderRoutes.patch("/item/:id", updateItemController);
orderRoutes.delete("/item/:id", removeItemController);
orderRoutes.get("/:id/detail", getOrderDetailsController);
orderRoutes.post("/:id/payments", addPaymentController);
orderRoutes.put("/finish/:id", finishOrderController);
orderRoutes.put("/:id/cancel", cancelOrderController);

export default orderRoutes;
