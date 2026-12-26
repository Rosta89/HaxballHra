import { PITCH } from './config.js';

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.passVisual = null;
  }

  setPassVisual(visual) {
    if (visual) this.passVisual = visual;
  }

  drawPitch() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, PITCH.WIDTH, PITCH.HEIGHT);

    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.PADDING, PITCH.PADDING, PITCH.WIDTH - PITCH.PADDING * 2, PITCH.HEIGHT - PITCH.PADDING * 2);

    ctx.beginPath();
    ctx.moveTo(PITCH.WIDTH / 2, PITCH.PADDING);
    ctx.lineTo(PITCH.WIDTH / 2, PITCH.HEIGHT - PITCH.PADDING);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(PITCH.WIDTH / 2, PITCH.HEIGHT / 2, 60, 0, Math.PI * 2);
    ctx.stroke();

    const goalTop = PITCH.HEIGHT / 2 - PITCH.GOAL_HEIGHT / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(PITCH.PADDING - 25, goalTop, 25, PITCH.GOAL_HEIGHT);
    ctx.fillRect(PITCH.WIDTH - PITCH.PADDING, goalTop, 25, PITCH.GOAL_HEIGHT);
    ctx.strokeRect(PITCH.PADDING - 25, goalTop, 25, PITCH.GOAL_HEIGHT);
    ctx.strokeRect(PITCH.WIDTH - PITCH.PADDING, goalTop, 25, PITCH.GOAL_HEIGHT);

    if (this.passVisual && this.passVisual.timer > 0) {
      ctx.beginPath();
      ctx.setLineDash([5, 5]);
      if (this.passVisual.type === 'direct') {
        ctx.moveTo(this.passVisual.x1, this.passVisual.y1);
        ctx.lineTo(this.passVisual.x2, this.passVisual.y2);
        ctx.strokeStyle = 'rgba(255, 235, 59, 0.85)';
      } else if (this.passVisual.type === 'wall') {
        ctx.moveTo(this.passVisual.x1, this.passVisual.y1);
        ctx.lineTo(this.passVisual.bx, this.passVisual.by);
        ctx.lineTo(this.passVisual.x2, this.passVisual.y2);
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.9)';
      }
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      this.passVisual.timer--;
    }
  }

  drawPlayer(player) {
    const ctx = this.ctx;

    // Tělo hráče v barvách týmu
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fillStyle = player.teamColors.primary;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = player.teamColors.secondary;
    ctx.stroke();
    ctx.closePath();

    // Bílý obrys při nápřahu
    if (player.isChargingKick) {
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.closePath();
    }

    // Označení role uvnitř kolečka (GK / C)
    ctx.fillStyle = player.teamColors.text;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const badge = player.role === 'GK' ? 'GK' : (player.roleTag || '');
    if (badge) ctx.fillText(badge, player.x, player.y);

    // Přezdívka hráče pod kolečkem
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillText(player.name, player.x + 1, player.y + player.radius + 10);
    ctx.fillStyle = '#fff';
    ctx.fillText(player.name, player.x, player.y + player.radius + 9);
  }

  drawBall(ball) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.closePath();
  }

  render(players, ball) {
    this.drawPitch();
    players.forEach(p => this.drawPlayer(p));
    this.drawBall(ball);
  }
}
