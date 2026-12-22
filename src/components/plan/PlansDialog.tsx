import { useEffect, useRef, useState } from 'react';
import type { FirePlan } from '../../engine/types';
import {
  MAX_PLAN_BYTES,
  parsePlan,
  samePlan,
  usePlanStore,
  useStorageStatus,
  type Notice,
} from '../../store/plan-store';
import {
  deleteSavedPlan,
  readSavedPlans,
  renameSavedPlan,
  savePlanAs,
  type SavedPlan,
} from '../../store/saved-plans';
import { createShareLink } from '../../store/share-link';
import Dialog, { DialogButton } from './Dialog';

/** Question shown under a saved plan's row or the save form. */
type Pending = { action: 'rename' | 'delete' | 'overwrite'; name: string };

const INPUT_CLASS =
  'min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function PlansDialog({ onClose }: { onClose: () => void }) {
  const plan = usePlanStore((s) => s.plan);
  const previousPlan = usePlanStore((s) => s.previousPlan);
  const replacePlan = usePlanStore((s) => s.replacePlan);
  const resetPlan = usePlanStore((s) => s.resetPlan);
  const storageFailed = useStorageStatus((s) => s.failed);

  const [savedPlans, setSavedPlans] = useState<SavedPlan[]>(readSavedPlans);
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState<{ kind: Notice['kind']; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  /** Where focus returns after a question; the name input if it is gone by then. */
  const returnFocus = useRef<HTMLElement | null>(null);

  const ask = (question: Pending, trigger: HTMLElement | null) => {
    returnFocus.current = trigger;
    setStatus(null);
    setPending(question);
  };

  useEffect(() => {
    if (pending || !returnFocus.current) return;
    const target = returnFocus.current.isConnected ? returnFocus.current : nameInput.current;
    returnFocus.current = null;
    target?.focus();
  }, [pending]);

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
    replacePlan(next, text);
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
      if (file.size > MAX_PLAN_BYTES) throw new Error('Plan is too large');
      switchTo(parsePlan(await file.text()), `Opened "${file.name}".`);
    } catch (error) {
      console.error('Failed to import a plan file:', error);
      setStatus({ kind: 'error', text: `"${file.name}" is not a Last Long plan file.` });
    }
  };

  return (
    <Dialog title="Plans" onClose={onClose}>
      <p className="mb-3 text-sm text-gray-600">
        {storageFailed
          ? 'This browser is not saving your plan. Export it as a file to keep it.'
          : 'The plan you are editing is kept automatically. Save it under a name to keep several. Plans stay in this browser.'}
      </p>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (savedPlans.some((saved) => saved.name === name.trim())) {
            ask({ action: 'overwrite', name: name.trim() }, nameInput.current);
          } else {
            save();
          }
        }}
      >
        <input
          ref={nameInput}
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
          <DialogButton autoFocus onClick={() => setPending(null)}>Cancel</DialogButton>
          <DialogButton primary onClick={save}>Replace</DialogButton>
        </div>
      )}

      {savedPlans.length > 0 && (
        <ul className="mt-4 max-h-64 divide-y divide-gray-100 overflow-y-auto border-y border-gray-100">
          {savedPlans.map((saved) => {
            const question = pending?.name === saved.name ? pending.action : null;
            return (
              <li key={saved.name} className="space-y-2 py-2 text-sm">
                <div className="flex items-center gap-3">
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
                    onClick={(e) => {
                      setNewName(saved.name);
                      ask({ action: 'rename', name: saved.name }, e.currentTarget);
                    }}
                    className="text-gray-600 hover:underline"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${saved.name}`}
                    onClick={(e) => ask({ action: 'delete', name: saved.name }, e.currentTarget)}
                    className="text-gray-600 hover:underline"
                  >
                    Delete
                  </button>
                </div>
                {question === 'rename' && (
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
                )}
                {question === 'delete' && (
                  <div className="flex items-center gap-2 text-gray-700">
                    <span className="min-w-0 flex-1 break-words">Delete &ldquo;{saved.name}&rdquo;?</span>
                    <DialogButton autoFocus onClick={() => setPending(null)}>Cancel</DialogButton>
                    <DialogButton
                      primary
                      onClick={() => change(() => deleteSavedPlan(saved.name), `Deleted "${saved.name}".`)}
                    >
                      Delete
                    </DialogButton>
                  </div>
                )}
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
        {previousPlan && !samePlan(previousPlan, plan) && (
          <DialogButton onClick={() => switchTo(previousPlan, 'Previous plan restored.')}>
            Restore previous plan
          </DialogButton>
        )}
        <DialogButton
          onClick={() => {
            resetPlan();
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
