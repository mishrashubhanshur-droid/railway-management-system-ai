import { Router } from "express";
import { getAssistantReply } from "../services/aiService.js";

const router = Router();

router.post("/chat", async (req, res, next) => {
  try {
    const message = String(req.body?.message || "").trim();
    if (!message) return res.status(400).json({ success: false, message: "Message is required." });
    if (message.length > 1000) return res.status(400).json({ success: false, message: "Message is too long." });
    const result = await getAssistantReply(message);
    res.json({
      success: true,
      reply: result.reply,
      provider: result.provider,
      model: result.model,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
