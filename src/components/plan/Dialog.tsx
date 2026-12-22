import { useId, useLayoutEffect, useRef } from 'react';

/** Modal dialog; render it to open it and stop rendering it to close it. */
export default function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Closing before the element is removed returns focus to where it was
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Escape. A file input inside the dialog also bubbles its own cancel event.
      onCancel={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-5 shadow-xl backdrop:bg-black/40"
    >
      <h2 id={titleId} className="mb-3 text-lg font-semibold text-gray-900">{title}</h2>
      {children}
    </dialog>
  );
}

export function DialogButton({
  primary,
  ...props
}: { primary?: boolean } & React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${
        primary
          ? 'bg-blue-600 text-white hover:bg-blue-700'
          : 'border border-gray-300 text-gray-700 hover:bg-gray-50'
      }`}
    />
  );
}
