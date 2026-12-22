// ============================================================================
// Survival Table and Planning Life Expectancy
// Source: CDC/NCHS United States Life Tables, 2023 (Tables 2 and 3), survivors
// out of 100,000 births. They match SSA's 2023 period table to within 0.1%.
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

interface SurvivorsEntry {
  age: number;
  male: number;
  female: number;
}

const SURVIVORS: SurvivorsEntry[] = [
  { age: 25, male: 98024, female: 98851 },
  { age: 30, male: 97145, female: 98505 },
  { age: 35, male: 96020, female: 97999 },
  { age: 40, male: 94685, female: 97333 },
  { age: 45, male: 93061, female: 96427 },
  { age: 50, male: 91067, female: 95245 },
  { age: 55, male: 88365, female: 93545 },
  { age: 60, male: 84464, female: 91038 },
  { age: 65, male: 79011, female: 87354 },
  { age: 70, male: 71877, female: 82295 },
  { age: 75, male: 62860, female: 75228 },
  { age: 80, male: 51062, female: 64735 },
  { age: 85, male: 35847, female: 49655 },
  { age: 90, male: 19252, female: 30673 },
  { age: 95, male: 6432, female: 12715 },
  { age: 100, male: 1069, female: 2826 },
];

const LAST_AGE = 100;

/** Survivors to an age, interpolated; about 30% die each year past 100. */
function getSurvivors(age: number, sex: 'male' | 'female'): number {
  const upperIndex = SURVIVORS.findIndex((entry) => entry.age >= age);
  if (upperIndex === -1) {
    return SURVIVORS[SURVIVORS.length - 1][sex] * Math.pow(0.7, age - LAST_AGE);
  }
  const upper = SURVIVORS[upperIndex];
  const lower = SURVIVORS[Math.max(upperIndex - 1, 0)];
  if (upper === lower) return upper[sex];
  const progress = (age - lower.age) / (upper.age - lower.age);
  return lower[sex] + (upper[sex] - lower[sex]) * progress;
}

/** Chance (average of men and women) that someone alive at `age` reaches `targetAge`. */
export function getSurvivalProbability(age: number, targetAge: number): number {
  return (
    (getSurvivors(targetAge, 'male') / getSurvivors(age, 'male') +
      getSurvivors(targetAge, 'female') / getSurvivors(age, 'female')) /
    2
  );
}

/**
 * Default end age for a plan: the oldest age this person has at least a 10%
 * chance of reaching. Planning to average life expectancy instead would leave
 * about half of people short. Never below 95, because the table holds today's
 * death rates fixed and so understates how long younger people will live.
 */
export function lookupPlanningLifeExpectancy(age: number): number {
  let planningAge = 95;
  while (getSurvivalProbability(age, planningAge + 1) >= 0.1) planningAge++;
  return planningAge;
}
