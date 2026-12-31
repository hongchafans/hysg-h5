export function updateResources(delta: Record<string, number>, saved: Record<string, number>, operation?: 'add' | 'subtract'): Record<string, number>;
export function attackLootHandler(value: Record<string, number>, save: Record<string, any>, field?: 'resources' | 'iresources'): void;
export function purchaseHandler(context:Record<string,any>,purchase:[string,number],save:Record<string,any>):void;
export function academyHandler(context:Record<string,any>,save:Record<string,any>):void;
export function clearExpiredStoreItems(save:Record<string,any>):boolean;
export function visibleCredits(user:{shiny_locked:boolean},credits:number):number;
