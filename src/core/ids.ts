// Values are protocol IDs used by city saves, the catalog and the battle simulation.
// Adding artwork cannot add or retire a building in persistent data.
export const BUILDING = Object.freeze({
  lumber: 1, quarry: 2, iron: 3, grain: 4, transport: 5, warehouse: 6, chest: 7,
  academy: 8, recruitment: 13, headquarters: 14, barracks: 15, wall: 17,
  practice: 19, catapult: 20, archer: 21, guard: 22, flame: 23, crossbow: 25,
  training: 26, governor: 119
} as const);
export type BuildingId = typeof BUILDING[keyof typeof BUILDING];
export const APPROVED_BUILDING_TYPES = Object.freeze(Object.values(BUILDING).sort((a,b)=>a-b));
const allowed = new Set<number>(APPROVED_BUILDING_TYPES);
export function isApprovedBuilding(type:unknown):boolean {
  return (typeof type==='string'||typeof type==='number') && allowed.has(Number(type));
}

export const TROOP_IDS = Object.freeze([
  'C1','C2','C3','C4','C5','C6','C7','C8','C9','C10','C11','C12','C13','C14'
] as const);
export type TroopId = typeof TROOP_IDS[number];
export function troopId(kind:number):TroopId {
  const key = TROOP_IDS[kind - 1];
  if (!Number.isInteger(kind) || !key) throw new RangeError('Unknown troop kind '+kind);
  return key;
}

export const RESOURCE_IDS = Object.freeze(['r1','r2','r3','r4'] as const);
export type ResourceId = typeof RESOURCE_IDS[number];
