/* Line icons, 20 x 20, drawn for this app. */
var PC_ICONS = {
  library: '<rect x="3" y="3" width="6" height="6" rx="1.8"/><rect x="11" y="3" width="6" height="6" rx="1.8"/><rect x="3" y="11" width="6" height="6" rx="1.8"/><rect x="11" y="11" width="6" height="6" rx="1.8"/>',
  braces: '<path d="M2.500 10h15"/><rect x="3.800" y="7.400" width="3.400" height="5.200" rx="1"/><rect x="8.300" y="7.400" width="3.400" height="5.200" rx="1"/><rect x="12.800" y="7.400" width="3.400" height="5.200" rx="1"/>',
  tooth: '<path d="M6.200 3.200c1.500 0 2.300.800 3.800.800s2.300-.800 3.800-.800c2.100 0 3.400 1.700 3.400 4 0 1.900-.800 3.100-1.200 4.800-.400 1.800-.500 4.800-1.800 4.800-1.500 0-1.100-4.100-2.800-4.100H8.600c-1.700 0-1.300 4.100-2.800 4.100-1.300 0-1.400-3-1.800-4.800C3.600 10.300 2.800 9.100 2.800 7.200c0-2.300 1.300-4 3.400-4z"/>',
  expand: '<path d="M10 3.500v13"/><path d="M7.200 10H2.600M5 7.500L2.600 10 5 12.500M12.800 10h4.600M15 7.500l2.400 2.500-2.400 2.500"/>',
  frame: '<rect x="3.200" y="3.600" width="13.600" height="4.600" rx="2.200"/><rect x="3.200" y="11.800" width="13.600" height="4.600" rx="2.200"/>',
  arms: '<rect x="3.200" y="3.600" width="13.600" height="4.600" rx="2.200"/><rect x="3.200" y="11.800" width="13.600" height="4.600" rx="2.200"/><path d="M7 8.200l6 3.600"/>',
  screw: '<circle cx="10" cy="10" r="6.900"/><path d="M10 6.300l3.200 1.850v3.700L10 13.700l-3.200-1.850v-3.700z"/>',
  turn: '<path d="M16.200 10a6.200 6.200 0 11-2.300-4.800"/><path d="M14.400 2.400v3.200h-3.200"/>',
  spark: '<path d="M11 2.600L4.600 11.400h4.600l-.700 6L15.400 8.600h-4.800z"/>',
  aligner: '<path d="M3.800 4.400v5.200a6.200 6.200 0 0012.400 0V4.400"/><path d="M7.200 4.400v5a2.800 2.800 0 005.600 0v-5"/>',
  retainer: '<path d="M3.800 4.400v5.200a6.200 6.200 0 0012.400 0V4.400"/><path d="M7.400 8l2.100 2.100 3.200-3.800"/>',
  surgical: '<rect x="3" y="3" width="14" height="14" rx="4.200"/><path d="M10 6.800v6.400M6.800 10h6.400"/>',
  tad: '<path d="M6.400 3.400h7.200l-1.300 3.200H7.700z"/><path d="M10 6.600v10.200M7.900 10l4.200-1.300M7.900 13l4.200-1.300"/>',
  impacted: '<path d="M3 5.600h14"/><path d="M10 16.800V9.600M7 12.400l3-3 3 3"/>',
  bonded: '<path d="M2.500 10h1.300M7.400 10h.900M11.700 10h.9M16.200 10h1.300"/><circle cx="5.600" cy="10" r="1.800"/><circle cx="10" cy="10" r="1.800"/><circle cx="14.400" cy="10" r="1.800"/>',
  moon: '<path d="M16.600 11.900A7 7 0 018.100 3.400a7 7 0 108.500 8.500z"/>',
  shield: '<path d="M10 2.700l6 2.200v4.700c0 3.700-2.500 6.300-6 7.700-3.500-1.400-6-4-6-7.700V4.900z"/>',
  camera: '<rect x="2.500" y="5.600" width="15" height="10.800" rx="2.600"/><path d="M7 5.600l1.200-2h3.600l1.200 2"/><circle cx="10" cy="11" r="2.900"/>',
  info: '<circle cx="10" cy="10" r="7"/><path d="M10 9.200v4.400"/><path d="M10 6.500v.1"/>'
};
var PC_ICON_FOR = {
  'postop-braces': 'braces', 'postop-bond': 'tooth', 'postop-expander': 'expand', 'postop-func-frame': 'frame', 'postop-func-arms': 'arms',
  'postop-mse': 'screw', 'postop-marpe': 'turn', 'postop-gingivectomy': 'spark', 'postop-aligner': 'aligner', 'postop-retainer': 'retainer',
  'consent-braces': 'braces', 'consent-aligner': 'aligner', 'consent-surgical': 'surgical', 'consent-marpe': 'expand', 'consent-tad': 'tad',
  'consent-impacted': 'impacted', 'consent-retainer': 'retainer', 'consent-gingivectomy': 'spark', 'consent-bonded': 'bonded',
  'consent-osa': 'moon', 'consent-mouthguard': 'shield', 'consent-photo': 'camera'
};
function pcIcon(name) {
  return '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PC_ICONS[name] || PC_ICONS.library) + '</svg>';
}
