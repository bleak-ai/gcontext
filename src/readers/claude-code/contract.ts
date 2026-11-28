import { z } from "zod";

export const RecordEvent = z.object({
  type: z.string(),
  isSidechain: z.boolean().optional(),
}).passthrough();

export const Message = z.object({
  type: z.enum(["user", "assistant"]),
  sessionId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  timestamp: z.string().datetime({ offset: true }),
  message: z.object({
    content: z.union([z.string(), z.array(z.object({ type: z.string() }).passthrough())]),
  }),
});

export const Text = z.object({ type: z.literal("text"), text: z.string() });
export const ToolUse = z.object({ type: z.literal("tool_use"), id: z.string().min(1), name: z.string().min(1) });
export const ToolResult = z.object({ type: z.literal("tool_result"), tool_use_id: z.string().min(1), is_error: z.boolean().optional() });
