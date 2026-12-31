/** Working halo follows the existing portrait alpha. Native HUD pixels are
 * fixed, so the filter uses the same 45.9px portrait coordinate space. */
export const WORKER_GLOW_FILTER_ID='sanguo-worker-outline-glow';
export const WORKER_GLOW_STYLE={outline:'#fff0cc',inner:'#ffbd78',outer:'#ff9c56',outlineRadius:1,innerBlur:1.25,innerStrength:2.5,blur:3.2,glowStrength:5.5,bottomLeft:15.165,bottomRight:32.715,bottomY:43.2,bottomFadeStart:42.9,bottomFadeEnd:43.25} as const;

// These coordinates are measured from the portrait's last opaque row. Cut
// only its flat bottom span; the side contours and their light remain intact.
// The outer glow is allowed around the clothing instead of fading the whole
// lower part of the figure. The same small exclusion gates the blurred result.
const edgeMask='<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70" viewBox="-12 -12 70 70"><path fill="white" fill-rule="evenodd" d="M-12-12H58V58H-12Z M15.165 43.1H32.715V58H15.165Z"/></svg>';
const maskUrl='data:image/svg+xml,'+encodeURIComponent(edgeMask);
// Stop residual side blur at the actual last clothing row, using only a
// 0.35px transition rather than fading out the clothing itself.
const bottomStop='<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70" viewBox="-12 -12 70 70"><defs><linearGradient id="stop" gradientUnits="userSpaceOnUse" x1="0" y1="42.9" x2="0" y2="43.25"><stop offset="0" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient></defs><rect x="-12" y="-12" width="70" height="70" fill="url(#stop)"/></svg>';
const bottomStopUrl='data:image/svg+xml,'+encodeURIComponent(bottomStop);
export const WORKER_GLOW_FILTER=`<filter id="${WORKER_GLOW_FILTER_ID}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="-12" y="-12" width="70" height="70" color-interpolation-filters="sRGB">
<feMorphology in="SourceAlpha" operator="dilate" radius="${WORKER_GLOW_STYLE.outlineRadius}" result="expanded"/>
<feComposite in="expanded" in2="SourceAlpha" operator="arithmetic" k2="1" k3="-1" result="outlineRaw"/>
<feImage href="${maskUrl}" x="-12" y="-12" width="70" height="70" preserveAspectRatio="none" result="exceptBottomEdge"/>
<feComposite in="outlineRaw" in2="exceptBottomEdge" operator="in" result="outline"/>
<feGaussianBlur in="outline" stdDeviation="${WORKER_GLOW_STYLE.blur}" result="blur"/>
<feComponentTransfer in="blur" result="strongBlur"><feFuncA type="linear" slope="${WORKER_GLOW_STYLE.glowStrength}"/></feComponentTransfer>
<feFlood flood-color="${WORKER_GLOW_STYLE.outer}" result="warmOrange"/>
<feComposite in="warmOrange" in2="strongBlur" operator="in" result="halo"/>
<feGaussianBlur in="outline" stdDeviation="${WORKER_GLOW_STYLE.innerBlur}" result="innerBlur"/>
<feComponentTransfer in="innerBlur" result="strongInner"><feFuncA type="linear" slope="${WORKER_GLOW_STYLE.innerStrength}"/></feComponentTransfer>
<feFlood flood-color="${WORKER_GLOW_STYLE.inner}" result="apricot"/>
<feComposite in="apricot" in2="strongInner" operator="in" result="innerGlow"/>
<feFlood flood-color="${WORKER_GLOW_STYLE.outline}" result="warmWhite"/>
<feComposite in="warmWhite" in2="outline" operator="in" result="rim"/>
<feMerge result="litOutline"><feMergeNode in="halo"/><feMergeNode in="innerGlow"/><feMergeNode in="rim"/></feMerge>
<feComposite in="litOutline" in2="exceptBottomEdge" operator="in" result="noBottomLine"/>
<feImage href="${bottomStopUrl}" x="-12" y="-12" width="70" height="70" preserveAspectRatio="none" result="atActualBottom"/>
<feComposite in="noBottomLine" in2="atActualBottom" operator="in"/>
</filter>`;
export const WORKER_GLOW_DEFS=`<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true"><defs>${WORKER_GLOW_FILTER}</defs></svg>`;
