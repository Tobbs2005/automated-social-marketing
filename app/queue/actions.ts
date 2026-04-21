"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { enqueue } from "@/lib/queue";

export async function retryPublish(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  const [pub] = db.select().from(schema.publishes).where(eq(schema.publishes.id, id)).all();
  if (!pub) return;

  db.update(schema.publishes)
    .set({ status: "pending", error: null, updatedAt: new Date() })
    .where(eq(schema.publishes.id, id))
    .run();
  enqueue({ type: "publish", payload: { publishId: id }, runAt: new Date() });
  revalidatePath("/queue");
}

export async function cancelPublish(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  db.update(schema.publishes)
    .set({ status: "missed", error: "canceled by user", updatedAt: new Date() })
    .where(eq(schema.publishes.id, id))
    .run();
  revalidatePath("/queue");
}

export async function deletePost(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  db.delete(schema.posts).where(eq(schema.posts.id, id)).run();
  revalidatePath("/queue");
}
