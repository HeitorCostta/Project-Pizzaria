import { asyncHandler } from "../middleware/http";
import {
  addItem,
  addPayment,
  cancelOrder,
  createOrder,
  finishOrder,
  getOrderDetails,
  getOrders,
  removeItem,
  updateItem,
} from "../services/order.service";
import { idSchema } from "../validation/common";
import {
  cancelSchema,
  historySchema,
  itemQuantitySchema,
  itemSchema,
  orderSchema,
  paymentSchema,
} from "../validation/order";

export const createOrderController = asyncHandler(async (req, res) => {
  const order = await createOrder(orderSchema.parse(req.body));
  res.status(201).json({ order, message: "Comanda aberta com sucesso." });
});

export const getOrdersController = asyncHandler(async (req, res) => {
  const orders = await getOrders(historySchema.parse(req.query));
  res.json({ orders, message: "Consulta de comandas concluída." });
});

export const getOrderDetailsController = asyncHandler(async (req, res) => {
  res.json(await getOrderDetails(idSchema.parse(req.params.id)));
});

export const addItemController = asyncHandler(async (req, res) => {
  const item = await addItem(itemSchema.parse(req.body));
  res.status(201).json({ item, message: "Item adicionado à comanda." });
});

export const updateItemController = asyncHandler(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { amount } = itemQuantitySchema.parse(req.body);
  const item = await updateItem(id, amount);
  res.json({ item, message: "Quantidade atualizada." });
});

export const removeItemController = asyncHandler(async (req, res) => {
  const itemID = await removeItem(idSchema.parse(req.params.id));
  res.json({ itemID, message: "Item removido da comanda." });
});

export const addPaymentController = asyncHandler(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const order = await addPayment(id, paymentSchema.parse(req.body));
  res.status(201).json({ order, message: "Pagamento registrado." });
});

export const finishOrderController = asyncHandler(async (req, res) => {
  const order = await finishOrder(idSchema.parse(req.params.id));
  res.json({ order, message: "Comanda fechada." });
});

export const cancelOrderController = asyncHandler(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  const { cancelReason } = cancelSchema.parse(req.body === undefined ? {} : req.body);
  const order = await cancelOrder(id, cancelReason);
  res.json({ order, message: "Comanda cancelada." });
});
