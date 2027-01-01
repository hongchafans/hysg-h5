/** Both terrain images use the same world rectangle and paving origin. */
export const SANGUO_BACKGROUND={
  url:'/assets/ground/courtyard.png?v=d596f135a2c293cc',
  overview:'/assets/ground/overview.png?v=bd269488f49aea81',
  sha256:'d596f135a2c293cc7912871ece828ee1083dda106d848008b39ed01b9945d7c9',
  // The added 244 px on the left move the image origin, not the yard.
  // All four tips of the largest buildable area have 408 px of terrain.
  width:3636,height:2226,
  sourceWorldOrigin:{x:-1094,y:-560},
  courtyardCenter:{x:724,y:553},
  backingColor:'#c2c0b2',
} as const;

const {sourceWorldOrigin,courtyardCenter,width,height}=SANGUO_BACKGROUND;
export const courtyardRect={
  x:sourceWorldOrigin.x-courtyardCenter.x,
  y:sourceWorldOrigin.y-courtyardCenter.y,width,height,
} as const;
