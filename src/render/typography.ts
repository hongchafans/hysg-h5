const face='Microsoft YaHei';

// City Defense has a 20px ascender at its original 24.25px em size.
export const DEFENSE_TEXT={centerX:97.625,baseline:26,ascent:20,width:80,size:24.25} as const;

export const CREDIT_TEXT={
  family:'"'+face+'",sans-serif',size:12.5,weight:700,stroke:2.75,tracking:.5,
  fill:'#ffff00',outline:'#000',width:66,height:22,compactAt:8,
} as const;

export function applyCreditStyle(field:HTMLElement){
  const s=CREDIT_TEXT;
  field.style.setProperty('--credit-font',s.family);
  field.style.setProperty('--credit-size',s.size+'px');
  field.style.setProperty('--credit-weight',String(s.weight));
  field.style.setProperty('--credit-tracking',s.tracking+'px');
  field.style.setProperty('--credit-fill',s.fill);
  field.style.setProperty('--credit-stroke',s.stroke+'px '+s.outline);
}

export type CombatType={
  font:string;tracking:number;stroke:number;fill:string;rim:readonly [number,number,number];
};
export const COMBAT_DIGITS={
  damage:{font:`400 9px "${face}", sans-serif`,tracking:1,stroke:2,fill:'#0000fe',rim:[204,204,204]},
  destruction:{font:`700 11px "${face}", sans-serif`,tracking:.4,stroke:1.4,fill:'#dc0904',rim:[16,5,3]},
} as const satisfies Record<'damage'|'destruction',CombatType>;
