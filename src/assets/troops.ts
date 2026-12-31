import type {TroopId} from '../core/ids';

// All troops use the same renderer. These two have their own field sheets.
export const FIELD_SHEETS = {
  C12: {field:'/assets/troops/c12/field.png'},
  C13: {glide:'/assets/troops/c13/glide.png', strike:'/assets/troops/c13/strike.png'}
} as const satisfies Partial<Record<TroopId,Record<string,string>>>;
export type FieldTroop = keyof typeof FIELD_SHEETS;
export const hasFieldArt = (id:string):id is FieldTroop => Object.hasOwn(FIELD_SHEETS,id);
