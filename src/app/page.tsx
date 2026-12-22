'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { FirePlan } from '../engine/types';
import { isDefaultPlan, samePlan, usePlanStore, useStorageStatus } from '../store/plan-store';
import { hasSharedPlan, readSharedPlan } from '../store/share-link';
import Dialog, { DialogButton } from '../components/plan/Dialog';
import PlansDialog from '../components/plan/PlansDialog';
import PersonalTab from '../components/inputs/PersonalTab';
import IncomeTab from '../components/inputs/IncomeTab';
import AssetsTab from '../components/inputs/AssetsTab';
import ExpensesTab from '../components/inputs/ExpensesTab';
import HousingTab from '../components/inputs/HousingTab';
import ChildrenTab from '../components/inputs/ChildrenTab';
import EventsTab from '../components/inputs/EventsTab';
import AssumptionsTab from '../components/inputs/AssumptionsTab';
import SummaryDashboard from '../components/outputs/SummaryDashboard';
import ProjectionTable from '../components/outputs/ProjectionTable';
import ScenarioComparison from '../components/outputs/ScenarioComparison';
import ExportButton from '../components/outputs/ExportButton';
import InputsSummary from '../components/outputs/InputsSummary';
import DollarsToggle from '../components/outputs/DollarsToggle';

// The chart components pull in recharts; load them lazily so the library
// stays out of the initial bundle (they only render after Calculate).
const ChartSkeleton = () => (
  <div className="h-[420px] animate-pulse rounded-xl bg-gray-100" />
);
const PortfolioChart = dynamic(() => import('../components/outputs/PortfolioChart'), {
  loading: ChartSkeleton,
});
const IncomeExpenseChart = dynamic(() => import('../components/outputs/IncomeExpenseChart'), {
  loading: ChartSkeleton,
});
const TaxAnalysis = dynamic(() => import('../components/outputs/TaxAnalysis'), {
  loading: ChartSkeleton,
});

const INPUT_TABS = [
  { id: 'personal', label: 'Personal', icon: '👤' },
  { id: 'income', label: 'Income', icon: '💼' },
  { id: 'assets', label: 'Assets', icon: '🏦' },
  { id: 'expenses', label: 'Expenses', icon: '🧾' },
  { id: 'housing', label: 'Housing', icon: '🏠' },
  { id: 'children', label: 'Children', icon: '👨‍👩‍👧‍👦' },
  { id: 'events', label: 'Life Events', icon: '⚡' },
  { id: 'assumptions', label: 'Assumptions', icon: '⚙️' },
] as const;

function TabContent({ tabId }: { tabId: string }) {
  switch (tabId) {
    case 'personal': return <PersonalTab />;
    case 'income': return <IncomeTab />;
    case 'assets': return <AssetsTab />;
    case 'expenses': return <ExpensesTab />;
    case 'housing': return <HousingTab />;
    case 'children': return <ChildrenTab />;
    case 'events': return <EventsTab />;
    case 'assumptions': return <AssumptionsTab />;
    default: return null;
  }
}

export default function Home() {
  const activeTab = usePlanStore((s) => s.activeTab);
  const setActiveTab = usePlanStore((s) => s.setActiveTab);
  const isCalculating = usePlanStore((s) => s.isCalculating);
  const showResults = usePlanStore((s) => s.showResults);
  const result = usePlanStore((s) => s.result);
  const calcError = usePlanStore((s) => s.calcError);
  const calculate = usePlanStore((s) => s.calculate);
  const setShowResults = usePlanStore((s) => s.setShowResults);
  const notice = usePlanStore((s) => s.notice);
  const setNotice = usePlanStore((s) => s.setNotice);
  const replacePlan = usePlanStore((s) => s.replacePlan);

  const storageFailed = useStorageStatus((s) => s.failed);

  const [plansOpen, setPlansOpen] = useState(false);
  /** Plan from an opened share link, waiting for the user to accept it. */
  const [sharedPlan, setSharedPlan] = useState<FirePlan | null>(null);

  // Restore the auto-saved plan, then open a share link if there is one, now
  // or when one is pasted into this tab later.
  useEffect(() => {
    const openSharedPlan = async () => {
      const { hash, pathname } = window.location;
      if (!hasSharedPlan(hash)) return;
      // Clear the link first, so the plan is not left in the address bar
      window.history.replaceState(null, '', pathname);

      let shared: FirePlan;
      try {
        shared = await readSharedPlan(hash);
      } catch (error) {
        console.error('Failed to read the shared plan:', error);
        setNotice({
          kind: 'error',
          text: 'This share link is damaged or incomplete, so the shared plan could not be opened. Your own plan has not changed.',
        });
        return;
      }

      const { plan } = usePlanStore.getState();
      if (isDefaultPlan(plan) || samePlan(plan, shared)) {
        // The user has no plan of their own to lose
        replacePlan(shared, 'Shared plan opened.');
      } else {
        setSharedPlan(shared);
      }
    };

    // Rehydration is skipped at store creation (skipHydration) to avoid a
    // hydration mismatch with the prerendered default-state HTML.
    void Promise.resolve(usePlanStore.persist.rehydrate()).then(openSharedPlan);

    window.addEventListener('hashchange', openSharedPlan);
    return () => window.removeEventListener('hashchange', openSharedPlan);
  }, [replacePlan, setNotice]);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3 whitespace-nowrap">
              <h1 className="text-lg sm:text-xl font-bold text-gray-900">
                Last Long
              </h1>
              <span className="hidden sm:inline text-sm text-gray-500">
                Will the money last?
              </span>
            </div>
            <div className="flex items-center gap-1 sm:gap-3 whitespace-nowrap">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setPlansOpen(true)}
                className="px-2 sm:px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
              >
                Plans
              </button>
              {showResults && result && (
                <button
                  onClick={() => setShowResults(false)}
                  className="px-2 sm:px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md transition-colors"
                >
                  Edit<span className="sr-only sm:not-sr-only"> Inputs</span>
                </button>
              )}
              <button
                onClick={() => void calculate()}
                disabled={isCalculating}
                className="px-4 sm:px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isCalculating ? (
                  <span className="flex items-center gap-2">
                    <svg aria-hidden="true" className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Calculating...
                  </span>
                ) : (
                  'Calculate'
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {storageFailed && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
            Your plan is not being saved in this browser, because its storage is blocked or full.
            To keep the plan, export it as a file under Plans.
          </div>
        </div>
      )}

      {notice && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-4 rounded-lg border px-4 py-2 text-sm ${
              notice.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span className="flex-1">{notice.text}</span>
            {notice.undoTo && (
              <button
                type="button"
                onClick={() => replacePlan(notice.undoTo!, 'Previous plan restored.')}
                className="font-medium underline"
              >
                Undo
              </button>
            )}
            <button type="button" onClick={() => setNotice(null)} className="font-medium underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {plansOpen && <PlansDialog onClose={() => setPlansOpen(false)} />}

      {sharedPlan && (
        <Dialog title="Open the shared plan?" onClose={() => setSharedPlan(null)}>
          <p className="text-sm text-gray-600">
            It will replace the plan you have now. Your plan is kept, and you can bring it back
            with Undo or under Plans.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <DialogButton onClick={() => setSharedPlan(null)}>Keep my plan</DialogButton>
            <DialogButton
              primary
              onClick={() => {
                replacePlan(sharedPlan, 'Shared plan opened.');
                setSharedPlan(null);
              }}
            >
              Open shared plan
            </DialogButton>
          </div>
        </Dialog>
      )}

      {/* Calculation error (from either Calculate button) */}
      {calcError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
            Calculation failed: {calcError}
          </div>
        </div>
      )}

      {/* Main Content */}
      {showResults && result ? (
        <ResultsView />
      ) : (
        <InputView
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />
      )}

      {/* Footer */}
      <footer className="mt-auto border-t border-gray-200 bg-white py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-xs text-gray-400">
          Open source at{' '}
          <a
            href="https://github.com/giladmishne/lastlong"
            target="_blank"
            rel="noopener noreferrer"
            className="text-gray-500 hover:text-gray-700 underline"
          >
            github.com/giladmishne/lastlong
          </a>
          {' '}&middot; Not financial advice
        </div>
      </footer>
    </div>
  );
}

function InputView({
  activeTab,
  setActiveTab,
}: {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}) {
  const planVersion = usePlanStore((s) => s.planVersion);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Tab Navigation */}
      <nav aria-label="Plan sections" className="grid grid-cols-4 sm:flex gap-1 sm:overflow-x-auto pb-2 mb-6 border-b border-gray-200">
        {INPUT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={activeTab === tab.id ? 'true' : undefined}
            onClick={() => setActiveTab(tab.id)}
            className={`
              flex flex-col sm:flex-row items-center gap-1 sm:gap-2 px-1 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium rounded-t-lg whitespace-nowrap transition-colors
              ${activeTab === tab.id
                ? 'bg-white text-blue-600 border border-gray-200 border-b-white -mb-px'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }
            `}
          >
            <span aria-hidden="true" className="text-base">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6">
        {/* The key discards half-finished edits when the plan is switched */}
        <TabContent key={planVersion} tabId={activeTab} />
      </div>

      {/* Navigation Buttons */}
      <div className="flex justify-between mt-6">
        <button
          onClick={() => {
            const idx = INPUT_TABS.findIndex((t) => t.id === activeTab);
            if (idx > 0) setActiveTab(INPUT_TABS[idx - 1].id);
          }}
          disabled={activeTab === INPUT_TABS[0].id}
          className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        {activeTab === INPUT_TABS[INPUT_TABS.length - 1].id ? (
          <CalculateButton />
        ) : (
          <button
            onClick={() => {
              const idx = INPUT_TABS.findIndex((t) => t.id === activeTab);
              if (idx < INPUT_TABS.length - 1) setActiveTab(INPUT_TABS[idx + 1].id);
            }}
            className="px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            Next
          </button>
        )}
      </div>
    </div>
  );
}

function CalculateButton() {
  const calculate = usePlanStore((s) => s.calculate);
  const isCalculating = usePlanStore((s) => s.isCalculating);
  const calcError = usePlanStore((s) => s.calcError);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={() => void calculate()}
        disabled={isCalculating}
        className="px-6 py-2.5 bg-green-600 text-white text-sm font-semibold rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
      >
        {isCalculating ? 'Running Simulation...' : 'Run Simulation'}
      </button>
      {calcError && (
        <p className="text-xs text-red-600">Calculation failed: {calcError}</p>
      )}
    </div>
  );
}

function ResultsView() {
  return (
    <div id="fire-results" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-gray-900">Your Analysis</h2>
        <ExportButton />
      </div>

      <DollarsToggle />
      <SummaryDashboard />

      <section>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Income vs. Expenses</h3>
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <IncomeExpenseChart />
        </div>
      </section>

      <section>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Portfolio Projection</h3>
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <PortfolioChart />
        </div>
      </section>

      <section>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Tax Analysis</h3>
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <TaxAnalysis />
        </div>
      </section>

      <section>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Scenario Comparison</h3>
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <ScenarioComparison />
        </div>
      </section>

      <section>
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Year-by-Year Projections</h3>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <ProjectionTable />
        </div>
      </section>

      <section>
        <InputsSummary />
      </section>
    </div>
  );
}
