// ============================================================================
// SSA 2021 Period Life Table Data
// Source: Social Security Administration Actuarial Life Table
// https://www.ssa.gov/oact/STATS/table4c6.html
//
// maleSurvival / femaleSurvival = probability of surviving from birth to age
// maleLifeExpectancy / femaleLifeExpectancy = additional years expected at age
//
// src/data/ is the single source of truth for these tables. They are consumed
// by src/engine and src/components — do not redefine these values elsewhere.
// ============================================================================

export interface MortalityEntry {
  age: number;
  maleSurvival: number;
  femaleSurvival: number;
  maleLifeExpectancy: number;
  femaleLifeExpectancy: number;
}

export const MORTALITY_TABLE: MortalityEntry[] = [
  { age: 0,  maleSurvival: 1.00000, femaleSurvival: 1.00000, maleLifeExpectancy: 74.2, femaleLifeExpectancy: 79.9 },
  { age: 1,  maleSurvival: 0.99381, femaleSurvival: 0.99520, maleLifeExpectancy: 73.7, femaleLifeExpectancy: 79.3 },
  { age: 5,  maleSurvival: 0.99310, femaleSurvival: 0.99470, maleLifeExpectancy: 69.8, femaleLifeExpectancy: 75.4 },
  { age: 10, maleSurvival: 0.99260, femaleSurvival: 0.99440, maleLifeExpectancy: 64.9, femaleLifeExpectancy: 70.4 },
  { age: 15, maleSurvival: 0.99190, femaleSurvival: 0.99400, maleLifeExpectancy: 59.9, femaleLifeExpectancy: 65.5 },
  { age: 20, maleSurvival: 0.98880, femaleSurvival: 0.99310, maleLifeExpectancy: 55.2, femaleLifeExpectancy: 60.6 },
  { age: 25, maleSurvival: 0.98370, femaleSurvival: 0.99150, maleLifeExpectancy: 50.5, femaleLifeExpectancy: 55.7 },
  { age: 30, maleSurvival: 0.97780, femaleSurvival: 0.98920, maleLifeExpectancy: 45.8, femaleLifeExpectancy: 50.9 },
  { age: 35, maleSurvival: 0.97080, femaleSurvival: 0.98600, maleLifeExpectancy: 41.2, femaleLifeExpectancy: 46.1 },
  { age: 40, maleSurvival: 0.96180, femaleSurvival: 0.98140, maleLifeExpectancy: 36.6, femaleLifeExpectancy: 41.3 },
  { age: 45, maleSurvival: 0.95000, femaleSurvival: 0.97470, maleLifeExpectancy: 32.1, femaleLifeExpectancy: 36.6 },
  { age: 50, maleSurvival: 0.93340, femaleSurvival: 0.96490, maleLifeExpectancy: 27.8, femaleLifeExpectancy: 32.0 },
  { age: 55, maleSurvival: 0.90920, femaleSurvival: 0.95060, maleLifeExpectancy: 23.6, femaleLifeExpectancy: 27.5 },
  { age: 60, maleSurvival: 0.87390, femaleSurvival: 0.92940, maleLifeExpectancy: 19.7, femaleLifeExpectancy: 23.2 },
  { age: 62, maleSurvival: 0.85640, femaleSurvival: 0.91940, maleLifeExpectancy: 18.2, femaleLifeExpectancy: 21.7 },
  { age: 65, maleSurvival: 0.82450, femaleSurvival: 0.89870, maleLifeExpectancy: 16.0, femaleLifeExpectancy: 19.3 },
  { age: 67, maleSurvival: 0.80160, femaleSurvival: 0.88400, maleLifeExpectancy: 14.6, femaleLifeExpectancy: 17.9 },
  { age: 70, maleSurvival: 0.75950, femaleSurvival: 0.85520, maleLifeExpectancy: 12.5, femaleLifeExpectancy: 15.7 },
  { age: 75, maleSurvival: 0.66750, femaleSurvival: 0.79310, maleLifeExpectancy: 9.8,  femaleLifeExpectancy: 12.4 },
  { age: 80, maleSurvival: 0.54510, femaleSurvival: 0.69780, maleLifeExpectancy: 7.5,  femaleLifeExpectancy: 9.4  },
  { age: 85, maleSurvival: 0.39360, femaleSurvival: 0.56280, maleLifeExpectancy: 5.6,  femaleLifeExpectancy: 6.9  },
  { age: 90, maleSurvival: 0.23110, femaleSurvival: 0.38470, maleLifeExpectancy: 4.1,  femaleLifeExpectancy: 4.9  },
  { age: 95, maleSurvival: 0.09980, femaleSurvival: 0.19990, maleLifeExpectancy: 3.0,  femaleLifeExpectancy: 3.4  },
  { age: 100, maleSurvival: 0.02750, femaleSurvival: 0.07030, maleLifeExpectancy: 2.2, femaleLifeExpectancy: 2.5  },
];

/**
 * Linearly interpolate between two known data points.
 */
function lerp(x: number, x0: number, x1: number, y0: number, y1: number): number {
  if (x1 === x0) return y0;
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

/**
 * Find the two bracketing entries in the table for a given age.
 * Returns [lowerEntry, upperEntry]. If the age is exact, both will be the same entry.
 */
function findBracketingEntries(age: number): [MortalityEntry, MortalityEntry] {
  const clamped = Math.max(0, Math.min(100, age));

  let lower = MORTALITY_TABLE[0];
  let upper = MORTALITY_TABLE[MORTALITY_TABLE.length - 1];

  for (let i = 0; i < MORTALITY_TABLE.length; i++) {
    if (MORTALITY_TABLE[i].age === clamped) {
      return [MORTALITY_TABLE[i], MORTALITY_TABLE[i]];
    }
    if (MORTALITY_TABLE[i].age < clamped) {
      lower = MORTALITY_TABLE[i];
    }
    if (MORTALITY_TABLE[i].age > clamped) {
      upper = MORTALITY_TABLE[i];
      break;
    }
  }

  return [lower, upper];
}

/**
 * Get the remaining life expectancy for a person of a given age and gender.
 * Interpolates between table entries for ages not explicitly listed.
 *
 * @param age - Current age (0-100)
 * @param gender - 'male' or 'female'
 * @returns Additional years of expected life
 */
export function getLifeExpectancy(age: number, gender: 'male' | 'female'): number {
  const clamped = Math.max(0, Math.min(100, age));
  const [lower, upper] = findBracketingEntries(clamped);

  if (lower.age === upper.age) {
    return gender === 'male' ? lower.maleLifeExpectancy : lower.femaleLifeExpectancy;
  }

  const lowerVal = gender === 'male' ? lower.maleLifeExpectancy : lower.femaleLifeExpectancy;
  const upperVal = gender === 'male' ? upper.maleLifeExpectancy : upper.femaleLifeExpectancy;

  return lerp(clamped, lower.age, upper.age, lowerVal, upperVal);
}

/**
 * Get the total expected age (current age + remaining life expectancy).
 *
 * @param age - Current age
 * @param gender - 'male' or 'female'
 * @returns Expected age at death
 */
export function getExpectedAge(age: number, gender: 'male' | 'female'): number {
  return age + getLifeExpectancy(age, gender);
}

/**
 * Get the interpolated survival probability from birth to a given age.
 *
 * @param age - Target age
 * @param gender - 'male' or 'female'
 * @returns Probability of surviving from birth to age (0-1)
 */
function getSurvivalFromBirth(age: number, gender: 'male' | 'female'): number {
  const clamped = Math.max(0, Math.min(100, age));
  const [lower, upper] = findBracketingEntries(clamped);

  if (lower.age === upper.age) {
    return gender === 'male' ? lower.maleSurvival : lower.femaleSurvival;
  }

  const lowerVal = gender === 'male' ? lower.maleSurvival : lower.femaleSurvival;
  const upperVal = gender === 'male' ? upper.maleSurvival : upper.femaleSurvival;

  return lerp(clamped, lower.age, upper.age, lowerVal, upperVal);
}

/**
 * Calculate the probability of a person currently at `currentAge` surviving
 * to `targetAge`. Uses conditional probability:
 *   P(survive to targetAge | alive at currentAge) = S(targetAge) / S(currentAge)
 *
 * @param currentAge - The person's current age
 * @param targetAge - The target age to survive to
 * @param gender - 'male' or 'female'
 * @returns Probability (0-1) of reaching targetAge given alive at currentAge
 */
export function getSurvivalProbability(
  currentAge: number,
  targetAge: number,
  gender: 'male' | 'female',
): number {
  if (targetAge <= currentAge) return 1.0;
  if (targetAge > 100) {
    // Extrapolate beyond the table: survival ratio to age 100 (1.0 if already
    // 100+), then exponential decay assuming ~30% annual mortality after 100.
    const survivalTo100 =
      currentAge >= 100
        ? 1.0
        : getSurvivalFromBirth(100, gender) / getSurvivalFromBirth(currentAge, gender);
    const yearsOver100 = targetAge - Math.max(currentAge, 100);
    return survivalTo100 * Math.pow(0.70, yearsOver100);
  }

  const survivalCurrent = getSurvivalFromBirth(currentAge, gender);
  const survivalTarget = getSurvivalFromBirth(targetAge, gender);

  if (survivalCurrent <= 0) return 0;
  return Math.min(1.0, survivalTarget / survivalCurrent);
}

/**
 * Get the probability that at least one member of a couple is still alive
 * `yearsFromNow` years in the future.
 * P(at least one) = 1 - P(both die) = 1 - (1 - P_male) * (1 - P_female)
 *
 * @param maleCurrentAge - Current age of male partner
 * @param femaleCurrentAge - Current age of female partner
 * @param yearsFromNow - Number of years from now
 * @returns Probability that at least one partner is alive
 */
export function getJointSurvivalProbability(
  maleCurrentAge: number,
  femaleCurrentAge: number,
  yearsFromNow: number,
): number {
  const maleSurvival = getSurvivalProbability(
    maleCurrentAge,
    maleCurrentAge + yearsFromNow,
    'male',
  );
  const femaleSurvival = getSurvivalProbability(
    femaleCurrentAge,
    femaleCurrentAge + yearsFromNow,
    'female',
  );

  return 1 - (1 - maleSurvival) * (1 - femaleSurvival);
}

// ============================================================================
// Planning Life Expectancy (unisex)
//
// Canonical planning-horizon table: expected age at death by current age,
// used to default the plan's end age. Period-table life expectancy (the SSA
// table above) understates planning needs — it ignores future mortality
// improvement and planning for longevity risk — so planning defaults use
// this longer unisex table instead.
// ============================================================================

export const PLANNING_LIFE_EXPECTANCY: Record<number, number> = {
  25: 82, 30: 82, 35: 83, 40: 84, 45: 84, 50: 84, 55: 84, 60: 84, 65: 85, 70: 86, 75: 87, 80: 89,
};

/**
 * Look up the planning life expectancy (expected age at death) for a current
 * age, using the highest table entry not exceeding the age. Ages below the
 * first entry default to 85.
 */
export function lookupPlanningLifeExpectancy(age: number): number {
  const keys = Object.keys(PLANNING_LIFE_EXPECTANCY).map(Number).sort((a, b) => a - b);
  for (let i = keys.length - 1; i >= 0; i--) {
    if (age >= keys[i]) return PLANNING_LIFE_EXPECTANCY[keys[i]];
  }
  return 85;
}
