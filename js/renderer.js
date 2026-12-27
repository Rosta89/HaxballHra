import { PITCH } from './config.js';
import { getGoalposts } from './physics.js';

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
  }

  setPassVisual() {
    // Čáry přihrávek a narážeček jsou vypnuté pro čistý Haxball vzhled
  }

  drawPitch() {
    const ctx = this.ctx;
    const { WIDTH, HEIGHT, PADDING, GOAL_HEIGHT, GOAL_DEPTH, CENTER_CIRCLE_RADIUS } = PITCH;

    // 1. Vnější tmavší výběh stadionu Big Easy (prostor za mantinely)
    ctx.fillStyle = '#557046';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 2. Vnitřní zelená hrací plocha Big Easy s pruhy
    const playW = WIDTH - PADDING * 2;
    const playH = HEIGHT - PADDING * 2;
    ctx.fillStyle = '#688a55';
    ctx.fillRect(PADDING, PADDING, playW, playH);

    const stripeCount = 8;
    const stripeW = playW / stripeCount;
    ctx.fillStyle = '#73965e';
    for (let i = 0; i < stripeCount; i += 2) {
      ctx.fillRect(PADDING + i * stripeW, PADDING, stripeW, playH);
    }

    // 3. Síť branek (za brankovou čárou)
    const goalTop = HEIGHT / 2 - GOAL_HEIGHT / 2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(PADDING - GOAL_DEPTH, goalTop, GOAL_DEPTH, GOAL_HEIGHT);
    ctx.fillRect(WIDTH - PADDING, goalTop, GOAL_DEPTH, GOAL_HEIGHT);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PADDING - GOAL_DEPTH, goalTop, GOAL_DEPTH, GOAL_HEIGHT);
    ctx.strokeRect(WIDTH - PADDING, goalTop, GOAL_DEPTH, GOAL_HEIGHT);

    // 4. Bílé čáry hřiště, půlící čára a středový kruh Big Easy
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PADDING, PADDING, playW, playH);

    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, PADDING);
    ctx.lineTo(WIDTH / 2, HEIGHT - PADDING);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, CENTER_CIRCLE_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // 5. Fyzické kruhové tyčky brány (typické pro Haxball)
    const posts = getGoalposts();
    posts.forEach((post, idx) => {
      ctx.beginPath();
      ctx.arc(post.x, post.y, post.radius, 0, Math.PI * 2);
      ctx.fillStyle = idx < 2 ? '#ffcccc' : '#cce0ff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#000000';
      ctx.stroke();
    });
  }

  drawDisc(disc, isPlayer = false) {
    const ctx = this.ctx;

    ctx.beginPath();
    ctx.arc(disc.x, disc.y, disc.radius, 0, Math.PI * 2);
    ctx.fillStyle = disc.color;
    ctx.fill();

    if (isPlayer && disc.isChargingKick) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
    } else {
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#000000';
    }
    ctx.stroke();

    if (isPlayer && disc.role) {
      ctx.fillStyle = disc.teamColors?.text || '#ffffff';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(disc.role, disc.x, disc.y);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.font = 'bold 11px Arial';
      ctx.fillText(disc.name, disc.x, disc.y + disc.radius + 12);
    }
  }

  render(players, ball) {
    this.ctx.clearRect(0, 0, PITCH.WIDTH, PITCH.HEIGHT);
    this.drawPitch();
    players.forEach(p => this.drawDisc(p, true));
    this.drawDisc(ball, false);
  }
}
