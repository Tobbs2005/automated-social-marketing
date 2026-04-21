"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/lib/db";

const createAccountSchema = z.object({
  platform: z.enum(["tiktok", "instagram"]),
  handle: z.string().min(1),
  uploadPostProfileId: z.string().min(1),
  brandColor: z.string().optional().nullable(),
  ctaText: z.string().optional().nullable(),
});

const updateAccountSchema = createAccountSchema.partial().extend({
  id: z.coerce.number().int().positive(),
  active: z.coerce.boolean().optional(),
});

const createFolderSchema = z.object({
  name: z.string().min(1),
  driveFolderId: z.string().min(1),
  contentType: z.enum(["carousel", "broll", "audio_bg"]),
});

const attachSchema = z.object({
  accountId: z.coerce.number().int().positive(),
  folderId: z.coerce.number().int().positive(),
});

function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") o[k] = v;
  return o;
}

export async function createAccount(fd: FormData) {
  const parsed = createAccountSchema.parse(formToObject(fd));
  db.insert(schema.accounts).values(parsed).run();
  revalidatePath("/accounts");
}

export async function updateAccount(fd: FormData) {
  const parsed = updateAccountSchema.parse(formToObject(fd));
  const { id, ...rest } = parsed;
  db.update(schema.accounts).set(rest).where(eq(schema.accounts.id, id)).run();
  revalidatePath("/accounts");
}

export async function deleteAccount(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  db.delete(schema.accounts).where(eq(schema.accounts.id, id)).run();
  revalidatePath("/accounts");
}

export async function createFolder(fd: FormData) {
  const parsed = createFolderSchema.parse(formToObject(fd));
  db.insert(schema.folders).values(parsed).run();
  revalidatePath("/accounts");
}

export async function deleteFolder(fd: FormData) {
  const id = z.coerce.number().int().positive().parse(fd.get("id"));
  db.delete(schema.folders).where(eq(schema.folders.id, id)).run();
  revalidatePath("/accounts");
}

export async function attachFolder(fd: FormData) {
  const { accountId, folderId } = attachSchema.parse(formToObject(fd));
  try {
    db.insert(schema.accountFolders).values({ accountId, folderId }).run();
  } catch (e) {
    // Likely a uniqueness collision from double-submit; safe to ignore.
    if (!(e instanceof Error && /UNIQUE|constraint/i.test(e.message))) throw e;
  }
  revalidatePath("/accounts");
}

export async function detachFolder(fd: FormData) {
  const { accountId, folderId } = attachSchema.parse(formToObject(fd));
  db.delete(schema.accountFolders)
    .where(
      and(
        eq(schema.accountFolders.accountId, accountId),
        eq(schema.accountFolders.folderId, folderId),
      ),
    )
    .run();
  revalidatePath("/accounts");
}
