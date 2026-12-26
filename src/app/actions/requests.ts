"use server";

import type { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { parseEnv } from "@/env";
import { runAction, type ActionState } from "@/lib/action";
import { getActionContext } from "@/lib/context";
import { db, prisma } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { ALL_ROLES, STAFF_ROLES } from "@/lib/roles";
import { getStorage } from "@/lib/storage";
import { isOwnUploadKey, MAX_PHOTOS, newUploadKey, uploadRequest } from "@/lib/uploads";
import { runJobsSoon } from "@/server/jobs/run";
import {
  addComment,
  assignInput,
  assignPartner,
  commentInput,
  createRequest,
  newRequestInput,
  transitionInput,
  transitionRequest,
} from "@/server/requests";

const CAN_RAISE: readonly Role[] = ["OWNER", "MANAGER", "TENANT"];

const attachmentKeys = z.array(z.string()).max(MAX_PHOTOS, `Attach up to ${MAX_PHOTOS} photos`);

/** Step one of an upload: hand the browser a signed URL for one file. */
export async function createUploadAction(file: { contentType: string; size: number }) {
  let upload: { key: string; url: string } | undefined;
  const state = await runAction(async () => {
    const actor = await getActionContext(CAN_RAISE);
    const { contentType, size } = uploadRequest.parse(file);
    const rate = await rateLimit(
      prisma,
      "uploadByUser",
      actor.userId,
      parseEnv(process.env).AUTH_SECRET,
    );
    if (!rate.ok) throw new DomainError("That is a lot of photos. Please try again in an hour");
    const key = newUploadKey(actor);
    upload = { key, url: await getStorage().uploadUrl(key, contentType, size) };
  });
  return { ...state, upload };
}

export async function createRequestAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(CAN_RAISE);
    const input = newRequestInput.parse(Object.fromEntries(formData));

    // Check the files before opening a transaction, and trust only what storage reports.
    const keys = attachmentKeys.parse(formData.getAll("attachmentKey"));
    if (!keys.every((key) => isOwnUploadKey(actor, key))) {
      throw new DomainError("Unknown attachment");
    }
    const attachments = await Promise.all(keys.map((key) => getStorage().verifyPhoto(key)));

    const request = await db.$withRls(actor, (tx) => createRequest(tx, actor, input, attachments));
    runJobsSoon();
    redirect(`/requests/${request.id}`);
  });
}

export async function addCommentAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(ALL_ROLES);
    const input = commentInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => addComment(tx, actor, input));
    revalidatePath(`/requests/${input.requestId}`);
  });
}

export async function transitionAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(ALL_ROLES);
    const { requestId, to } = transitionInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => transitionRequest(tx, actor, requestId, to));
    revalidatePath(`/requests/${requestId}`);
  });
}

export async function assignPartnerAction(_: ActionState, formData: FormData) {
  return runAction(async () => {
    const actor = await getActionContext(STAFF_ROLES);
    const input = assignInput.parse(Object.fromEntries(formData));
    await db.$withRls(actor, (tx) => assignPartner(tx, actor, input));
    revalidatePath(`/requests/${input.requestId}`);
  });
}
