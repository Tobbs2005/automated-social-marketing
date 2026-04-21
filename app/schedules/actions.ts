"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { initialNextRunAt, ruleSpecSchema } from "@/lib/rule-runner";

const baseSchema = z.object({
  name: z.string().min(1),
  accountId: z.coerce.number().int().positive(),
  everyDays: z.coerce.number().int().min(1).max(365).default(1),
  runAtLocalHHMM: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("09:00"),
  active: z.coerce.boolean().default(true),
  specJson: z.string(), // raw JSON string — validated via ruleSpecSchema
});

export async function createRule(fd: FormData) {
  const raw = {
    name: fd.get("name"),
    accountId: fd.get("accountId"),
    everyDays: fd.get("everyDays") ?? 1,
    runAtLocalHHMM: fd.get("runAtLocalHHMM") ?? "09:00",
    active: fd.get("active") === "on" || fd.get("active") === "true",
    specJson: fd.get("specJson") ?? "{}",
  };
  const parsed = baseSchema.parse(raw);
  const spec = ruleSpecSchema.parse(JSON.parse(parsed.specJson));

  db.insert(schema.scheduleRules)
    .values({
      name: parsed.name,
      accountId: parsed.accountId,
      contentType: spec.kind,
      specJson: parsed.specJson,
      everyDays: parsed.everyDays,
      runAtLocalHHMM: parsed.runAtLocalHHMM,
      active: parsed.active,
      nextRunAt: initialNextRunAt(parsed.everyDays, parsed.runAtLocalHHMM),
    })
    .run();
  revalidatePath("/schedules");
}

export async function toggleRule(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  const [rule] = db
    .select()
    .from(schema.scheduleRules)
    .where(eq(schema.scheduleRules.id, id))
    .all();
  if (!rule) return;
  db.update(schema.scheduleRules)
    .set({ active: !rule.active, updatedAt: new Date() })
    .where(eq(schema.scheduleRules.id, id))
    .run();
  revalidatePath("/schedules");
}

export async function deleteRule(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  db.delete(schema.scheduleRules).where(eq(schema.scheduleRules.id, id)).run();
  revalidatePath("/schedules");
}

export async function runRuleNow(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  const [rule] = db
    .select()
    .from(schema.scheduleRules)
    .where(eq(schema.scheduleRules.id, id))
    .all();
  if (!rule) return;
  db.update(schema.scheduleRules)
    .set({ nextRunAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.scheduleRules.id, id))
    .run();
  revalidatePath("/schedules");
}
