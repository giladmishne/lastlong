import {
  FirePlan,
  DEFAULT_EXPENSE_CATEGORIES,
} from '../engine/types';
import { getStateTaxRate } from '../data/state-taxes';

/** Whether the user has not changed anything yet. */
export function isDefaultPlan(plan: FirePlan): boolean {
  return JSON.stringify(plan) === JSON.stringify(createDefaultPlan());
}

/**
 * Returns a sensible default FirePlan for a 40-year-old single filer
 * in California. All monetary values are in today's dollars.
 */
export function createDefaultPlan(): FirePlan {
  return {
    personal: {
      age: 40,
      spouseAge: null,
      filingStatus: 'single',
      stateOfResidence: 'California',
      stateEffectiveTaxRate: getStateTaxRate('California'),
      stateRetirementTaxRate: null,
      lifeExpectancy: 95,
      spouseLifeExpectancy: null,
    },

    children: [],

    income: {
      earnedIncome: 150_000,
      spouseEarnedIncome: 0,
      earnedIncomeIsSelfEmployment: false,
      spouseEarnedIncomeIsSelfEmployment: false,
      annualRaisePercent: 0.03,
      spouseAnnualRaisePercent: 0,
      spouseRetirementAge: null,
      incomeChanges: [],
      socialSecurityAge: 67,
      spouseSocialSecurityAge: null,
      estimatedSSBenefit: null,
      spouseSSBenefit: null,
      yearsWorked: null,
      averagePastEarnings: null,
      spouseYearsWorked: null,
      spouseAveragePastEarnings: null,
      pension: 0,
      pensionStartAge: 65,
    },

    assets: {
      taxableBrokerage: 500_000,
      taxableCostBasisPercent: 0.6,
      traditional401k: 300_000,
      traditionalIRA: 0,
      rothIRA: 100_000,
      rothContributions: 80_000,
      hsa: 20_000,
      cashSavings: 50_000,
      otherAssets: 0,
      otherAssetsDescription: '',
      annual401kContribution: 24_500,
      annualRothContribution: 7_500,
      annualTaxableContribution: 10_000,
      annualHSAContribution: 4_400,
    },

    expenses: {
      categories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c })),
      totalAnnual: DEFAULT_EXPENSE_CATEGORIES.reduce(
        (sum, c) => sum + c.annual,
        0,
      ),
      retirementSpendingPercent: 85,
      retirementSpendingOverride: null,
      retirementHealthcareOverride: null,
    },

    housing: {
      ownsHome: true,
      annualRent: 0,
      homeValue: 500_000,
      mortgageBalance: 0,
      mortgageRate: 0,
      mortgageYearsLeft: 0,
      monthlyMortgagePayment: 0,
      propertyTaxRate: 0.012,
      homeInsurance: 2_000,
      maintenanceAnnual: 8_000,
      planToDownsize: false,
      downsizeAge: 70,
      downsizeHomeValue: 300_000,
      downsizeProceedsNet: 0,
    },

    oneOffExpenses: [],

    inheritances: [],

    stressEvents: [],

    assumptions: {
      nominalReturnRate: 0.07,
      conservativeReturnRate: 0.05,
      inflationRate: 0.03,
      healthcareInflationRate: 0.055,
      stockAllocation: 0.75,
      withdrawalStrategy: 'constant',
      withdrawalRate: 0.04,
      simulationMethod: 'monteCarlo',
      monteCarloTrials: 10_000,
      targetRetirementAge: 60,
      useConservativeReturns: false,
      useGlidePath: false,
      glidPathStartStocks: 0.9,
      glidePathEndStocks: 0.5,
      glidePathYears: 20,
      socialSecurityReduction: 0,
      assumeMedicaid: false,
    },
  };
}
