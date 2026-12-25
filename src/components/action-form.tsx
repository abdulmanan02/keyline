"use client";

import { useActionState, type ReactNode } from "react";

import { styles } from "@/components/styles";
import type { ActionState } from "@/lib/action";

type Props = {
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  secondary?: boolean;
};

/** A form for a server action that shows the action's error message. */
export function ActionForm({ action, submitLabel, children, className, secondary }: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className={className ?? "flex flex-col gap-3"}>
      {children}
      <button
        type="submit"
        disabled={pending}
        className={`self-start ${secondary ? styles.secondaryButton : styles.button}`}
      >
        {submitLabel}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
