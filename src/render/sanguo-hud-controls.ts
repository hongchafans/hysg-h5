
// Measured independently from each complete restored resource component.
// These bounds position only the click/hover targets; artwork stays fixed.
export const RESOURCE_ADD_BUTTONS=[
 {x:112.375,y:6.5,width:20.625,height:20.375},
 {x:109,y:6.25,width:21.875,height:22.375},
 {x:110.875,y:6.625,width:21.25,height:20.875},
 {x:110.125,y:7,width:21.375,height:21},
] as const;
export function hudControlState({muted,fullscreen,zoomed,saving}:{
 muted:boolean;fullscreen:boolean;zoomed:boolean;saving:boolean
}){
 return {
  sound:{key:muted?'sound-off':'sound-on',label:muted?'开启音乐和音效':'关闭音乐和音效',pressed:muted,disabled:false},
  zoom:{key:fullscreen?'zoom-disabled':zoomed?'zoom-in':'zoom-out',label:fullscreen?'全屏时使用原始地图比例':zoomed?'放大地图':'缩小地图',pressed:zoomed,disabled:fullscreen},
  fullscreen:{key:fullscreen?'restore':'fullscreen',label:fullscreen?'还原窗口':'全屏',pressed:fullscreen,disabled:false},
  save:{key:'save',label:saving?'正在保存':'保存',pressed:false,disabled:saving},
 } as const;
}
