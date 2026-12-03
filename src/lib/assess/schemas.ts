import { z } from "zod";

export const ResponseSchema = z.object({
  selected: z.array(z.string().max(64)).max(20).optional(),
  pairs: z.record(z.string().max(64), z.string().max(64)).optional(),
});

const Item = z.object({ id: z.string().min(1).max(64), text: z.string().max(4000) });

export const QuestionSchema = z.object({
  id: z.uuid(),
  type: z.enum(["single", "multiple", "matching"]),
  prompt: z.string().max(8000),
  imageId: z.uuid().nullable(),
  options: z.array(Item).max(12),
  left: z.array(Item).max(12),
  right: z.array(Item).max(12),
  correct: z.array(z.string().max(64)).max(12),
  pairs: z.record(z.string().max(64), z.string().max(64)),
  explanation: z.string().max(8000),
  lessonId: z.uuid().nullable(),
  lessonSeconds: z.number().int().min(0).max(86_400).nullable(),
});

export const TestSchema = z.object({
  title: z.string().trim().min(1, "Тест атауын жазыңыз").max(200),
  revision: z.number().int(),
  items: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("question"), question: QuestionSchema }),
        z.object({
          kind: z.literal("passage"),
          id: z.uuid(),
          body: z.string().max(20_000),
          questions: z.array(QuestionSchema).max(40),
        }),
      ]),
    )
    .max(200),
});
