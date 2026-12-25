"use client";

import { Priority, RequestCategory } from "@prisma/client";

import { createRequestAction, createUploadAction } from "@/app/actions/requests";
import { ActionForm } from "@/components/action-form";
import { styles } from "@/components/styles";
import type { ActionState } from "@/lib/action";
import { label } from "@/lib/labels";
import { MAX_PHOTOS, PHOTO_TYPES } from "@/lib/uploads";

/** Upload the chosen photos straight to storage, then submit the form with their keys. */
async function uploadThenCreate(previous: ActionState, formData: FormData): Promise<ActionState> {
  const files = formData
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  formData.delete("photos");
  if (files.length > MAX_PHOTOS) return { error: `Attach up to ${MAX_PHOTOS} photos` };

  for (const file of files) {
    const { upload, error } = await createUploadAction({ contentType: file.type, size: file.size });
    if (!upload) return { error };
    const response = await fetch(upload.url, {
      method: "PUT",
      body: file,
      headers: { "content-type": file.type },
    }).catch(() => null);
    if (!response?.ok) return { error: `Could not upload ${file.name}` };
    formData.append("attachmentKey", upload.key);
  }
  return createRequestAction(previous, formData);
}

type Props = { units: { id: string; name: string }[] };

export function NewRequestForm({ units }: Props) {
  return (
    <ActionForm action={uploadThenCreate} submitLabel="Send request">
      <label className={styles.label}>
        Unit
        <select name="unitId" required className={styles.input}>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        Title
        <input name="title" required maxLength={120} className={styles.input} />
      </label>
      <label className={styles.label}>
        What is wrong?
        <textarea name="description" required rows={4} className={styles.input} />
      </label>
      <label className={styles.label}>
        Category
        <select name="category" required className={styles.input}>
          {Object.values(RequestCategory).map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        Priority
        <select name="priority" defaultValue="MEDIUM" className={styles.input}>
          {Object.values(Priority).map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        Photos (up to {MAX_PHOTOS}, 5 MB each)
        <input name="photos" type="file" multiple accept={PHOTO_TYPES.join(",")} />
      </label>
    </ActionForm>
  );
}
