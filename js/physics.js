import { PITCH, PHYSICS } from './config.js';

export class Disc {
  constructor(x, y, radius, mass, color) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = radius;
    this.mass = mass;
    this.color = color;
  }

  update(friction) {
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= friction;
    this.vy *= friction;

    if (Math.hypot(this.vx, this.vy) < 0.02) {
      this.vx = 0;
      this.vy = 0;
    }
  }
}

export function getGoalposts() {
  const leftLineX = PITCH.PADDING;
  const rightLineX = PITCH.WIDTH - PITCH.PADDING;
  const topPostY = PITCH.HEIGHT / 2 - PITCH.GOAL_HEIGHT / 2;
  const bottomPostY = PITCH.HEIGHT / 2 + PITCH.GOAL_HEIGHT / 2;

  return [
    { x: leftLineX, y: topPostY, radius: PITCH.POST_RADIUS },
    { x: leftLineX, y: bottomPostY, radius: PITCH.POST_RADIUS },
    { x: rightLineX, y: topPostY, radius: PITCH.POST_RADIUS },
    { x: rightLineX, y: bottomPostY, radius: PITCH.POST_RADIUS }
  ];
}

// Kolize pohyblivého disku (míč nebo hráč) s pevnou tyčkou (invMass = 0)
export function resolveStaticPostCollision(disc, post, restitution, isPlayer = false) {
  const dx = disc.x - post.x;
  const dy = disc.y - post.y;
  const dist = Math.hypot(dx, dy);
  const minDist = disc.radius + post.radius;

  if (dist < minDist && dist > 0) {
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist + (isPlayer ? 0.5 : 0);

    disc.x += nx * overlap;
    disc.y += ny * overlap;

    const velAlongNormal = disc.vx * nx + disc.vy * ny;
    if (velAlongNormal < 0) {
      const impulse = -(1 + restitution) * velAlongNormal;
      disc.vx += impulse * nx;
      disc.vy += impulse * ny;
    }

    // Silný tečný skluz pro hráče – zabrání zaseknutí i při trvalém držení směru do tyčky
    if (isPlayer) {
      const tx = -ny;
      const ty = nx;
      const velAlongTangent = disc.vx * tx + disc.vy * ty;
      const slideSign = Math.abs(velAlongTangent) > 0.05
        ? Math.sign(velAlongTangent)
        : (disc.y < post.y ? -1 : 1);
      disc.vx += tx * slideSign * 2.2;
      disc.vy += ty * slideSign * 2.2;
    }

    return true;
  }
  return false;
}



// Haxball kolize dvou pohyblivých disků (hráč-míč má nízký odskok, hráč-hráč přetlačování)
export function resolveCollision(d1, d2, restitution = PHYSICS.PLAYER_PLAYER_BOUNCE) {
  const dx = d2.x - d1.x;
  const dy = d2.y - d1.y;
  const dist = Math.hypot(dx, dy);
  const minDist = d1.radius + d2.radius;

  if (dist < minDist && dist > 0) {
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;

    const invMass1 = 1 / d1.mass;
    const invMass2 = 1 / d2.mass;
    const invMassSum = invMass1 + invMass2;

    // Rozdělení pozic podle převrácené hmotnosti (jako v Haxballu)
    d1.x -= nx * (overlap * (invMass1 / invMassSum));
    d1.y -= ny * (overlap * (invMass1 / invMassSum));
    d2.x += nx * (overlap * (invMass2 / invMassSum));
    d2.y += ny * (overlap * (invMass2 / invMassSum));

    const rvx = d2.vx - d1.vx;
    const rvy = d2.vy - d1.vy;
    const velAlongNormal = rvx * nx + rvy * ny;

    if (velAlongNormal > 0) return { collided: true, impulse: 0 };

    const j = -(1 + restitution) * velAlongNormal / invMassSum;

    d1.vx -= j * invMass1 * nx;
    d1.vy -= j * invMass1 * ny;
    d2.vx += j * invMass2 * nx;
    d2.vy += j * invMass2 * ny;

    return { collided: true, impulse: j };
  }
  return { collided: false, impulse: 0 };
}

export function checkBoundaries(ball, players, redSide = 'left') {
  const posts = getGoalposts();

  // 1. Kolize míče a všech hráčů s pevnými tyčkami brány
  posts.forEach(post => {
    resolveStaticPostCollision(ball, post, PHYSICS.POST_BOUNCE, false);
    players.forEach(p => {
      resolveStaticPostCollision(p, post, 0.15, true);
    });
  });

  // 2. Pohyb hráčů (v Big Easy mohou hráči vyjet až k vnějšímu okraji stadionu i za branku)
  players.forEach(p => {
    const minX = 12 + p.radius;
    const maxX = PITCH.WIDTH - 12 - p.radius;
    const minY = 12 + p.radius;
    const maxY = PITCH.HEIGHT - 12 - p.radius;

    if (p.x < minX) { p.x = minX; p.vx = 0; }
    if (p.x > maxX) { p.x = maxX; p.vx = 0; }
    if (p.y < minY) { p.y = minY; p.vy = 0; }
    if (p.y > maxY) { p.y = maxY; p.vy = 0; }
  });

  // 3. Mantinely pro míč a detekce gólu (v Haxballu musí míč přejít čáru celým objemem)
  const leftLineX = PITCH.PADDING;
  const rightLineX = PITCH.WIDTH - PITCH.PADDING;
  const topLineY = PITCH.PADDING;
  const bottomLineY = PITCH.HEIGHT - PITCH.PADDING;

  if (ball.y - ball.radius < topLineY) {
    ball.y = topLineY + ball.radius;
    ball.vy = Math.abs(ball.vy) * PHYSICS.WALL_BOUNCE;
  }
  if (ball.y + ball.radius > bottomLineY) {
    ball.y = bottomLineY - ball.radius;
    ball.vy = -Math.abs(ball.vy) * PHYSICS.WALL_BOUNCE;
  }

  const goalTop = PITCH.HEIGHT / 2 - PITCH.GOAL_HEIGHT / 2;
  const goalBottom = PITCH.HEIGHT / 2 + PITCH.GOAL_HEIGHT / 2;
  const inGoalY = (ball.y > goalTop + 2 && ball.y < goalBottom - 2);

  // Levá branková čára (celý míč za čárou: ball.x + ball.radius < leftLineX)
  if (ball.x - ball.radius < leftLineX) {
    if (inGoalY) {
      if (ball.x + ball.radius < leftLineX) {
        return redSide === 'left' ? 'blue' : 'red';
      }
    } else {
      ball.x = leftLineX + ball.radius;
      ball.vx = Math.abs(ball.vx) * PHYSICS.WALL_BOUNCE;
    }
  }

  // Pravá branková čára (celý míč za čárou: ball.x - ball.radius > rightLineX)
  if (ball.x + ball.radius > rightLineX) {
    if (inGoalY) {
      if (ball.x - ball.radius > rightLineX) {
        return redSide === 'left' ? 'red' : 'blue';
      }
    } else {
      ball.x = rightLineX - ball.radius;
      ball.vx = -Math.abs(ball.vx) * PHYSICS.WALL_BOUNCE;
    }
  }

  return null;
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}
