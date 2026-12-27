export const GAME_VERSION = '1.1.1';
export const PITCH = {
  WIDTH: 960,
  HEIGHT: 480,
  PADDING: 40,          // Výběh mimo lajny (v Haxballu se hráči mohou pohybovat i za čárou)
  GOAL_HEIGHT: 128,     // Big Easy branka (160 * 0.8 = 128 px)
  GOAL_DEPTH: 32,       // Hloubka sítě branky
  POST_RADIUS: 6.5,     // Fyzický poloměr tyček v bráně (Big Easy goalpost radius = 8 * 0.8)
  CENTER_CIRCLE_RADIUS: 56 // Big Easy středový kruh (70 * 0.8)
};

export const PHYSICS = {
  FRICTION: 0.945,          // Haxball player damping (~0.96 při 60 FPS)
  BALL_FRICTION: 0.988,     // Haxball ball damping (0.99 – míč plynule klouže)
  WALL_BOUNCE: 0.82,        // Odraz míče od mantinelů (bCoeff = 0.82)
  PLAYER_BALL_BOUNCE: 0.22, // JEMNÝ odraz míče od hráče (Haxball bCoeff ~ 0.25 -> míč neodskakuje od nohy!)
  PLAYER_PLAYER_BOUNCE: 0.45, // Přetlačování hráčů tělem
  POST_BOUNCE: 0.50         // Big Easy tyčky (bCoeff = 0.5)
};

export const MATCH = {
  HALF_DURATION: 210 // 3:30 na poločas -> celkem 7:00
};

export const FORMATIONS = {
  '1-2-1': [
    { role: 'GK',  rx: 0.04, ry: 0.50 },
    { role: 'DEF', rx: 0.26, ry: 0.26 },
    { role: 'DEF', rx: 0.26, ry: 0.74 },
    { role: 'FWD', rx: 0.56, ry: 0.50 }
  ],
  '2-1-1': [
    { role: 'GK',  rx: 0.04, ry: 0.50 },
    { role: 'DEF', rx: 0.22, ry: 0.30 },
    { role: 'MID', rx: 0.42, ry: 0.70 },
    { role: 'FWD', rx: 0.62, ry: 0.45 }
  ],
  '2-2': [
    { role: 'DEF', rx: 0.20, ry: 0.28 },
    { role: 'DEF', rx: 0.20, ry: 0.72 },
    { role: 'FWD', rx: 0.55, ry: 0.28 },
    { role: 'FWD', rx: 0.55, ry: 0.72 }
  ]
};