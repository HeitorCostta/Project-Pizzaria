import cors from "cors";
import express from "express";
import { errorHandler, notFound } from "./middleware/http";
import categoryRoutes from "./routes/category.routes";
import clientRoutes from "./routes/client.routes";
import orderRoutes from "./routes/order.routes";
import productRoutes from "./routes/product.routes";

export const app = express();

app.use(cors());
app.use(express.json());

app.use("/products", productRoutes);
app.use("/clients", clientRoutes);
app.use("/categories", categoryRoutes);
app.use("/orders", orderRoutes);

app.get("/", (_req, res) => {
  res.json({ message: "API Pizza Running 🍕" });
});

app.use(notFound);
app.use(errorHandler);
