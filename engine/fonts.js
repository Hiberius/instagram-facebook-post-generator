/** The closest weight a family really has. Between two equally close, the bolder one. */
export const nearestWeight = (weights, wanted) => [...weights].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a)[0];
