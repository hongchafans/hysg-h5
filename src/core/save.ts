// World and player envelopes evolve separately from individual layout migrations.
export const WORLD_VERSION = 1;
export const PLAYER_VERSION = 1;
export const SANGUO_SAVED_PLACEMENT_VERSION = 1;
export function assertPlacementVersion(home:Record<string,unknown>):void {
  const version=home.hysgQuarterPlacementVersion;
  if(version!=null && (typeof version!=='number' || !Number.isInteger(version) ||
    version<0 || version>SANGUO_SAVED_PLACEMENT_VERSION)) {
    throw new Error('Unsupported placement version: '+String(version));
  }
}
type Fields = Record<string,any>;
export type PlayerSave = {
  version: typeof PLAYER_VERSION;
  revision: number;
  home: Fields;
  npcSaves: Record<string,Fields>;
  inferno?: Fields;
  mailbox?: Fields;
  alliance?: Fields|null;
  bookmarks?: Fields[];
  events?: Record<string,Fields>;
};

function record(value:unknown):value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function assertPlayerSave(data:unknown):asserts data is PlayerSave {
  if (!record(data) || data.version !== PLAYER_VERSION || !record(data.home) ||
      !record(data.npcSaves) || !Number.isSafeInteger(data.revision) || data.revision < 0 ||
      (data.home.buildingdata != null && !record(data.home.buildingdata))) {
    throw new Error('Unsupported or damaged native save; original stored value was preserved.');
  }
  assertPlacementVersion(data.home);
}

export function validateWorld(data:unknown):void {
  if (!record(data) || data.version !== WORLD_VERSION || !record(data.players) ||
      !record(data.sessions) || !Array.isArray(data.logs) || !record(data.history) || !record(data.receipts)) {
    throw new Error('Unsupported local player world; the stored file was preserved.');
  }
  for (const player of Object.values(data.players)) assertPlayerSave(player?.state);
}

// The original client concatenates X + Y in building enumeration order.
export function refreshPlacementKey(home:Fields):void {
  if (typeof home.buildingkeydata !== 'string') return;
  home.buildingkeydata = Object.values(home.buildingdata ?? {})
    .map((b:any)=>String(Number(b.X)+Number(b.Y))).join('');
}
