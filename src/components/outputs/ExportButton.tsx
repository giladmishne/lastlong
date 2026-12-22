'use client';

import { useState, useCallback, useEffect } from 'react';
import {
  Download,
  FileSpreadsheet,
  Copy,
  Link2,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import { createShareLink } from '../../store/share-link';
import { useViewStore } from '../../store/view-store';
import { buildProjectionCsv } from './csv';
import { buildSummaryText } from './summary-text';

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for older browsers
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}

// ---------------------------------------------------------------------------
// Button sub-component
// ---------------------------------------------------------------------------

function ActionButton({
  icon,
  label,
  onClick,
  loading,
  done,
  disabled,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  loading?: boolean;
  done?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin text-gray-400" />
      ) : done ? (
        <Check aria-hidden className="h-4 w-4 text-emerald-500" />
      ) : (
        icon
      )}
      <span aria-live="polite">{done ? 'Done!' : label}</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ExportButton() {
  const result = usePlanStore((s) => s.result);
  const plan = usePlanStore((s) => s.plan);
  const basis = useViewStore((s) => s.basis);

  const [csvDone, setCsvDone] = useState(false);
  const [copyDone, setCopyDone] = useState(false);
  const [shareDone, setShareDone] = useState(false);

  // ── Export PDF ──────────────────────────────────────────────────────
  const handleExportPDF = useCallback(() => {
    window.print();
  }, []);

  // ── Export CSV ──────────────────────────────────────────────────────
  const handleExportCSV = useCallback(() => {
    if (!result) return;

    // The byte-order mark makes Excel read accented names correctly
    const csv = '\uFEFF' + buildProjectionCsv(result.projections, basis);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fire-projections-${basis}-dollars.csv`;
    link.click();
    URL.revokeObjectURL(url);

    setCsvDone(true);
    setTimeout(() => setCsvDone(false), 2000);
  }, [result, basis]);

  // ── Copy Summary ───────────────────────────────────────────────────
  const handleCopySummary = useCallback(async () => {
    if (!result) return;

    const summary = buildSummaryText(result, plan, basis);
    await copyText(summary);
    setCopyDone(true);
    setTimeout(() => setCopyDone(false), 2000);
  }, [result, plan, basis]);

  // ── Share Link ─────────────────────────────────────────────────────
  // Built ahead of the click: some browsers only allow copying directly in the handler
  const [shareLink, setShareLink] = useState<string | null>(null);
  useEffect(() => {
    const { origin, pathname } = window.location;
    createShareLink(plan, origin + pathname).then(setShareLink, console.error);
  }, [plan]);

  const handleShareLink = useCallback(async () => {
    if (!shareLink) return;
    await copyText(shareLink);
    setShareDone(true);
    setTimeout(() => setShareDone(false), 2000);
  }, [shareLink]);

  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
      <ActionButton
        icon={<Download aria-hidden className="h-4 w-4" />}
        label="Export PDF"
        onClick={handleExportPDF}
      />
      <ActionButton
        icon={<FileSpreadsheet aria-hidden className="h-4 w-4" />}
        label="Export CSV"
        onClick={handleExportCSV}
        done={csvDone}
      />
      <ActionButton
        icon={<Copy aria-hidden className="h-4 w-4" />}
        label="Copy Summary"
        onClick={handleCopySummary}
        done={copyDone}
      />
      <ActionButton
        icon={<Link2 aria-hidden className="h-4 w-4" />}
        label="Copy Link"
        onClick={handleShareLink}
        done={shareDone}
        title="Copies a URL that encodes all your current inputs"
      />
      {/* Keep each section heading on the same page as its content */}
      <style>{'@media print { #fire-results h3 { break-after: avoid; } }'}</style>
    </div>
  );
}
