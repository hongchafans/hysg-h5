// Minimum combined points for each castle level, starting at level 1.
// Source: experiencePoints.ts from the pinned world rules.
export const levels=Object.freeze([
  0, 900, 3500, 5000, 7500, 10500, 14700,
  20580, 28812, 40337, 56472, 79060, 110684, 154958,
  216941, 303717, 425204, 595286, 833401, 1166761, 1633465,
  2286851, 3201591, 4482228, 6275119, 8785167, 12299234, 17218927,
  24106498, 33749097, 47248736, 66148230, 92607522, 129650530, 181510743,
  254115040, 355761056, 498065478, 697291669, 976208337, 1366691671, 1913368339,
  2678715675, 3750201945, 5250282723, 7350395812, 10290554137, 14406775792, 20169486109,
  28237280553, 39532192774, 55345069884, 77483097838, 108476336973, 151866871762, 212613620467,
] as const);

// Older saves store either or both fields as decimal strings.
type Score=number|string;
export function calculateEmpirePoints(points:Score,baseValue:Score):number{
  return Number(points)+Number(baseValue);
}
export function calculateBaseLevel(points:Score,baseValue:Score):number{
  const total=calculateEmpirePoints(points,baseValue);
  let level=1;
  while(level<levels.length&&total>=levels[level])level++;
  return level;
}
