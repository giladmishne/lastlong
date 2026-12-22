import type { FirePlan } from '../../engine/types';

/** A plan that sets every field, optional ones included, and has an entry in every list. */
export const FULL_PLAN: FirePlan = {
  personal: {
    age: 52, spouseAge: 49, filingStatus: 'married', stateOfResidence: 'Oregon',
    stateEffectiveTaxRate: 0.08, stateRetirementTaxRate: 0.07, lifeExpectancy: 93,
    spouseLifeExpectancy: 96,
  },
  children: [
    {
      id: 'child-1', name: 'Kid', age: 12, collegeType: 'private', balance529: 40_000,
      annual529Contribution: 3_000, gradSchoolHelp: 10_000, rentSubsidy: 12_000,
      carHelp: 8_000, weddingHelp: 15_000, downPaymentHelp: 50_000,
      supportStartAge: 23, supportEndAge: 31,
    },
  ],
  income: {
    earnedIncome: 180_000, spouseEarnedIncome: 90_000, earnedIncomeIsSelfEmployment: true,
    spouseEarnedIncomeIsSelfEmployment: true, annualRaisePercent: 0.02,
    spouseAnnualRaisePercent: 0.01, spouseRetirementAge: 61,
    incomeChanges: [{ age: 55, newIncome: 100_000, description: 'Part time' }],
    socialSecurityAge: 68, spouseSocialSecurityAge: 66, estimatedSSBenefit: 3_100,
    spouseSSBenefit: 2_200, yearsWorked: 28, averagePastEarnings: 110_000,
    spouseYearsWorked: 20, spouseAveragePastEarnings: 70_000, pension: 9_000,
    pensionStartAge: 66,
  },
  assets: {
    taxableBrokerage: 1, taxableCostBasisPercent: 0.5, traditional401k: 2, traditionalIRA: 3,
    rothIRA: 4, rothContributions: 3, hsa: 5, cashSavings: 6, otherAssets: 7,
    otherAssetsDescription: 'Boat', annual401kContribution: 8, annualRothContribution: 9,
    annualTaxableContribution: 10, annualHSAContribution: 11,
  },
  expenses: {
    categories: [
      { name: 'Food', annual: 20_000 },
      { name: 'Healthcare', annual: 5_000, inflationRate: 0.06 },
    ],
    totalAnnual: 25_000, retirementSpendingPercent: 90, retirementSpendingOverride: 70_000,
    retirementHealthcareOverride: 14_000,
  },
  housing: {
    ownsHome: true, annualRent: 24_000, homeValue: 700_000, mortgageBalance: 120_000,
    mortgageRate: 0, mortgageYearsLeft: 10, monthlyMortgagePayment: 1_000,
    propertyTaxRate: 0.011, homeInsurance: 1_800, maintenanceAnnual: 7_000,
    planToDownsize: true, downsizeAge: 72, downsizeHomeValue: 400_000,
    downsizeProceedsNet: 250_000,
  },
  oneOffExpenses: [
    {
      id: 'expense-1', name: 'Parent care', category: 'parentCare', amount: 40_000, age: 58,
      recurring: true, recurringEndAge: 63, inflationAdjusted: false,
    },
  ],
  inheritances: [
    {
      id: 'inheritance-1', description: 'Aunt', amount: 80_000, expectedAge: 64,
      probability: 0.7, taxable: true, isRetirementAccount: false,
    },
  ],
  stressEvents: [
    {
      id: 'stress-1', presetKey: 'recession2008', type: 'recession', name: 'Recession',
      description: 'Crash', marketDropPercent: -40, incomeLossPercent: -20,
      incomeLossDurationYears: 1, extraExpenseAnnual: 500, extraExpenseDurationYears: 2,
      inflationSpike: 0.02, recoveryYears: 5, startAge: 60, enabled: false,
    },
  ],
  assumptions: {
    nominalReturnRate: 0.065, conservativeReturnRate: 0.045, inflationRate: 0.025,
    healthcareInflationRate: 0.05, stockAllocation: 0.6, withdrawalStrategy: 'vpw',
    withdrawalRate: 0.035, simulationMethod: 'fixed', monteCarloTrials: 5_000,
    targetRetirementAge: 58, useConservativeReturns: true, useGlidePath: true,
    glidPathStartStocks: 0.8, glidePathEndStocks: 0.4, glidePathYears: 15,
    socialSecurityReduction: 0.2, assumeMedicaid: true,
  },
};
