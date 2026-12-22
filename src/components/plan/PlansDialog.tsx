import { useEffect, useRef, useState } from 'react';
import type { FirePlan } from '../../engine/types';
import { parsePlan, usePlanStore } from '../../store/plan-store';
import {
  deleteSavedPlan,
  readSavedPlans,
  renameSavedPlan,
  savePlanAs,
  type SavedPlan,
} from '../../store/saved-plans';
import { createShareLink } from '../../store/share-link';
import Dialog, { DialogButton } from './Dialog';

/** Message the page shows once the dialog is closed. */
export interface Notice {
  kind: 'info' | 'error';
  text: string;
  /** Offer to bring back the plan that was just replaced. */
  canUndo?: boolean;
}

/** Question shown in place of a saved plan's row or the save form. */
type Pending = { action: 'rename' | 'delete' | 'overwrite'; name: string };

const INPUT_CLASS =
  'min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function PlansDialog({
  onClose,
  onNotice,
}: {
  onClose: () => void;
  onNotice: (notice: Notice) => void;
}) {
  const plan = usePlanStore((s) => s.plan);
  const previousPlan = usePlanStore((s) => s.previousPlan);
  const replacePlan = usePlanStore((s) => s.replacePlan);
  const resetPlan = usePlanStore((s) => s.resetPlan);

  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>(readSavedPlans);
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState<{ kind: Notice['kind']; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Built ahead of the click: some browsers only allow copying directly in the handler
  const [shareLink, setShareLink] = useState<string | null>(null);
  useEffect(() => {
    const { origin, pathname } = window.location;
    createShareLink(plan, origin + pathname).then(setShareLink, console.error);
  }, [plan]);

  /** Run a change to the saved plans and show its outcome. */
  const change = (update: () => SavedPlan[], done: string) => {
    try {
      setSavedPlans(update());
      setPending(null);
      setStatus({ kind: 'info', text: done });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'storage is unavailable';
      setStatus({ kind: 'error', text: `Could not save the change: ${reason}` });
    }
  };

  const save = () => {
    change(() => savePlanAs(name.trim(), plan), `Saved "${name.trim()}".`);
  };

  const switchTo = (next: FirePlan, text: string) => {
    replacePlan(next);
    onNotice({ kind: 'info', text, canUndo: true });
    onClose();
  };

  const copyLink = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      setStatus({ kind: 'info', text: 'Link copied. Anyone who has it can see all your inputs.' });
    } catch {
      setStatus({ kind: 'error', text: 'Your browser did not allow copying the link.' });
    }
  };

  const exportFile = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'last-long-plan.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    try {
      switchTo(parsePlan(await file.text()), `Opened "${file.name}".`);
    } catch (error) {
      console.error('Failed to import a plan file:', error);
      setStatus({ kind: 'error', text: `"${file.name}" is not a Last Long plan file.` });
    }
  };

  return (
    <Dialog title="Plans" onClose={onClose}>
      <p className="mb-3 text-sm text-gray-600">
        The plan you are editing is kept automatically. Save it under a name to keep several.
        Plans stay in this browser.
      </p>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (savedPlans.some((saved) => saved.name === name.trim())) {
            setStatus(null);
            setPending({ action: 'overwrite', name: name.trim() });
          } else {
            save();
          }
        }}
      >
        <input
          aria-label="Name for the current plan"
          placeholder="Name for the current plan"
          required
          pattern=".*\S.*"
          maxLength={60}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setPending(null);
          }}
          className={INPUT_CLASS}
        />
        <DialogButton type="submit" primary>Save</DialogButton>
      </form>
      {pending?.action === 'overwrite' && (
        <div className="mt-2 flex items-center gap-2 text-sm text-gray-700">
          <span className="min-w-0 flex-1 break-words">Replace the saved &ldquo;{pending.name}&rdquo;?</span>
          <DialogButton onClick={() => setPending(null)}>Cancel</DialogButton>
          <DialogButton primary onClick={save}>Replace</DialogButton>
        </div>
      )}

      {savedPlans.length > 0 && (
        <ul className="mt-4 max-h-64 divide-y divide-gray-100 overflow-y-auto border-y border-gray-100">
          {savedPlans.map((saved) => {
            const action = pending?.name === saved.name ? pending.action : null;
            if (action === 'rename') {
              return (
                <li key={saved.name} className="py-2">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change(() => renameSavedPlan(saved.name, newName.trim()), `Renamed to "${newName.trim()}".`);
                    }}
                  >
                    <input
                      aria-label={`New name for ${saved.name}`}
                      autoFocus
                      required
                      pattern=".*\S.*"
                      maxLength={60}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className={INPUT_CLASS}
                    />
                    <DialogButton onClick={() => setPending(null)}>Cancel</DialogButton>
                    <DialogButton type="submit" primary>Rename</DialogButton>
                  </form>
                </li>
              );
            }
            if (action === 'delete') {
              return (
                <li key={saved.name} className="flex items-center gap-2 py-2 text-sm text-gray-700">
                  <span className="min-w-0 flex-1 break-words">Delete &ldquo;{saved.name}&rdquo;?</span>
                  <DialogButton onClick={() => setPending(null)}>Cancel</DialogButton>
                  <DialogButton
                    primary
                    onClick={() => change(() => deleteSavedPlan(saved.name), `Deleted "${saved.name}".`)}
                  >
                    Delete
                  </DialogButton>
                </li>
              );
            }
            return (
              <li key={saved.name} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words text-gray-900">{saved.name}</span>
                <button
                  type="button"
                  aria-label={`Open ${saved.name}`}
                  onClick={() => switchTo(saved.plan, `Opened "${saved.name}".`)}
                  className="font-medium text-blue-600 hover:underline"
                >
                  Open
                </button>
                <button
                  type="button"
                  aria-label={`Rename ${saved.name}`}
                  onClick={() => {
                    setNewName(saved.name);
                    setPending({ action: 'rename', name: saved.name });
                  }}
                  className="text-gray-600 hover:underline"
                >
                  Rename
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${saved.name}`}
                  onClick={() => setPending({ action: 'delete', name: saved.name })}
                  className="text-gray-600 hover:underline"
                >
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <DialogButton onClick={() => void copyLink()} disabled={!shareLink}>Copy share link</DialogButton>
        <DialogButton onClick={exportFile}>Export file</DialogButton>
        <DialogButton onClick={() => fileInput.current!.click()}>Import file</DialogButton>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Plan file to import"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // so that the same file can be chosen again
            if (file) void importFile(file);
          }}
        />
        {previousPlan && (
          <DialogButton onClick={() => switchTo(previousPlan, 'Previous plan restored.')}>
            Restore previous plan
          </DialogButton>
        )}
        <DialogButton
          onClick={() => {
            resetPlan();
            onNotice({ kind: 'info', text: 'Plan reset to the default values.', canUndo: true });
            onClose();
          }}
        >
          Reset plan
        </DialogButton>
      </div>

      {status && (
        <p
          role={status.kind === 'error' ? 'alert' : 'status'}
          className={`mt-3 text-sm ${status.kind === 'error' ? 'text-red-600' : 'text-emerald-700'}`}
        >
          {status.text}
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <DialogButton onClick={onClose}>Close</DialogButton>
      </div>
    </Dialog>
  );
}
