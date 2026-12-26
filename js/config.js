export const PITCH = {
  WIDTH: 840,
  HEIGHT: 440,
  PADDING: 40,
  GOAL_HEIGHT: 120,
  CENTER_CIRCLE_RADIUS: 60
};

export const PHYSICS = {
  FRICTION: 0.94,
  BALL_FRICTION: 0.980,
  WALL_BOUNCE: 0.78
};

export const MATCH = {
  HALF_DURATION: 7 * 60
};

export const FORMATIONS = {
  '1-2-1': [
    { role: 'GK',  rx: 0.04, ry: 0.50 },
    { role: 'DEF', rx: 0.24, ry: 0.26 },
    { role: 'DEF', rx: 0.24, ry: 0.74 },
    { role: 'FWD', rx: 0.42, ry: 0.50 }
  ],
  '2-1-1': [
    { role: 'DEF', rx: 0.13, ry: 0.32 },
    { role: 'DEF', rx: 0.13, ry: 0.68 },
    { role: 'MID', rx: 0.29, ry: 0.50 },
    { role: 'FWD', rx: 0.43, ry: 0.50 }
  ],
  '2-2': [
    { role: 'DEF', rx: 0.17, ry: 0.28 },
    { role: 'DEF', rx: 0.17, ry: 0.72 },
    { role: 'FWD', rx: 0.37, ry: 0.28 },
    { role: 'FWD', rx: 0.37, ry: 0.72 }
  ],
  '1-2-2': [
    { role: 'DEF', rx: 0.18, ry: 0.50 },
    { role: 'MID', rx: 0.36, ry: 0.24 },
    { role: 'MID', rx: 0.36, ry: 0.76 },
    { role: 'FWD', rx: 0.48, ry: 0.35 }
  ]
};
