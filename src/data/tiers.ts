/** Eleven pieces per theme. Tier 1 is the smallest; two of a tier make the next one. */
export const TIERS = 11;
/** The wildcard joins with whatever it touches. */
export const WILD = 12;

/** Radius of each tier when the dome is 400 wide (index 0 = tier 1). */
export const RADII = [15, 19.5, 25, 31, 39, 48, 58.5, 70, 83, 97, 112];
export const POINTS = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66];
export const SUPERNOVA_POINTS = 500;
export const WILD_RADIUS = 21;

export const radiusOf = (tier: number) => (tier === WILD ? WILD_RADIUS : RADII[tier - 1]);

/** Chance of each small tier in an endless run. */
export const DROP_WEIGHTS = [34, 30, 20, 11, 5];
