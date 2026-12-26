"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";

import { styles } from "@/components/styles";
import type { ActionState } from "@/lib/action";

type Props = {
  action: (previous: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  secondary?: boolean;
};

const initial: ActionState = {};

/** A form for a server action that shows the action's error message. */
export function ActionForm({ action, submitLabel, children, className, secondary }: Props) {
  const [state, formAction, pending] = useActionState(action, initial);
  const form = useRef<HTMLFormElement>(null);

  // Left to itself, React empties a form as soon as its action returns, even when it returned an
  // error to correct. So submit by hand, and clear the form only once the action has worked.
  useEffect(() => {
    if (state !== initial && !state.error) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      // Used when the form is sent before the page's script has loaded.
      action={formAction}
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className={className ?? "flex flex-col gap-3"}
    >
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
