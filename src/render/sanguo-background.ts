/** Both terrain images use the same world rectangle and paving origin. */
export const SANGUO_BACKGROUND={
  url:'/assets/ground/courtyard.png?v=44e62a311c9647c8',
  overview:'/assets/ground/overview.png?v=dcda23d6f785aac7',
  sha256:'44e62a311c9647c80f392e9516bdc27977588fdd75913d5ac1ec325f93a35a10',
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
