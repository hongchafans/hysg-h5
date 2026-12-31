// DOM keys stay stable when a skin file moves. The halo uses the portrait alpha.
const portrait='/assets/ui/hud/workers/worker-person.svg';

export const HUD_PIECES:Readonly<Record<string,string>>={
  'sound-on':'/assets/ui/hud/controls/sound-on.png?v=d26a840ffd06',
  'sound-off':'/assets/ui/hud/controls/sound-off.png?v=5bc61e206024',
  'zoom-in':'/assets/ui/hud/controls/zoom-in.png?v=a4fee81f9c11',
  'zoom-out':'/assets/ui/hud/controls/zoom-out.png?v=1935ecf9dd4d',
  'zoom-disabled':'/assets/ui/hud/controls/zoom-disabled.png?v=b6afd33f9375',
  'fullscreen':'/assets/ui/hud/controls/fullscreen.png?v=13e767709045',
  'restore':'/assets/ui/hud/controls/restore.png?v=d0acb4603945',
  'save':'/assets/ui/hud/controls/save.png?v=dabbc18f2cb3',
  'defense':'/assets/ui/hud/controls/defense.png?v=18f9872d6020',
  profile:'/assets/ui/hud/profile/profile.png',
  'bottom-frame':'/assets/ui/hud/bottom/bottom-frame.png',
  'resource-frame':'/assets/ui/hud/resources/resource-frame.png',
  'worker-base':'/assets/ui/hud/workers/worker-base.png',
  'worker-person':portrait,
  'worker-glow':portrait,
  'worker-empty':'/assets/ui/hud/workers/worker-empty.svg',
  'worker-plus':'/assets/ui/hud/workers/worker-plus.svg',
  'friend-header':'/assets/ui/hud/friends/friend-header.png',
  'page-left':'/assets/ui/hud/friends/page-left.png',
  'page-first':'/assets/ui/hud/friends/page-first.png',
  invite:'/assets/ui/hud/friends/invite.png'
};

export const FRIEND_ART={
  frame:'/assets/ui/hud/friends/friend-portrait-frame.svg',
  avatar:'/assets/ui/hud/friends/friend-default-avatar.svg',
  empty:'/assets/ui/hud/friends/friend-empty.png',
  medals:[
    '/assets/ui/hud/friends/friend-rank-1.png',
    '/assets/ui/hud/friends/friend-rank-2.png',
    '/assets/ui/hud/friends/friend-rank-3.png'
  ]
} as const;

// Slot order follows RESOURCE_IDS.
export const RESOURCE_ART=[
  {
    base:'/assets/ui/hud/resources/wood-base.png',
    icon:'/assets/ui/hud/resources/wood-icon.png',
    add:'/assets/ui/hud/resources/wood-add.png',
    mask:'/assets/ui/hud/resources/wood-fill-mask.png'
  },
  {
    base:'/assets/ui/hud/resources/stone-base.png',
    icon:'/assets/ui/hud/resources/stone-icon.png',
    add:'/assets/ui/hud/resources/stone-add.png',
    mask:'/assets/ui/hud/resources/stone-fill-mask.png'
  },
  {
    base:'/assets/ui/hud/resources/metal-base.png',
    icon:'/assets/ui/hud/resources/metal-icon.png',
    add:'/assets/ui/hud/resources/metal-add.png',
    mask:'/assets/ui/hud/resources/metal-fill-mask.png'
  },
  {
    base:'/assets/ui/hud/resources/grain-base.png',
    icon:'/assets/ui/hud/resources/grain-icon.png',
    add:'/assets/ui/hud/resources/grain-add.png',
    mask:'/assets/ui/hud/resources/grain-fill-mask.png'
  },
] as const;
