// Dynamic season rating cap. Keep in sync with the bot (config.py: RATING_CAP_*,
// src/utils/placement_utils.py: get_rating_cap).
const RATING_CAP_SEASON_START_MS = Date.UTC(2026, 11, 2); // 2026-12-02 00:00 UTC
const RATING_CAP_START = 8500;
const RATING_CAP_STEP_PER_DAY = 50;
const RATING_CAP_MAX = 12500;
export const DUO_RATING_CAP = 15000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NO_RESET_REGIONS = ['EU', 'AP', 'CN'];
const NO_RESET_CAP_START = 11000;

export type PlacementTimestamp = string | number | Date | null | undefined;
export type PlacementGameMode = 'solo' | 'duo';

// Convert a timestamp to UTC milliseconds. A string without an offset is read as
// UTC (never local time). A missing or invalid timestamp falls back to the current
// time, like the bot.
function toUtcMs(timestamp: PlacementTimestamp): number {
  let ms = NaN;
  if (typeof timestamp === 'string') {
    let iso = timestamp.trim().replace(' ', 'T');
    const timePart = iso.split('T')[1];
    if (timePart !== undefined) {
      if (/[+-]\d{2}$/.test(timePart)) iso += ':00'; // "+00" -> "+00:00"
      else if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(timePart)) iso += 'Z'; // no offset -> UTC
    }
    ms = Date.parse(iso);
  } else if (timestamp !== null && timestamp !== undefined) {
    ms = new Date(timestamp).getTime();
  }
  return Number.isNaN(ms) ? Date.now() : ms;
}

// Rating cap for opponents' average rating: grows in whole steps per full UTC day
// since the season start. min(12500, 8500 + 50 * floor(elapsed days)).
export function getRatingCap(timestamp?: PlacementTimestamp, region?: string): number {
  const elapsedDays = Math.floor((toUtcMs(timestamp) - RATING_CAP_SEASON_START_MS) / MS_PER_DAY);
  const base = NO_RESET_REGIONS.includes(region?.toUpperCase() ?? '')
    ? NO_RESET_CAP_START
    : RATING_CAP_START;
  return Math.min(
    RATING_CAP_MAX,
    base + RATING_CAP_STEP_PER_DAY * Math.max(0, elapsedDays),
  );
}

// Estimate most likely placement given start and end MMR.
// timestamp is the time the rating change was observed (the ending snapshot)
// and decides the rating cap. It defaults to the current time.
// mode defaults to solo to preserve existing callers.
export function estimatePlacement(
  start: number,
  end: number,
  timestamp?: PlacementTimestamp,
  region?: string,
  mode: PlacementGameMode = 'solo',
) {
  const gain = end - start;
  const ratingCap = mode === 'duo'
    ? Math.max(getRatingCap(timestamp, region), DUO_RATING_CAP)
    : getRatingCap(timestamp, region);

  // Possible placements
  const placements = mode === 'duo'
    ? (gain < 10 ? [2, 3, 3.5, 4] : [1, 2, 3, 3.5, 4])
    : [1, 2, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8];

  // Keep aligned with the bot's src/utils/placement_utils.py and database estimator.
  const dexAvg = start < 8200 ? start : (start - 0.85 * (start - 8500));

  // Find placement with smallest delta
  const best = placements.reduce(
    (bestSoFar, p) => {
      // avgOpp-formula
      const placementFactor = mode === 'duo' ? 2 * p - 1.5 : p - 1;
      const avgOpp =
        start - 148.1181435 * (100 - (placementFactor * (200 / 7) + gain));
      
      if (avgOpp > ratingCap) {
        return bestSoFar;
      }

      const delta = Math.abs(dexAvg - avgOpp);

      if (delta < bestSoFar.delta) {
        return { placement: p, delta };
      }
      return bestSoFar;
    },
    { placement: placements[0], delta: Infinity }
  );

  // { placement: number, delta: number }
  return best;
}

/**
 * Calculate placements for an array of ratings
 * @param ratings - Array of rating values in chronological order
 * @param timestamps - Optional snapshot times, one per rating. Defaults to the current time.
 * @param mode - Game mode used to select the placement model; defaults to solo.
 * @returns Array of placements (X ratings returns X-1 placements)
 */
export function calculatePlacements(
  ratings: number[],
  timestamps?: PlacementTimestamp[],
  region?: string,
  mode: PlacementGameMode = 'solo',
): number[] {
  if (ratings.length < 2) {
    return [];
  }

  const placements: number[] = [];
  // Only use timestamps when there is exactly one per rating (same as the bot).
  const useTimestamps = timestamps !== undefined && timestamps.length === ratings.length;

  for (let i = 0; i < ratings.length - 1; i++) {
    const start = ratings[i];
    const end = ratings[i + 1];
    // The snapshot that ends the rating change decides the rating cap.
    const endTime = useTimestamps ? timestamps?.[i + 1] : undefined;
    const result = estimatePlacement(start, end, endTime, region, mode);
    placements.push(result.placement);
  }

  return placements;
}

/**
 * Calculate the average placement from an array of ratings
 * @param ratings - Array of rating values in chronological order
 * @param timestamps - Optional snapshot times, one per rating. Defaults to the current time.
 * @returns Average placement (returns NaN if fewer than 2 ratings)
 */
export function calculateAveragePlacement(
  ratings: number[],
  timestamps?: PlacementTimestamp[],
  mode: PlacementGameMode = 'solo',
): number {
  const placements = calculatePlacements(ratings, timestamps, undefined, mode);
  
  if (placements.length === 0) {
    return NaN;
  }
  
  const sum = placements.reduce((acc, p) => acc + p, 0);
  return sum / placements.length;
}

/**
 * Calculate both placements array and average placement
 * Useful when you need both values without calculating twice
 * @param ratings - Array of rating values in chronological order
 * @param precision - Decimal places for the rounded average (default: 2)
 * @param timestamps - Optional snapshot times, one per rating. Defaults to the current time.
 * @param mode - Game mode used to select the placement model; defaults to solo.
 * @returns Object with placements array and average placement
 */
export function calculatePlacementsWithAverage(
  ratings: number[],
  precision = 2,
  timestamps?: PlacementTimestamp[],
  mode: PlacementGameMode = 'solo',
): {
  placements: number[];
  average: number;
} {
  const placements = calculatePlacements(ratings, timestamps, undefined, mode);
  const average = placements.length === 0 
    ? NaN 
    : placements.reduce((acc, p) => acc + p, 0) / placements.length;
  
  return { 
    placements, 
    average: typeof average === "number" && !isNaN(average) ? Number(average.toFixed(precision)) : average 
  };
}

export const SEASON_START_ISO = new Date(RATING_CAP_SEASON_START_MS).toISOString();
export const BIG_GAIN = 125;
export const BIG_GAIN_DUO = 100;
const WINDOW = 8;

export function findCalibrationStart(
  rows: { rating: number; snapshot_time: string }[],
  mode: PlacementGameMode = 'solo',
): string | null {
  const bigGain = mode === 'duo' ? BIG_GAIN_DUO : BIG_GAIN;
  const games: { big: boolean; time: string }[] = [];
  for (let i = 1; i < rows.length; i++) {
    const gain = rows[i].rating - rows[i - 1].rating;
    if (gain === 0) continue;
    games.push({ big: gain >= bigGain, time: rows[i].snapshot_time });
  }

  const firstGameTime = games[0]?.time ?? rows[0]?.snapshot_time ?? null;
  const bigIndices = games.flatMap((game, index) => game.big ? [index] : []);
  if (bigIndices.length === 0) return firstGameTime;
  const anchorIndex = bigIndices.length > 1
    ? bigIndices[bigIndices.length - 2]
    : bigIndices[0];
  return games[anchorIndex + WINDOW]?.time ?? null;
}

export function isAtOrAfter(time: PlacementTimestamp, start: string): boolean {
  return toUtcMs(time) >= toUtcMs(start);
}

