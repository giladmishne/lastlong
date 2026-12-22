'use client';

import { useState, useCallback } from 'react';
import {
  Download,
  FileSpreadsheet,
  Copy,
  Link2,
  Check,
  Loader2,
} from 'lucide-react';
import { usePlanStore } from '../../store/plan-store';
import { useViewStore } from '../../store/view-store';
import { buildProjectionCsv } from './csv';
import { buildSummaryText } from './summary-text';

// ---------------------------------------------------------------------------
// Share link generation (base64-encoded plan in URL hash)
// ---------------------------------------------------------------------------

function generateShareLink(plan: ReturnType<typeof usePlanStore.getState>['plan']): string {
  try {
    const json = JSON.stringify(plan);
    const encoded = btoa(encodeURIComponent(json));
    const baseUrl = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';
    return `${baseUrl}#plan=${encoded}`;
  } catch {
    return '';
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
    try {
      await navigator.clipboard.writeText(summary);
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = summary;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    }
  }, [result, plan, basis]);

  // ── Share Link ─────────────────────────────────────────────────────
  const handleShareLink = useCallback(async () => {
    const link = generateShareLink(plan);
    if (!link) return;

    try {
      await navigator.clipboard.writeText(link);
      setShareDone(true);
      setTimeout(() => setShareDone(false), 2000);
    } catch {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = link;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setShareDone(true);
      setTimeout(() => setShareDone(false), 2000);
    }
  }, [plan]);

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
