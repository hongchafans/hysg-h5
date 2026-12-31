/** Position the approved art's base center at the footprint center. */
export function sanguoGroundAnchor(type:number,width:number,height:number):{x:number;y:number} {
  const base=SANGUO_ART_BASE_FOOTPRINTS[type];
  // The front contact is half a base-diagonal ahead of its center. Keep
  // that source measurement, translating normal/ruined art and shadow as
  // one unit. Neither the frame's origin nor the source pixel size changes.
  if(base)return {x:(base[0]-base[1]+width-height)/2,y:(base[0]+base[1]+width+height)/4};
  return {x:width-height+(type===14?5:0),
    y:(width+height)/2-(type===14?7.5:0)};
}
const SANGUO_ART_BASE_FOOTPRINTS:Readonly<Record<number,readonly [number,number]>>={
  1:[57.75,57.75],2:[57.75,57.75],3:[57.75,57.75],4:[57.75,57.75],
  5:[63,63],
  6:[52.5,52.5],
  8:[89.25,89.25],
  22:[84,84],
  20:[36.75,36.75],21:[36.75,36.75],23:[36.75,36.75],25:[36.75,36.75],
  13:[78.75,94.5],14:[157.5,157.5],15:[136.5,136.5],
  19:[68.25,78.75],26:[78.75,78.75]
};
