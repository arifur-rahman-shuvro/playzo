"use client";

import { useRef, type ReactNode } from "react";
import { Button } from "./button";

/** Native <dialog>: focus trapping, Escape and focus return come from the browser. */
export function ConfirmDialog({
  trigger,
  title,
  children,
  confirm,
  cancel,
  onConfirm,
}: {
  trigger: string;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button variant="onBlock" onClick={() => ref.current?.showModal()}>
        {trigger}
      </Button>
      <dialog
        ref={ref}
        aria-label={title}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-block border-2 border-ink bg-paper p-6 text-ink backdrop:bg-black/60"
      >
        <h2 className="text-2xl font-bold">{title}</h2>
        <p className="mt-2">{children}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button variant="outline" autoFocus onClick={() => ref.current?.close()}>
            {cancel}
          </Button>
          <Button
            onClick={() => {
              ref.current?.close();
              onConfirm();
            }}
          >
            {confirm}
          </Button>
        </div>
      </dialog>
    </>
  );
}
