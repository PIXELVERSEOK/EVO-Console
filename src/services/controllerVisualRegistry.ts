export type VisualControllerModelId =
  | 'ps5'
  | 'ps5-edge'
  | 'ps4'
  | 'ps3'
  | 'xbox-series'
  | 'xbox-one'
  | 'xbox-360'
  | 'switch-pro'
  | 'joycon-l'
  | 'joycon-r'
  | 'generic-usb';

export interface StickSlotSpec {
  id: 'left' | 'right';
  cx: number;
  cy: number;
  radius: number;
  clickButtonIndex: number;
  axisXIndex: number;
  axisYIndex: number;
  label: string;
}

export interface ButtonGraphicSpec {
  index: number;
  x: number;
  y: number;
  shape: 'circle' | 'pill' | 'rect';
  r?: number;
  w?: number;
  h?: number;
  label: string;
  ringColor: string;
}

export interface ControllerVisualProfile {
  visualId: VisualControllerModelId;
  displayName: string;
  manufacturer: string;
  family: 'playstation' | 'xbox' | 'nintendo' | 'generic';
  viewBox: string;
  shellPath: string;
  gripAccentPaths: string[];
  detailLines: string[];
  materials: {
    shellFill: string;
    shellStroke: string;
    gripFill: string;
    accentColor: string;
    secondaryAccent: string;
    finishLabel: string;
  };
  sticks: StickSlotSpec[];
  dpad: {
    cx: number;
    cy: number;
    style: 'cross-segmented' | 'disc-hybrid' | 'cross-classic' | 'buttons-4';
  } | null;
  faceButtons: ButtonGraphicSpec[];
  systemButtons: ButtonGraphicSpec[];
  shoulders: {
    leftBumper: { index: number; label: string; x: number; y: number; w: number; h: number };
    rightBumper: { index: number; label: string; x: number; y: number; w: number; h: number };
    leftTrigger: { index: number; label: string; analog: boolean } | null;
    rightTrigger: { index: number; label: string; analog: boolean } | null;
  };
  features: {
    touchpad: boolean;
    lightbar: boolean;
    muteButton: boolean;
    fourLedBar: boolean;
    guideRing: boolean;
    fnPaddles: boolean;
    railLed: boolean;
  };
}

export const CONTROLLER_VISUAL_REGISTRY: Record<
  VisualControllerModelId,
  ControllerVisualProfile
> = {
  ps5: {
    visualId: 'ps5',
    displayName: 'Sony DualSense (PS5)',
    manufacturer: 'Sony Interactive Entertainment',
    family: 'playstation',
    viewBox: '0 0 460 290',
    shellPath:
      'M108 62 C148 54, 312 54, 352 62 C390 70, 418 124, 426 204 C430 246, 400 268, 370 258 C346 250, 334 214, 312 204 C276 192, 184 192, 148 204 C126 214, 114 250, 90 258 C60 268, 30 246, 34 204 C42 124, 70 70, 108 62 Z',
    gripAccentPaths: [
      'M114 66 C142 96, 152 146, 148 204 C126 214, 114 250, 90 258 C60 268, 30 246, 34 204 C42 124, 70 70, 114 66 Z',
      'M346 66 C318 96, 308 146, 312 204 C334 214, 346 250, 370 258 C400 268, 430 246, 426 204 C418 124, 390 70, 346 66 Z',
    ],
    detailLines: ['M148 192 H312', 'M178 66 L184 118', 'M282 66 L276 118'],
    materials: {
      shellFill: '#1C2029',
      shellStroke: 'rgba(255,255,255,0.24)',
      gripFill: '#12151C',
      accentColor: '#087EFF',
      secondaryAccent: '#F5D400',
      finishLabel: 'Dual-Tone Matte / Textured Grip',
    },
    sticks: [
      { id: 'left', cx: 182, cy: 196, radius: 26, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'L3' },
      { id: 'right', cx: 278, cy: 196, radius: 26, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'R3' },
    ],
    dpad: { cx: 128, cy: 138, style: 'cross-segmented' },
    faceButtons: [
      { index: 0, x: 332, y: 162, shape: 'circle', r: 11.5, label: '✕', ringColor: '#38BDF8' },
      { index: 1, x: 356, y: 138, shape: 'circle', r: 11.5, label: '○', ringColor: '#F87171' },
      { index: 2, x: 308, y: 138, shape: 'circle', r: 11.5, label: '□', ringColor: '#F472B6' },
      { index: 3, x: 332, y: 114, shape: 'circle', r: 11.5, label: '△', ringColor: '#34D399' },
    ],
    systemButtons: [
      { index: 8, x: 162, y: 98, shape: 'pill', w: 12, h: 20, label: 'CREATE', ringColor: '#475569' },
      { index: 9, x: 298, y: 98, shape: 'pill', w: 12, h: 20, label: 'OPTIONS', ringColor: '#475569' },
      { index: 16, x: 230, y: 146, shape: 'circle', r: 12, label: 'PS', ringColor: '#087EFF' },
      { index: 17, x: 230, y: 94, shape: 'rect', w: 94, h: 46, label: 'TOUCHPAD', ringColor: '#087EFF' },
      { index: 18, x: 230, y: 168, shape: 'pill', w: 20, h: 7, label: 'MUTE', ringColor: '#64748B' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L1', x: 92, y: 38, w: 86, h: 20 },
      rightBumper: { index: 5, label: 'R1', x: 282, y: 38, w: 86, h: 20 },
      leftTrigger: { index: 6, label: 'L2', analog: true },
      rightTrigger: { index: 7, label: 'R2', analog: true },
    },
    features: {
      touchpad: true,
      lightbar: true,
      muteButton: true,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  'ps5-edge': {
    visualId: 'ps5-edge',
    displayName: 'Sony DualSense Edge (PS5 Pro)',
    manufacturer: 'Sony Interactive Entertainment',
    family: 'playstation',
    viewBox: '0 0 460 290',
    shellPath:
      'M106 60 C148 52, 312 52, 354 60 C394 68, 422 122, 428 206 C432 250, 400 272, 368 260 C344 252, 334 218, 314 208 C294 216, 272 222, 230 222 C188 222, 166 216, 146 208 C126 218, 116 252, 92 260 C60 272, 28 250, 32 206 C38 122, 66 68, 106 60 Z',
    gripAccentPaths: [
      'M114 66 C142 96, 152 146, 148 204 C126 214, 114 250, 90 258 C60 268, 30 246, 34 204 C42 124, 70 70, 114 66 Z',
      'M346 66 C318 96, 308 146, 312 204 C334 214, 346 250, 370 258 C400 268, 430 246, 426 204 C418 124, 390 70, 346 66 Z',
    ],
    detailLines: [
      'M146 188 Q230 198 314 188',
      'M166 218 H206',
      'M254 218 H294',
      'M138 224 L152 246',
      'M322 224 L308 246',
    ],
    materials: {
      shellFill: '#14171F',
      shellStroke: 'rgba(245,212,0,0.3)',
      gripFill: '#0B0D12',
      accentColor: '#F5D400',
      secondaryAccent: '#087EFF',
      finishLabel: 'Gloss Center / Rubberized Pro Grip',
    },
    sticks: [
      { id: 'left', cx: 182, cy: 196, radius: 26, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'L3' },
      { id: 'right', cx: 278, cy: 196, radius: 26, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'R3' },
    ],
    dpad: { cx: 128, cy: 138, style: 'cross-segmented' },
    faceButtons: [
      { index: 0, x: 332, y: 162, shape: 'circle', r: 11.5, label: '✕', ringColor: '#38BDF8' },
      { index: 1, x: 356, y: 138, shape: 'circle', r: 11.5, label: '○', ringColor: '#F87171' },
      { index: 2, x: 308, y: 138, shape: 'circle', r: 11.5, label: '□', ringColor: '#F472B6' },
      { index: 3, x: 332, y: 114, shape: 'circle', r: 11.5, label: '△', ringColor: '#34D399' },
    ],
    systemButtons: [
      { index: 8, x: 162, y: 98, shape: 'pill', w: 12, h: 20, label: 'CREATE', ringColor: '#475569' },
      { index: 9, x: 298, y: 98, shape: 'pill', w: 12, h: 20, label: 'OPTIONS', ringColor: '#475569' },
      { index: 16, x: 230, y: 146, shape: 'circle', r: 12, label: 'PS', ringColor: '#F5D400' },
      { index: 17, x: 230, y: 94, shape: 'rect', w: 94, h: 46, label: 'TOUCHPAD', ringColor: '#F5D400' },
      { index: 18, x: 230, y: 168, shape: 'pill', w: 20, h: 7, label: 'MUTE', ringColor: '#64748B' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L1', x: 92, y: 38, w: 86, h: 20 },
      rightBumper: { index: 5, label: 'R1', x: 282, y: 38, w: 86, h: 20 },
      leftTrigger: { index: 6, label: 'L2', analog: true },
      rightTrigger: { index: 7, label: 'R2', analog: true },
    },
    features: {
      touchpad: true,
      lightbar: true,
      muteButton: true,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: true,
      railLed: false,
    },
  },

  ps4: {
    visualId: 'ps4',
    displayName: 'Sony DualShock 4 (PS4)',
    manufacturer: 'Sony Interactive Entertainment',
    family: 'playstation',
    viewBox: '0 0 460 290',
    shellPath:
      'M116 66 C152 60, 308 60, 344 66 C380 74, 404 122, 412 192 C416 232, 390 256, 364 248 C342 242, 330 208, 308 200 C274 190, 186 190, 152 200 C130 208, 118 242, 96 248 C70 256, 44 232, 48 192 C56 122, 80 74, 116 66 Z',
    gripAccentPaths: [],
    detailLines: ['M182 120 H278'],
    materials: {
      shellFill: '#12151C',
      shellStroke: 'rgba(255,255,255,0.18)',
      gripFill: '#0C0E13',
      accentColor: '#087EFF',
      secondaryAccent: '#F5D400',
      finishLabel: 'Matte Black / Top Lightbar',
    },
    sticks: [
      { id: 'left', cx: 184, cy: 192, radius: 25, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'L3' },
      { id: 'right', cx: 276, cy: 192, radius: 25, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'R3' },
    ],
    dpad: { cx: 132, cy: 138, style: 'cross-segmented' },
    faceButtons: [
      { index: 0, x: 328, y: 160, shape: 'circle', r: 11, label: '✕', ringColor: '#38BDF8' },
      { index: 1, x: 350, y: 138, shape: 'circle', r: 11, label: '○', ringColor: '#F87171' },
      { index: 2, x: 306, y: 138, shape: 'circle', r: 11, label: '□', ringColor: '#F472B6' },
      { index: 3, x: 328, y: 116, shape: 'circle', r: 11, label: '△', ringColor: '#34D399' },
    ],
    systemButtons: [
      { index: 8, x: 164, y: 98, shape: 'pill', w: 12, h: 20, label: 'SHARE', ringColor: '#475569' },
      { index: 9, x: 296, y: 98, shape: 'pill', w: 12, h: 20, label: 'OPTIONS', ringColor: '#475569' },
      { index: 16, x: 230, y: 148, shape: 'circle', r: 11.5, label: 'PS', ringColor: '#087EFF' },
      { index: 17, x: 230, y: 94, shape: 'rect', w: 92, h: 44, label: 'TOUCHPAD', ringColor: '#087EFF' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L1', x: 96, y: 40, w: 82, h: 19 },
      rightBumper: { index: 5, label: 'R1', x: 282, y: 40, w: 82, h: 19 },
      leftTrigger: { index: 6, label: 'L2', analog: true },
      rightTrigger: { index: 7, label: 'R2', analog: true },
    },
    features: {
      touchpad: true,
      lightbar: true,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  ps3: {
    visualId: 'ps3',
    displayName: 'Sony DualShock 3 (PS3)',
    manufacturer: 'Sony Interactive Entertainment',
    family: 'playstation',
    viewBox: '0 0 460 290',
    shellPath:
      'M118 68 C156 65, 304 65, 342 68 C372 74, 396 116, 404 196 C410 236, 384 258, 358 250 C338 242, 326 202, 306 192 C272 182, 188 182, 154 192 C134 202, 122 242, 102 250 C76 258, 50 236, 56 196 C64 116, 88 74, 118 68 Z',
    gripAccentPaths: [],
    detailLines: ['M182 104 H278'],
    materials: {
      shellFill: '#0F1117',
      shellStroke: 'rgba(255,255,255,0.2)',
      gripFill: '#090B0F',
      accentColor: '#F5D400',
      secondaryAccent: '#087EFF',
      finishLabel: 'Classic Satin Black / 4-LED Port',
    },
    sticks: [
      { id: 'left', cx: 184, cy: 192, radius: 25, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'L3' },
      { id: 'right', cx: 276, cy: 192, radius: 25, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'R3' },
    ],
    dpad: { cx: 132, cy: 136, style: 'cross-segmented' },
    faceButtons: [
      { index: 0, x: 328, y: 158, shape: 'circle', r: 11, label: '✕', ringColor: '#38BDF8' },
      { index: 1, x: 350, y: 136, shape: 'circle', r: 11, label: '○', ringColor: '#F87171' },
      { index: 2, x: 306, y: 136, shape: 'circle', r: 11, label: '□', ringColor: '#F472B6' },
      { index: 3, x: 328, y: 114, shape: 'circle', r: 11, label: '△', ringColor: '#34D399' },
    ],
    systemButtons: [
      { index: 8, x: 196, y: 128, shape: 'rect', w: 20, h: 10, label: 'SELECT', ringColor: '#475569' },
      { index: 9, x: 264, y: 128, shape: 'rect', w: 20, h: 10, label: 'START', ringColor: '#475569' },
      { index: 16, x: 230, y: 148, shape: 'circle', r: 12, label: 'PS', ringColor: '#F5D400' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L1', x: 96, y: 42, w: 80, h: 19 },
      rightBumper: { index: 5, label: 'R1', x: 284, y: 42, w: 80, h: 19 },
      leftTrigger: { index: 6, label: 'L2', analog: true },
      rightTrigger: { index: 7, label: 'R2', analog: true },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: true,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  'xbox-series': {
    visualId: 'xbox-series',
    displayName: 'Xbox Series X|S Controller',
    manufacturer: 'Microsoft',
    family: 'xbox',
    viewBox: '0 0 460 290',
    shellPath:
      'M122 64 C162 56, 298 56, 338 64 C378 74, 412 120, 422 188 C428 228, 398 256, 368 248 C342 240, 326 208, 304 200 C268 190, 192 190, 156 200 C134 208, 118 240, 92 248 C62 256, 32 228, 38 188 C48 120, 82 74, 122 64 Z',
    gripAccentPaths: [],
    detailLines: ['M184 72 H276'],
    materials: {
      shellFill: '#12141A',
      shellStroke: 'rgba(255,255,255,0.2)',
      gripFill: '#0D0F14',
      accentColor: '#10B981',
      secondaryAccent: '#F5D400',
      finishLabel: 'Carbon Matte / Hybrid Dish D-Pad',
    },
    sticks: [
      { id: 'left', cx: 134, cy: 134, radius: 26, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
      { id: 'right', cx: 278, cy: 186, radius: 26, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'RS' },
    ],
    dpad: { cx: 182, cy: 186, style: 'disc-hybrid' },
    faceButtons: [
      { index: 0, x: 328, y: 158, shape: 'circle', r: 11.5, label: 'A', ringColor: '#34D399' },
      { index: 1, x: 352, y: 134, shape: 'circle', r: 11.5, label: 'B', ringColor: '#F87171' },
      { index: 2, x: 304, y: 134, shape: 'circle', r: 11.5, label: 'X', ringColor: '#38BDF8' },
      { index: 3, x: 328, y: 110, shape: 'circle', r: 11.5, label: 'Y', ringColor: '#FACC15' },
    ],
    systemButtons: [
      { index: 8, x: 196, y: 126, shape: 'circle', r: 8.5, label: 'VIEW', ringColor: '#475569' },
      { index: 9, x: 264, y: 126, shape: 'circle', r: 8.5, label: 'MENU', ringColor: '#475569' },
      { index: 16, x: 230, y: 98, shape: 'circle', r: 14, label: 'X', ringColor: '#10B981' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'LB', x: 96, y: 40, w: 86, h: 19 },
      rightBumper: { index: 5, label: 'RB', x: 278, y: 40, w: 86, h: 19 },
      leftTrigger: { index: 6, label: 'LT', analog: true },
      rightTrigger: { index: 7, label: 'RT', analog: true },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  'xbox-one': {
    visualId: 'xbox-one',
    displayName: 'Xbox One Wireless Controller',
    manufacturer: 'Microsoft',
    family: 'xbox',
    viewBox: '0 0 460 290',
    shellPath:
      'M118 64 C158 58, 302 58, 342 64 C382 74, 414 122, 424 190 C428 230, 398 256, 368 248 C342 240, 326 208, 304 200 C268 190, 192 190, 156 200 C134 208, 118 240, 92 248 C62 256, 32 230, 36 190 C46 122, 78 74, 118 64 Z',
    gripAccentPaths: [],
    detailLines: [],
    materials: {
      shellFill: '#151820',
      shellStroke: 'rgba(255,255,255,0.18)',
      gripFill: '#101319',
      accentColor: '#10B981',
      secondaryAccent: '#087EFF',
      finishLabel: 'Matte Finish / Classic Cross D-Pad',
    },
    sticks: [
      { id: 'left', cx: 134, cy: 134, radius: 26, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
      { id: 'right', cx: 278, cy: 186, radius: 26, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'RS' },
    ],
    dpad: { cx: 182, cy: 186, style: 'cross-classic' },
    faceButtons: [
      { index: 0, x: 328, y: 158, shape: 'circle', r: 11.5, label: 'A', ringColor: '#34D399' },
      { index: 1, x: 352, y: 134, shape: 'circle', r: 11.5, label: 'B', ringColor: '#F87171' },
      { index: 2, x: 304, y: 134, shape: 'circle', r: 11.5, label: 'X', ringColor: '#38BDF8' },
      { index: 3, x: 328, y: 110, shape: 'circle', r: 11.5, label: 'Y', ringColor: '#FACC15' },
    ],
    systemButtons: [
      { index: 8, x: 196, y: 126, shape: 'circle', r: 8.5, label: 'VIEW', ringColor: '#475569' },
      { index: 9, x: 264, y: 126, shape: 'circle', r: 8.5, label: 'MENU', ringColor: '#475569' },
      { index: 16, x: 230, y: 98, shape: 'circle', r: 14, label: 'X', ringColor: '#10B981' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'LB', x: 96, y: 40, w: 86, h: 19 },
      rightBumper: { index: 5, label: 'RB', x: 278, y: 40, w: 86, h: 19 },
      leftTrigger: { index: 6, label: 'LT', analog: true },
      rightTrigger: { index: 7, label: 'RT', analog: true },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  'xbox-360': {
    visualId: 'xbox-360',
    displayName: 'Xbox 360 Controller',
    manufacturer: 'Microsoft',
    family: 'xbox',
    viewBox: '0 0 460 290',
    shellPath:
      'M124 68 C164 62, 296 62, 336 68 C374 78, 404 128, 412 194 C416 232, 386 254, 358 244 C336 236, 322 204, 298 196 C264 186, 196 186, 162 196 C138 204, 124 236, 102 244 C74 254, 44 232, 48 194 C56 128, 86 78, 124 68 Z',
    gripAccentPaths: [],
    detailLines: [],
    materials: {
      shellFill: '#181B22',
      shellStroke: 'rgba(255,255,255,0.2)',
      gripFill: '#111419',
      accentColor: '#84CC16',
      secondaryAccent: '#F5D400',
      finishLabel: 'Classic 360 / Quadrant Guide Ring',
    },
    sticks: [
      { id: 'left', cx: 136, cy: 134, radius: 25, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
      { id: 'right', cx: 276, cy: 186, radius: 25, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'RS' },
    ],
    dpad: { cx: 184, cy: 186, style: 'disc-hybrid' },
    faceButtons: [
      { index: 0, x: 326, y: 158, shape: 'circle', r: 11, label: 'A', ringColor: '#34D399' },
      { index: 1, x: 348, y: 136, shape: 'circle', r: 11, label: 'B', ringColor: '#F87171' },
      { index: 2, x: 304, y: 136, shape: 'circle', r: 11, label: 'X', ringColor: '#38BDF8' },
      { index: 3, x: 326, y: 114, shape: 'circle', r: 11, label: 'Y', ringColor: '#FACC15' },
    ],
    systemButtons: [
      { index: 8, x: 192, y: 124, shape: 'pill', w: 16, h: 10, label: 'BACK', ringColor: '#475569' },
      { index: 9, x: 268, y: 124, shape: 'pill', w: 16, h: 10, label: 'START', ringColor: '#475569' },
      { index: 16, x: 230, y: 124, shape: 'circle', r: 15, label: '360', ringColor: '#84CC16' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'LB', x: 98, y: 42, w: 82, h: 19 },
      rightBumper: { index: 5, label: 'RB', x: 280, y: 42, w: 82, h: 19 },
      leftTrigger: { index: 6, label: 'LT', analog: true },
      rightTrigger: { index: 7, label: 'RT', analog: true },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: true,
      fnPaddles: false,
      railLed: false,
    },
  },

  'switch-pro': {
    visualId: 'switch-pro',
    displayName: 'Nintendo Switch Pro Controller',
    manufacturer: 'Nintendo',
    family: 'nintendo',
    viewBox: '0 0 460 290',
    shellPath:
      'M126 66 C166 58, 294 58, 334 66 C374 76, 408 124, 418 192 C424 232, 396 254, 368 244 C346 236, 332 204, 308 196 C272 186, 188 186, 152 196 C128 204, 114 236, 92 244 C64 254, 36 232, 42 192 C52 124, 86 76, 126 66 Z',
    gripAccentPaths: [],
    detailLines: ['M180 74 H280'],
    materials: {
      shellFill: '#14171D',
      shellStroke: 'rgba(255,255,255,0.2)',
      gripFill: '#0D0F14',
      accentColor: '#EF4444',
      secondaryAccent: '#087EFF',
      finishLabel: 'Smoked Translucent / Digital ZL/ZR',
    },
    sticks: [
      { id: 'left', cx: 136, cy: 134, radius: 25, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
      { id: 'right', cx: 276, cy: 186, radius: 25, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'RS' },
    ],
    dpad: { cx: 184, cy: 186, style: 'cross-classic' },
    faceButtons: [
      { index: 0, x: 326, y: 158, shape: 'circle', r: 11, label: 'B', ringColor: '#52525B' },
      { index: 1, x: 348, y: 136, shape: 'circle', r: 11, label: 'A', ringColor: '#52525B' },
      { index: 2, x: 304, y: 136, shape: 'circle', r: 11, label: 'Y', ringColor: '#52525B' },
      { index: 3, x: 326, y: 114, shape: 'circle', r: 11, label: 'X', ringColor: '#52525B' },
    ],
    systemButtons: [
      { index: 8, x: 196, y: 106, shape: 'circle', r: 8, label: '-', ringColor: '#475569' },
      { index: 9, x: 264, y: 106, shape: 'circle', r: 8, label: '+', ringColor: '#475569' },
      { index: 16, x: 250, y: 132, shape: 'circle', r: 10, label: 'H', ringColor: '#EF4444' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L', x: 98, y: 42, w: 82, h: 19 },
      rightBumper: { index: 5, label: 'R', x: 280, y: 42, w: 82, h: 19 },
      leftTrigger: { index: 6, label: 'ZL', analog: false },
      rightTrigger: { index: 7, label: 'ZR', analog: false },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: true,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },

  'joycon-l': {
    visualId: 'joycon-l',
    displayName: 'Nintendo Switch Joy-Con (L)',
    manufacturer: 'Nintendo',
    family: 'nintendo',
    viewBox: '0 0 460 290',
    shellPath:
      'M190 42 C164 42, 152 62, 152 90 L152 214 C152 246, 174 260, 214 260 L294 260 L294 42 Z',
    gripAccentPaths: [],
    detailLines: ['M294 42 V260'],
    materials: {
      shellFill: '#0B3B6B',
      shellStroke: '#38BDF8',
      gripFill: '#082B4E',
      accentColor: '#38BDF8',
      secondaryAccent: '#F5D400',
      finishLabel: 'Neon Blue / Left Rail',
    },
    sticks: [
      { id: 'left', cx: 222, cy: 112, radius: 28, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
    ],
    dpad: { cx: 222, cy: 190, style: 'buttons-4' },
    faceButtons: [],
    systemButtons: [
      { index: 8, x: 266, y: 66, shape: 'rect', w: 14, h: 6, label: '-', ringColor: '#64748B' },
      { index: 16, x: 260, y: 234, shape: 'rect', w: 14, h: 14, label: 'CAP', ringColor: '#38BDF8' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L', x: 166, y: 20, w: 68, h: 16 },
      rightBumper: { index: 5, label: 'SL/SR', x: 300, y: 120, w: 14, h: 60 },
      leftTrigger: { index: 6, label: 'ZL', analog: false },
      rightTrigger: null,
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: true,
    },
  },

  'joycon-r': {
    visualId: 'joycon-r',
    displayName: 'Nintendo Switch Joy-Con (R)',
    manufacturer: 'Nintendo',
    family: 'nintendo',
    viewBox: '0 0 460 290',
    shellPath:
      'M166 42 L246 42 C286 42, 308 62, 308 90 L308 214 C308 246, 286 260, 246 260 L166 260 Z',
    gripAccentPaths: [],
    detailLines: ['M166 42 V260'],
    materials: {
      shellFill: '#5B1A22',
      shellStroke: '#F87171',
      gripFill: '#3F1218',
      accentColor: '#F87171',
      secondaryAccent: '#F5D400',
      finishLabel: 'Neon Red / Right Rail',
    },
    sticks: [
      { id: 'right', cx: 238, cy: 186, radius: 28, clickButtonIndex: 11, axisXIndex: 0, axisYIndex: 1, label: 'RS' },
    ],
    dpad: null,
    faceButtons: [
      { index: 0, x: 238, y: 132, shape: 'circle', r: 10.5, label: 'B', ringColor: '#FCA5A5' },
      { index: 1, x: 262, y: 108, shape: 'circle', r: 10.5, label: 'A', ringColor: '#FCA5A5' },
      { index: 2, x: 214, y: 108, shape: 'circle', r: 10.5, label: 'Y', ringColor: '#FCA5A5' },
      { index: 3, x: 238, y: 84, shape: 'circle', r: 10.5, label: 'X', ringColor: '#FCA5A5' },
    ],
    systemButtons: [
      { index: 9, x: 194, y: 66, shape: 'circle', r: 8, label: '+', ringColor: '#64748B' },
      { index: 16, x: 196, y: 234, shape: 'circle', r: 9, label: 'H', ringColor: '#F87171' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'SL/SR', x: 146, y: 120, w: 14, h: 60 },
      rightBumper: { index: 5, label: 'R', x: 226, y: 20, w: 68, h: 16 },
      leftTrigger: null,
      rightTrigger: { index: 7, label: 'ZR', analog: false },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: true,
    },
  },

  'generic-usb': {
    visualId: 'generic-usb',
    displayName: 'USB / HID Gamepad',
    manufacturer: 'Generic HID',
    family: 'generic',
    viewBox: '0 0 460 290',
    shellPath:
      'M114 68 C156 62, 304 62, 346 68 C382 76, 408 124, 416 190 C420 228, 392 252, 364 246 C342 240, 328 210, 306 202 C272 192, 188 192, 154 202 C132 210, 118 240, 96 246 C68 252, 40 228, 44 190 C52 124, 78 76, 114 68 Z',
    gripAccentPaths: [],
    detailLines: ['M180 78 H280'],
    materials: {
      shellFill: '#11141B',
      shellStroke: 'rgba(255,255,255,0.18)',
      gripFill: '#0C0E13',
      accentColor: '#087EFF',
      secondaryAccent: '#F5D400',
      finishLabel: 'Standard HID / DirectInput Layout',
    },
    sticks: [
      { id: 'left', cx: 184, cy: 192, radius: 25, clickButtonIndex: 10, axisXIndex: 0, axisYIndex: 1, label: 'LS' },
      { id: 'right', cx: 276, cy: 192, radius: 25, clickButtonIndex: 11, axisXIndex: 2, axisYIndex: 3, label: 'RS' },
    ],
    dpad: { cx: 132, cy: 138, style: 'cross-classic' },
    faceButtons: [
      { index: 0, x: 328, y: 160, shape: 'circle', r: 11, label: '1', ringColor: '#64748B' },
      { index: 1, x: 350, y: 138, shape: 'circle', r: 11, label: '2', ringColor: '#64748B' },
      { index: 2, x: 306, y: 138, shape: 'circle', r: 11, label: '3', ringColor: '#64748B' },
      { index: 3, x: 328, y: 116, shape: 'circle', r: 11, label: '4', ringColor: '#64748B' },
    ],
    systemButtons: [
      { index: 8, x: 196, y: 126, shape: 'rect', w: 18, h: 10, label: 'SEL', ringColor: '#475569' },
      { index: 9, x: 264, y: 126, shape: 'rect', w: 18, h: 10, label: 'STR', ringColor: '#475569' },
      { index: 16, x: 230, y: 126, shape: 'circle', r: 11, label: 'EVO', ringColor: '#087EFF' },
    ],
    shoulders: {
      leftBumper: { index: 4, label: 'L1', x: 96, y: 42, w: 82, h: 19 },
      rightBumper: { index: 5, label: 'R1', x: 282, y: 42, w: 82, h: 19 },
      leftTrigger: { index: 6, label: 'L2', analog: true },
      rightTrigger: { index: 7, label: 'R2', analog: true },
    },
    features: {
      touchpad: false,
      lightbar: false,
      muteButton: false,
      fourLedBar: false,
      guideRing: false,
      fnPaddles: false,
      railLed: false,
    },
  },
};

export function resolveVisualProfile(params: {
  modelId: string;
  modelName?: string;
  vendorId?: string | null;
  productId?: string | null;
}): ControllerVisualProfile {
  const { modelId, modelName = '', vendorId, productId } = params;
  const pid = productId?.toUpperCase();
  const vid = vendorId?.toUpperCase();
  const lower = modelName.toLowerCase();

  if (pid === '0DF2' || lower.includes('dualsense edge')) {
    return CONTROLLER_VISUAL_REGISTRY['ps5-edge'];
  }
  if ((vid === '057E' && pid === '2006') || lower.includes('joy-con (l)')) {
    return CONTROLLER_VISUAL_REGISTRY['joycon-l'];
  }
  if ((vid === '057E' && pid === '2007') || lower.includes('joy-con (r)')) {
    return CONTROLLER_VISUAL_REGISTRY['joycon-r'];
  }
  if (modelId in CONTROLLER_VISUAL_REGISTRY) {
    return CONTROLLER_VISUAL_REGISTRY[modelId as VisualControllerModelId];
  }
  return CONTROLLER_VISUAL_REGISTRY['generic-usb'];
}
