import { PITCH, PHYSICS } from './config.js';

export function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}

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
  }
}

export function resolveCollision(d1, d2) {
  const dx = d2.x - d1.x;
  const dy = d2.y - d1.y;
  const dist = Math.hypot(dx, dy);
  const minDist = d1.radius + d2.radius;

  if (dist < minDist && dist > 0) {
    const overlap = (minDist - dist) / 2;
    const nx = dx / dist;
    const ny = dy / dist;

    d1.x -= nx * overlap;
    d1.y -= ny * overlap;
    d2.x += nx * overlap;
    d2.y += ny * overlap;

    const kx = d1.vx - d2.vx;
    const ky = d1.vy - d2.vy;
    const p = 2 * (nx * kx + ny * ky) / (d1.mass + d2.mass);

    d1.vx -= p * d2.mass * nx;
    d1.vy -= p * d2.mass * ny;
    d2.vx += p * d1.mass * nx;
    d2.vy += p * d1.mass * ny;

    return { collided: true, nx, ny };
  }
  return { collided: false, nx: 0, ny: 0 };
}

export function checkBoundaries(ball, players, redSide = 'left') {
  const left = PITCH.PADDING;
  const right = PITCH.WIDTH - PITCH.PADDING;
  const top = PITCH.PADDING;
  const bottom = PITCH.HEIGHT - PITCH.PADDING;
  const goalTop = PITCH.HEIGHT / 2 - PITCH.GOAL_HEIGHT / 2;
  const goalBottom = PITCH.HEIGHT / 2 + PITCH.GOAL_HEIGHT / 2;

  if (ball.y - ball.radius < top) { ball.y = top + ball.radius; ball.vy *= -PHYSICS.WALL_BOUNCE; }
  if (ball.y + ball.radius > bottom) { ball.y = bottom - ball.radius; ball.vy *= -PHYSICS.WALL_BOUNCE; }

  // Levá branková čára (gól dostává tým, který brání levou branku)
  const inLeftGoalY = ball.y > goalTop && ball.y < goalBottom;
  if (inLeftGoalY) {
    if (ball.x < left) {
      if (ball.y - ball.radius < goalTop) { ball.y = goalTop + ball.radius; ball.vy *= -0.5; }
      if (ball.y + ball.radius > goalBottom) { ball.y = goalBottom - ball.radius; ball.vy *= -0.5; }
    }
    if (ball.x + ball.radius < left) {
      return redSide === 'left' ? 'blue' : 'red';
    }
  } else if (ball.x - ball.radius < left) {
    ball.x = left + ball.radius;
    ball.vx *= -PHYSICS.WALL_BOUNCE;
  }

  // Pravá branková čára (gól dostává tým, který brání pravou branku)
  const inRightGoalY = ball.y > goalTop && ball.y < goalBottom;
  if (inRightGoalY) {
    if (ball.x > right) {
      if (ball.y - ball.radius < goalTop) { ball.y = goalTop + ball.radius; ball.vy *= -0.5; }
      if (ball.y + ball.radius > goalBottom) { ball.y = goalBottom - ball.radius; ball.vy *= -0.5; }
    }
    if (ball.x - ball.radius > right) {
      return redSide === 'right' ? 'blue' : 'red';
    }
  } else if (ball.x + ball.radius > right) {
    ball.x = right - ball.radius;
    ball.vx *= -PHYSICS.WALL_BOUNCE;
  }

  players.forEach(p => {
    if (p.x < p.radius) { p.x = p.radius; p.vx *= -0.5; }
    if (p.x > PITCH.WIDTH - p.radius) { p.x = PITCH.WIDTH - p.radius; p.vx *= -0.5; }
    if (p.y < p.radius) { p.y = p.radius; p.vy *= -0.5; }
    if (p.y > PITCH.HEIGHT - p.radius) { p.y = PITCH.HEIGHT - p.radius; p.vy *= -0.5; }
  });

  return null;
}