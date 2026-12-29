import { z } from "zod";
import { asyncHandler } from "../middleware/http";
import { createClient } from "../services/client.service";
import { requiredText } from "../validation/common";

const clientSchema = z.object({ username: requiredText, telephone: requiredText });

export const createClientController = asyncHandler(async (req, res) => {
  const client = await createClient(clientSchema.parse(req.body));
  res.status(201).json(client);
});
