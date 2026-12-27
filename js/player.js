import { PITCH } from './config.js';
import { Disc, distToSegment, getGoalposts } from './physics.js';

export class Player extends Disc {
  constructor(x, y, team, role, homeX, homeY, playerData, teamColors) {
    const mass = 1.7 + (playerData.stats.general.strength / 100) * 0.7;
    super(x, y, 15, mass, teamColors.primary);
    this.powerShotWindow = 0;
    this.powerShotPlan = null;
    this.team = team;
    this.side = team === 'red' ? 'left' : 'right';
    this.role = role;
    this.homeX = homeX;
    this.homeY = homeY;

    this.name = playerData.name;
    this.roleTag = playerData.roleTag;
    this.stats = playerData.stats;
    this.teamColors = teamColors;
    this.stamina = 100;

    this.baseSpeed = 0.145 + (this.stats.defense.positioning / 100) * 0.035;
    this.kickCooldown = 0;
    this.decisionTimer = 0;
    this.cachedAction = null;
    this.isChargingKick = false;
    this.kickFlashTimer = 0;

    this.incomingPassTimer = 0;
    this.passReactionDelay = 0;
  }

  replacePlayerData(newPlayerData, newStamina = 100) {
    this.name = newPlayerData.name;
    this.powerShotWindow = 0;
    this.powerShotPlan = null;
    this.roleTag = newPlayerData.roleTag;
    this.stats = newPlayerData.stats;
    this.mass = 1.7 + (newPlayerData.stats.general.strength / 100) * 0.7;
    this.stamina = newStamina;
    this.baseSpeed = 0.145 + (newPlayerData.stats.defense.positioning / 100) * 0.035;
    this.cachedAction = null;
    this.incomingPassTimer = 0;
    this.passReactionDelay = 0;
    this.isChargingKick = false;
    this.kickFlashTimer = 0;
  }

  notifyIncomingPass() {
    const decisionStat = this.stats.general.decision;
    this.passReactionDelay = Math.max(3, Math.round((100 - decisionStat) * 0.8));
    this.incomingPassTimer = 95;
  }

  getAttackDir() {
    return this.side === 'left' ? 1 : -1;
  }

  getEnemyGoalX() {
    return this.side === 'left' ? PITCH.WIDTH - PITCH.PADDING : PITCH.PADDING;
  }

  getOwnGoalX() {
    return this.side === 'left' ? PITCH.PADDING : PITCH.WIDTH - PITCH.PADDING;
  }

  isInsideOwnPenaltyBox() {
    const ownGoalX = this.getOwnGoalX();
    const centerY = PITCH.HEIGHT / 2;
    const distFromGoalLine = Math.abs(this.x - ownGoalX);
    const distFromGoalCenterY = Math.abs(this.y - centerY);

    return distFromGoalLine <= 115 && distFromGoalCenterY <= 105;
  }


  isPathClear(x1, y1, x2, y2, opponents, clearance = 28) {
    return opponents.every(opp => distToSegment(opp.x, opp.y, x1, y1, x2, y2) >= clearance);
  }

  getPressureLevel(ball, opponents) {
    let pressure = 0;
    for (const opp of opponents) {
      const d = Math.hypot(opp.x - ball.x, opp.y - ball.y);
      if (d < 75) pressure += (75 - d) / 75;
    }
    return pressure;
  }

  calculateWallBouncePass(ball, targetX, targetY, opponents) {
    const topWall = PITCH.PADDING + ball.radius;
    const bottomWall = PITCH.HEIGHT - PITCH.PADDING - ball.radius;
    const candidates = [];

    const mirrorTopY = topWall - (targetY - topWall);
    const denomTop = mirrorTopY - ball.y;
    if (Math.abs(denomTop) > 1) {
      const tTop = (topWall - ball.y) / denomTop;
      if (tTop > 0.08 && tTop < 0.92) {
        const bounceX = ball.x + tTop * (targetX - ball.x);
        if (bounceX > PITCH.PADDING + 14 && bounceX < PITCH.WIDTH - PITCH.PADDING - 14) {
          if (this.isPathClear(ball.x, ball.y, bounceX, topWall, opponents, 22) &&
              this.isPathClear(bounceX, topWall, targetX, targetY, opponents, 22)) {
            const totalDist = Math.hypot(bounceX - ball.x, topWall - ball.y) +
                              Math.hypot(targetX - bounceX, targetY - topWall);
            candidates.push({ aimX: bounceX, aimY: topWall, bounceX, bounceY: topWall, totalDist });
          }
        }
      }
    }

    const mirrorBottomY = bottomWall + (bottomWall - targetY);
    const denomBottom = mirrorBottomY - ball.y;
    if (Math.abs(denomBottom) > 1) {
      const tBottom = (bottomWall - ball.y) / denomBottom;
      if (tBottom > 0.08 && tBottom < 0.92) {
        const bounceX = ball.x + tBottom * (targetX - ball.x);
        if (bounceX > PITCH.PADDING + 14 && bounceX < PITCH.WIDTH - PITCH.PADDING - 14) {
          if (this.isPathClear(ball.x, ball.y, bounceX, bottomWall, opponents, 22) &&
              this.isPathClear(bounceX, bottomWall, targetX, targetY, opponents, 22)) {
            const totalDist = Math.hypot(bounceX - ball.x, bottomWall - ball.y) +
                              Math.hypot(targetX - bounceX, targetY - bottomWall);
            candidates.push({ aimX: bounceX, aimY: bottomWall, bounceX, bounceY: bottomWall, totalDist });
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.totalDist - b.totalDist);
    return candidates[0];
  }

  isDirectionTowardsOwnGoal(ball, nx, ny) {
    const ownGoalX = this.getOwnGoalX();
    const dir = this.getAttackDir();

    if (nx * dir < -0.15) {
      const t = (ownGoalX - ball.x) / nx;
      if (t > 0 && t < 350) {
        const hitY = ball.y + ny * t;
        const centerY = PITCH.HEIGHT / 2;
        const safeMargin = PITCH.GOAL_HEIGHT / 2 + 45;
        if (Math.abs(hitY - centerY) < safeMargin) {
          return true;
        }
      }
    }
    return false;
  }

    decideKickoffAction(ball, teammates) {
    const dir = this.getAttackDir();
    // Vybere spoluhráče nejhlouběji na vlastní polovině (brankáře nebo obránce)
    const backMates = teammates
      .filter(m => m !== this && (m.x - ball.x) * dir < -40)
      .sort((a, b) => ((a.x - ball.x) * dir) - ((b.x - ball.x) * dir));

    const targetMate = backMates[0] || teammates.find(m => m !== this);
    const targetX = targetMate ? targetMate.x : ball.x - 160 * dir;
    const targetY = targetMate ? targetMate.y : PITCH.HEIGHT / 2 + 40;

    return {
      type: 'pass',
      x: targetX,
      y: targetY,
      targetMate,
      force: 4.5,
      shouldKick: true
    };
  }

  isActingAsGK(ball, teammates, opponents, teamSettings) {
    if (this.role === 'GK') return true;

    const hasGK = teammates.some(t => t.role === 'GK');
    if (hasGK) return false;

    if (this.role !== 'DEF' && this.role !== 'MID') return false;

    const { tactic } = teamSettings;
    const dir = this.getAttackDir();
    const ownGoalX = this.getOwnGoalX();
    const centerX = PITCH.WIDTH / 2;
    const playWidth = PITCH.WIDTH - PITCH.PADDING * 2;
    const ballProgress = Math.max(0, Math.min(1, ((ball.x - ownGoalX) * dir) / playWidth));
    const ballOnOwnHalf = ((ball.x - centerX) * dir) <= 0;

    const minTeamDist = Math.min(...teammates.map(t => Math.hypot(ball.x - t.x, ball.y - t.y)));
    const minOppDist = Math.min(...opponents.map(o => Math.hypot(ball.x - o.x, ball.y - o.y)));
    const teamHasBall = minTeamDist <= minOppDist + 15;

    const shouldDropToGoal =
      (tactic === 'defensive' && ballOnOwnHalf) ||
      (tactic === 'balanced' && (ballProgress < 0.42 || (ballOnOwnHalf && !teamHasBall)));

    if (!shouldDropToGoal) return false;

    const dms = teammates.filter(t => t.role === 'DEF' || t.role === 'MID');
    if (dms.length === 0) return false;

    const emergencyGK = dms.reduce((furthest, curr) => {
      const dCurr = Math.hypot(curr.x - ball.x, curr.y - ball.y);
      const dFurthest = Math.hypot(furthest.x - ball.x, furthest.y - ball.y);
      return dCurr > dFurthest ? curr : furthest;
    });

    return emergencyGK === this;
  }

  decideAction(ball, teammates, opponents, teamSettings, isKickoff) {
    if (isKickoff) {
      return this.decideKickoffAction(ball, teammates);
    }

    const { playStyle } = teamSettings;
    const { general, attack } = this.stats;
    const enemyGoalX = this.getEnemyGoalX();
    const ownGoalX = this.getOwnGoalX();
    const enemyGoalY = PITCH.HEIGHT / 2;
    const distToGoal = Math.hypot(enemyGoalX - ball.x, enemyGoalY - ball.y);
    const dir = this.getAttackDir();
    
    const pressure = this.getPressureLevel(ball, opponents);
    const actingGK = this.isActingAsGK(ball, teammates, opponents, teamSettings);

    // --- HAXBALL WALL POWERSHOT (rychlý double-kick o mantinel) ---
    const topWallY = PITCH.PADDING + ball.radius;
    const bottomWallY = PITCH.HEIGHT - PITCH.PADDING - ball.radius;
    const distTopWall = ball.y - topWallY;
    const distBottomWall = bottomWallY - ball.y;
    const nearWallDist = Math.min(distTopWall, distBottomWall);
   const shootPower = 4.6 + (attack.shootingPower / 100) * 1.4;
    const passSkillBonus = ((attack.passingAccuracy + general.decision) / 2 - 75) * 0.8;
    const clearShot = this.isPathClear(ball.x, ball.y, enemyGoalX, enemyGoalY, opponents, 24);
    const distFromOwnGoal = Math.abs(ball.x - ownGoalX);

    // Zvládnou jen technicky a rychlostně zdatní hráči (ROZ rychlost + KLI + STŘ přesnost)
    const techSkill = (general.decisionSpeed + attack.dribbling + attack.shootingAccuracy) / 3;

    if (!actingGK && nearWallDist < 44 && techSkill >= 76 && this.powerShotWindow === 0) {
      const targetWallY = distTopWall < distBottomWall ? topWallY : bottomWallY;
      const attemptChance = ((techSkill - 74) / 25) * 0.48;

      if (Math.random() < attemptChance) {
        const canShootGoal = distToGoal < 360 && clearShot;
        const aimX = canShootGoal ? enemyGoalX : (ownGoalX + Math.max(220, distFromOwnGoal + 170) * dir);
        const aimY = canShootGoal
          ? (enemyGoalY + (Math.random() - 0.5) * (PITCH.GOAL_HEIGHT - 26))
          : (targetWallY === topWallY ? topWallY + 28 : bottomWallY - 28);

        return {
          type: canShootGoal ? 'shoot' : 'clear',
          isWallPowerShotSetup: true,
          wallX: ball.x + 12 * dir,
          wallY: targetWallY,
          x: aimX,
          y: aimY,
          force: canShootGoal ? (shootPower * 1.45) : 7.6,
          shouldKick: true
        };
      }
    }

    if (actingGK) {
      // Brankář odkopává vždy do bližšího rohu na stejné straně hřiště (nikdy přes bránu)
      const isTopHalf = ball.y < PITCH.HEIGHT / 2;
      const safeCornerY = isTopHalf ? PITCH.PADDING + 24 : PITCH.HEIGHT - PITCH.PADDING - 24;
      const clearTargetX = ownGoalX + 260 * dir;
      return {
        type: 'clear',
        x: clearTargetX,
        y: safeCornerY,
        force: 5.4,
        shouldKick: true
      };
    }
    

  

    let shootScore = 0;
    if (distToGoal < 330 && clearShot) {
      shootScore = (330 - distToGoal) * 0.42 + 65;
      if (playStyle === 'direct') shootScore += 45;
      if (pressure > 0.7) shootScore -= 35;
    }

    let bestPass = null;
    let bestPassScore = -999;

    for (let mate of teammates) {
      if (mate === this) continue;

      const distToMate = Math.hypot(mate.x - ball.x, mate.y - ball.y);
      if (distToMate < 45 || distToMate > 500) continue;

      const mateDistToGoal = Math.hypot(enemyGoalX - mate.x, enemyGoalY - mate.y);
      const progress = distToGoal - mateDistToGoal;
      const minOppDist = Math.min(...opponents.map(opp => Math.hypot(opp.x - mate.x, opp.y - mate.y)));

      const mateIsActingGK = mate.isActingAsGK(ball, teammates, opponents, teamSettings);
      if (mateIsActingGK && (distFromOwnGoal < 220 || pressure < 0.35 || minOppDist < 110)) continue;

      const passError = (100 - attack.passingAccuracy) * 0.16 * (Math.random() - 0.5);
      const leadX = mate.x + mate.vx * 8 + passError;
      const leadY = mate.y + mate.vy * 8 + passError;

      const directClear = this.isPathClear(ball.x, ball.y, leadX, leadY, opponents, 28);

      if (directClear) {
        const progressWeight = pressure > 0.4 ? 0.15 : 0.45;
        const safetyBonus = (pressure > 0.4 && progress < 0 && minOppDist > 75) ? 55 : 0;

        let score = progress * progressWeight + minOppDist * 0.65 + passSkillBonus + safetyBonus;
        if (playStyle === 'tiki-taka') score += 30;

        if (score > bestPassScore) {
          bestPassScore = score;
          bestPass = {
            type: 'pass',
            x: leadX,
            y: leadY,
            targetMate: mate,
            force: Math.min(5.4, Math.max(3.6, distToMate * 0.023))
          };
        }
      }

      const canTryWallPass = !mateIsActingGK &&
        general.decisionAccuracy >= 68 &&
        (playStyle === 'tiki-taka' || !directClear);

      if (canTryWallPass) {
        const wallBounce = this.calculateWallBouncePass(ball, leadX, leadY, opponents);
        if (wallBounce && wallBounce.totalDist <= 590) {
          const wallTacticalBonus = !directClear ? 65 : (pressure > 0.35 ? 48 : 34);
          let wallScore = progress * 0.42 + minOppDist * 0.62 + passSkillBonus + wallTacticalBonus;
          if (playStyle === 'tiki-taka') wallScore += 20;

          if (wallScore > bestPassScore) {
            bestPassScore = wallScore;
            bestPass = {
              type: 'wall-pass',
              x: wallBounce.aimX,
              y: wallBounce.aimY,
              bounceX: wallBounce.bounceX,
              bounceY: wallBounce.bounceY,
              finalX: leadX,
              finalY: leadY,
              targetMate: mate,
              force: Math.min(5.8, Math.max(4.0, wallBounce.totalDist * 0.025))
            };
          }
        }
      }
    }

    if (shootScore > bestPassScore && shootScore > 60) {
      const accuracySpread = (PITCH.GOAL_HEIGHT / 2 - 12) - (attack.shootingAccuracy / 100) * 24;
      const targetY = enemyGoalY + (Math.random() > 0.5 ? accuracySpread : -accuracySpread);
      return { type: 'shoot', x: enemyGoalX, y: targetY, force: shootPower, shouldKick: true };
    }

    if (bestPass && bestPassScore > 30) {
      return { ...bestPass, shouldKick: true };
    }

   const dribbleClearance = 52 - (attack.dribbling / 100) * 18;
    const isTopHalf = ball.y < PITCH.HEIGHT / 2;
    const nearSideWall = ball.y < PITCH.PADDING + 65 || ball.y > PITCH.HEIGHT - PITCH.PADDING - 65;

    // Pokud je hráč u postranní čáry a nemá bezprostřední presink, podrží míč podél lajny
    const dribbleTargetX = ball.x + 85 * dir;
    const dribbleTargetY = nearSideWall
      ? (isTopHalf ? PITCH.PADDING + 26 : PITCH.HEIGHT - PITCH.PADDING - 26)
      : (ball.y + (isTopHalf ? -28 : 28));

    if (pressure < 0.72 && this.isPathClear(ball.x, ball.y, dribbleTargetX, dribbleTargetY, opponents, dribbleClearance)) {
      return { type: 'dribble', x: dribbleTargetX, y: dribbleTargetY, force: 0, shouldKick: false };
    }

    // Odkop do bližšího bočního rohu (vždy na stejné straně hřiště, nikdy přes vlastní bránu!)
    const safeCornerY = isTopHalf ? PITCH.PADDING + 22 : PITCH.HEIGHT - PITCH.PADDING - 22;
    const safeCornerX = ownGoalX + Math.max(180, distFromOwnGoal + 130) * dir;
    const clampedCornerX = Math.max(PITCH.PADDING + 30, Math.min(PITCH.WIDTH - PITCH.PADDING - 30, safeCornerX));

    return { type: 'clear', x: clampedCornerX, y: safeCornerY, force: 5.3, shouldKick: true };
  }

  calculateOffBallPosition(ball, teammates, opponents, teamSettings, kickoffTeam = null) {
    if (kickoffTeam) {
      return { x: this.homeX, y: this.homeY };
    }

    const { tactic } = teamSettings;
    const { general, defense } = this.stats;
    const dir = this.getAttackDir();
    const ownGoalX = this.getOwnGoalX();
    const centerX = PITCH.WIDTH / 2;
    const centerY = PITCH.HEIGHT / 2;
    const playWidth = PITCH.WIDTH - PITCH.PADDING * 2;
    const ballProgress = Math.max(0, Math.min(1, ((ball.x - ownGoalX) * dir) / playWidth));
    const actingGK = this.isActingAsGK(ball, teammates, opponents, teamSettings);

    if (actingGK) {
      const goalTop = centerY - PITCH.GOAL_HEIGHT / 2 + 16;
      const goalBottom = centerY + PITCH.GOAL_HEIGHT / 2 - 16;

      // Záskok v 2-2 drží pevně brankovou čáru a pokrývá osu Y míče
      if (this.role !== 'GK') {
        const clampedY = Math.max(goalTop, Math.min(goalBottom, ball.y));
        return { x: ownGoalX + 16 * dir, y: clampedY };
      }

      const gkSkillFactor = 0.85 + (defense.goalkeeping / 100) * 0.25;
      const tacticAdvance = tactic === 'attacking' ? 28 : (tactic === 'defensive' ? -30 : 0);

      let advanceDist = 14;
      if (ballProgress > 0.78) {
        const deepRatio = (ballProgress - 0.78) / 0.22;
        advanceDist = (290 + deepRatio * 95) * gkSkillFactor + tacticAdvance;
      } else if (ballProgress > 0.50) {
        const midRatio = (ballProgress - 0.50) / 0.28;
        advanceDist = (120 + midRatio * 170) * gkSkillFactor + tacticAdvance;
      } else {
        advanceDist = 14 + (ballProgress / 0.50) * 106;
      }

      advanceDist = Math.max(12, Math.min(playWidth * 0.465, advanceDist));
      const targetGkX = ownGoalX + advanceDist * dir;

      const yRatio = ballProgress > 0.55 ? 0.32 : 0.85;
      const desiredY = centerY + (ball.y - centerY) * yRatio;
      const clampedY = Math.max(goalTop - (ballProgress > 0.55 ? 45 : 0), Math.min(goalBottom + (ballProgress > 0.55 ? 45 : 0), desiredY));

      return { x: targetGkX, y: clampedY };
    }

    const ballOnOwnHalf = ((ball.x - centerX) * dir) <= 0;
    const gk = teammates.find(t => t.role === 'GK');
    const hasGK = Boolean(gk);

    const minTeamDist = Math.min(...teammates.map(t => Math.hypot(ball.x - t.x, ball.y - t.y)));
    const minOppDist = Math.min(...opponents.map(o => Math.hypot(ball.x - o.x, ball.y - o.y)));
    const teamHasBall = minTeamDist <= minOppDist + 15;

    // Záskok DM do brány, když tým hraje S brankářem a GK vyjel mimo vápno
    if (hasGK && ballOnOwnHalf && !gk.isInsideOwnPenaltyBox()) {
      const defenders = teammates.filter(t => t.role === 'DEF' || t.role === 'MID');
      if (defenders.length > 0) {
        const coveringDM = defenders.reduce((best, curr) => {
          const dCurr = Math.hypot(curr.x - ownGoalX, curr.y - centerY);
          const dBest = Math.hypot(best.x - ownGoalX, best.y - centerY);
          return dCurr < dBest ? curr : best;
        });

        if (coveringDM === this) {
          const goalTop = centerY - PITCH.GOAL_HEIGHT / 2 + 14;
          const goalBottom = centerY + PITCH.GOAL_HEIGHT / 2 - 14;
          const clampedY = Math.max(goalTop, Math.min(goalBottom, ball.y));
          return { x: ownGoalX + 16 * dir, y: clampedY };
        }
      }
    }

    const ballRelY = ball.y - centerY;
    const tacticShift = tactic === 'attacking' ? 0.06 : (tactic === 'defensive' ? -0.06 : 0);

    let targetX = this.homeX;
    let targetY = this.homeY + ballRelY * 0.38;

    const isSecondLine = (this.role === 'DEF' || this.role === 'MID');

    if (isSecondLine) {
      const noGkSafetyShift = hasGK ? 0 : -0.08;
      let desiredProgress = 0.25;

      if (teamHasBall) {
        if (ballProgress < 0.45) {
          desiredProgress = 0.24 + tacticShift + noGkSafetyShift;
        } else if (ballProgress < 0.65) {
          desiredProgress = 0.46 + tacticShift + noGkSafetyShift;
        } else if (ballProgress < 0.82) {
          desiredProgress = 0.60 + tacticShift + noGkSafetyShift;
        } else {
          desiredProgress = 0.69 + tacticShift + noGkSafetyShift;
        }

        targetY = targetY * 0.62 + centerY * 0.38;
      } else {
        if (ballProgress < 0.52) {
          const angleToOwnGoal = Math.atan2(centerY - ball.y, ownGoalX - ball.x);
          const distBallToGoal = Math.hypot(ownGoalX - ball.x, centerY - ball.y);

          const blockDist = Math.min(distBallToGoal * 0.55, Math.max(55, distBallToGoal - 45));
          targetX = ball.x + Math.cos(angleToOwnGoal) * blockDist;
          targetY = ball.y + Math.sin(angleToOwnGoal) * blockDist;
          targetX += tacticShift * playWidth * 0.5 * dir;

          desiredProgress = Math.max(0.08, Math.min(0.75, ((targetX - ownGoalX) * dir) / playWidth));
        } else if (ballProgress < 0.75) {
          desiredProgress = Math.max(0.20, ballProgress - 0.18 + tacticShift + noGkSafetyShift);
          targetY = (ball.y * 0.6 + centerY * 0.4);
        } else {
          desiredProgress = 0.52 + tacticShift + noGkSafetyShift;
          targetY = targetY * 0.65 + centerY * 0.35;
        }
      }

      const imaginationStat = general.imagination ?? general.decisionAccuracy;
      const readSkill = ((defense.defending + imaginationStat) / 2) / 100;
      const anticipationMargin = (readSkill - 0.72) * 0.25;

      const oppProgressList = opponents
        .map(opp => {
          const predictedX = opp.x + opp.vx * (8 + readSkill * 10);
          return ((predictedX - ownGoalX) * dir) / playWidth;
        })
        .sort((a, b) => a - b);

      if (!hasGK && tactic !== 'attacking') {
        const deepestOpp = oppProgressList[0];
        if (deepestOpp !== undefined) {
          desiredProgress = Math.min(desiredProgress, deepestOpp - anticipationMargin);
        }
      } else {
        const secondDeepestOpp = oppProgressList[1];
        if (secondDeepestOpp !== undefined) {
          desiredProgress = Math.min(desiredProgress, secondDeepestOpp - anticipationMargin);
        }
      }

      desiredProgress = Math.max(0.06, Math.min(0.75, desiredProgress));
      targetX = ownGoalX + desiredProgress * playWidth * dir;
    } else {
      if (!teamHasBall && ballProgress < 0.45) {
        targetX = ownGoalX + (0.42 + tacticShift) * playWidth * dir;
        targetY = ball.y * 0.4 + centerY * 0.6;
      } else {
        const baseProgress = Math.max(0.35, Math.min(0.88, ballProgress + (teamHasBall ? 0.12 : -0.05) + tacticShift));
        targetX = ownGoalX + baseProgress * playWidth * dir;

        if (teamHasBall && Math.abs(ballRelY) > 65) {
          targetY = centerY - Math.sign(ballRelY) * 55;
        }
      }
    }

    if (teamHasBall) {
      const posShift = 35 + (defense.positioning / 100) * 20;
      for (const opp of opponents) {
        if (Math.hypot(opp.x - targetX, opp.y - targetY) < 58) {
          targetY += (targetY < centerY) ? posShift : -posShift;
        }
      }
    }

    for (const mate of teammates) {
      if (mate === this || mate.isActingAsGK(ball, teammates, opponents, teamSettings)) continue;
      const distMate = Math.hypot(mate.x - targetX, mate.y - targetY);
      if (distMate < 55) {
        targetY += (targetY <= mate.y) ? -32 : 32;
      }
    }

    targetX = Math.max(PITCH.PADDING + 25, Math.min(PITCH.WIDTH - PITCH.PADDING - 25, targetX));
    targetY = Math.max(PITCH.PADDING + 25, Math.min(PITCH.HEIGHT - PITCH.PADDING - 25, targetY));

    return { x: targetX, y: targetY };
  }

  think(ball, teammates, opponents, teamSettings, kickoffTeam = null, isDesignatedKicker = false) {
    if (this.kickCooldown > 0) this.kickCooldown--;
    if (this.decisionTimer > 0) this.decisionTimer--;
    if (this.passReactionDelay > 0) this.passReactionDelay--;
    if (this.incomingPassTimer > 0) this.incomingPassTimer--;
    if (this.kickFlashTimer > 0) this.kickFlashTimer--;
        if (this.powerShotWindow > 0) {
      this.powerShotWindow--;
      if (this.powerShotWindow === 0) this.powerShotPlan = null;
    }
        // Během rozehrávky stojí všichni hráči kromě rozehrávače na svých pozicích
    // PŘÍMÝ KICKOFF DOZADU NA OBRÁNCE (BEZ DRUHÉHO DOTEKU ROZEHRÁVAČE)
    if (kickoffTeam) {
      this.vx = 0;
      this.vy = 0;

      if (!isDesignatedKicker) {
        this.isChargingKick = false;
        return null;
      }

      const dir = this.getAttackDir();
      // Vybere krajního obránce (DEF/MID), aby míč neletěl středem přes rozehrávače
      const defenders = teammates.filter(m => m !== this && m.role !== 'GK' && (m.x - ball.x) * dir < -25);
      const targetMate = defenders[0] || teammates.find(m => m !== this);

      const targetX = targetMate ? targetMate.x : ball.x - 180 * dir;
      const targetY = targetMate ? targetMate.y : PITCH.HEIGHT / 2 - 90;

      const dx = targetX - ball.x;
      const dy = targetY - ball.y;
      const dist = Math.hypot(dx, dy) || 1;

      this.x = ball.x - 32 * dir;
      this.y = ball.y;

      this.kickFlashTimer = 7;
      this.isChargingKick = true;
      // Rozehrávač má delší cooldown, aby nehrál dvakrát za sebou a nechal rozehrát obránce
      this.kickCooldown = 75;
      this.cachedAction = null;

      ball.vx = (dx / dist) * 6.8;
      ball.vy = (dy / dist) * 6.8;

      if (targetMate) targetMate.notifyIncomingPass();
      return { actionType: 'pass', visual: null, kickedOff: true };
    }




    this.isChargingKick = this.kickFlashTimer > 0;
    let kickResult = null;

    const { general, defense } = this.stats;
    const dir = this.getAttackDir();
    const ownGoalX = this.getOwnGoalX();
    const distToBall = Math.hypot(ball.x - this.x, ball.y - this.y);
    const actingGK = this.isActingAsGK(ball, teammates, opponents, teamSettings);

    const speedMag = Math.hypot(this.vx, this.vy);
    if (speedMag > 0.25 && !actingGK && !kickoffTeam) {
      this.stamina = Math.max(35, this.stamina - 0.0012);
    }

    const { tactic } = teamSettings;
    const offBallPos = this.calculateOffBallPosition(ball, teammates, opponents, teamSettings, kickoffTeam);
    let targetX = offBallPos.x;
    let targetY = offBallPos.y;

    const defBonus = (defense.defending - 75) * 0.8;
    let chaseRadius = 155 + defBonus;
    if (tactic === 'defensive') chaseRadius -= 20;
    else if (tactic === 'attacking') chaseRadius += 30;
    if (actingGK) chaseRadius = 135 + (defense.goalkeeping / 100) * 45;

    const homeDistToBall = Math.hypot(ball.x - targetX, ball.y - targetY);
    const isClosest = teammates.every(t => t === this || Math.hypot(ball.x - t.x, ball.y - t.y) >= distToBall);

    const reactingToPass = (this.incomingPassTimer > 0 && this.passReactionDelay === 0 && !kickoffTeam);
    const shouldChase = kickoffTeam
      ? isDesignatedKicker
      : (reactingToPass || isClosest || (actingGK && homeDistToBall < chaseRadius));

    let speedBoost = reactingToPass ? 1.12 : 1.0;

    if (shouldChase) {
      if (!this.cachedAction || this.decisionTimer === 0 || isDesignatedKicker) {
        this.cachedAction = this.decideAction(ball, teammates, opponents, teamSettings, isDesignatedKicker);
        this.decisionTimer = Math.max(4, Math.round(16 - (general.decisionSpeed / 100) * 11));
      }

      const action = this.cachedAction;
      const interceptX = ball.x + ball.vx * 10;
      const interceptY = ball.y + ball.vy * 10;
      const angleToTarget = Math.atan2(action.y - interceptY, action.x - interceptX);

      if (action.shouldKick) {
        targetX = interceptX - Math.cos(angleToTarget) * 21;
        targetY = interceptY - Math.sin(angleToTarget) * 21;

        // Pokud hráč dobíhá míč směrem k vlastní bráně, širokým obloukem ho oběhne ze strany
        const playerAheadOfBall = (this.x - ball.x) * dir > -4;
        const onOwnHalf = (ball.x - PITCH.WIDTH / 2) * dir < 40;
        if (playerAheadOfBall && onOwnHalf && Math.abs(this.y - ball.y) < 38) {
          const goAroundTop = this.y <= ball.y && ball.y > PITCH.PADDING + 55;
          targetX = ball.x - 24 * dir;
          targetY = ball.y + (goAroundTop ? -42 : 42);
        }

        const hitDx = ball.x - this.x;
        const hitDy = ball.y - this.y;
        const hitDist = Math.hypot(hitDx, hitDy);

        const nx = hitDist > 0 ? hitDx / hitDist : dir;
        const ny = hitDist > 0 ? hitDy / hitDist : 0;
        const aimAlignment = nx * Math.cos(angleToTarget) + ny * Math.sin(angleToTarget);

        const dangerousOwnGoalKick = this.isDirectionTowardsOwnGoal(ball, nx, ny);
        const canKick = aimAlignment > 0.55 && !dangerousOwnGoalKick;

        if (hitDist <= this.radius + ball.radius + 12 && this.kickCooldown === 0 && canKick) {
          this.isChargingKick = true;
        }

        // Okamžitý druhý kop (double-X) po odrazu míče od mantinelu
        if (this.powerShotWindow > 0 && this.powerShotPlan && hitDist <= this.radius + ball.radius + 9) {
          const plan = this.powerShotPlan;
          this.powerShotWindow = 0;
          this.powerShotPlan = null;

          const executionSkill = (this.stats.general.decisionSpeed + this.stats.attack.dribbling) / 2;
          const successChance = Math.max(0.25, Math.min(0.96, (executionSkill - 55) / 42));

          this.kickFlashTimer = 8;
          this.isChargingKick = true;
          this.kickCooldown = 30;
          this.cachedAction = null;

          if (Math.random() < successChance) {
            // Čistě trefený powershot!
            const pDx = plan.x - ball.x;
            const pDy = plan.y - ball.y;
            const pDist = Math.hypot(pDx, pDy) || 1;
            ball.vx = (pDx / pDist) * plan.force;
            ball.vy = (pDy / pDist) * plan.force;
            kickResult = { actionType: plan.type, visual: null, kickedOff: false };
          } else {
            // Špatný hráč druhý kop netrefil – míč jen slabě sklouzne mimo směr
            ball.vx += (Math.random() - 0.5) * 1.8;
            ball.vy += (Math.random() - 0.5) * 1.8;
          }
        } else if (hitDist <= this.radius + ball.radius + 6 && this.kickCooldown === 0 && canKick) {
          this.incomingPassTimer = 0;
          this.kickFlashTimer = 7;
          this.isChargingKick = true;

          if (action.isWallPowerShotSetup) {
            // První ťuknutí míče do mantinelu + krátký cooldown (9 snímků) pro rychlé druhé X
            const wDx = action.wallX - ball.x;
            const wDy = action.wallY - ball.y;
            const wDist = Math.hypot(wDx, wDy) || 1;
            ball.vx = (wDx / wDist) * 4.8;
            ball.vy = (wDy / wDist) * 4.8;

            this.kickCooldown = 8;
            this.powerShotWindow = 18;
            this.powerShotPlan = { x: action.x, y: action.y, force: action.force, type: action.type };
            this.cachedAction = action;
          } else {
            ball.vx = nx * action.force;
            ball.vy = ny * action.force;
            this.kickCooldown = 28;
            this.cachedAction = null;

            if ((action.type === 'pass' || action.type === 'wall-pass') && action.targetMate) {
              action.targetMate.notifyIncomingPass();
            }
            kickResult = { actionType: action.type, visual: null, kickedOff: false };
          }
        }

      } else {
        targetX = interceptX - Math.cos(angleToTarget) * 12;
        targetY = interceptY - Math.sin(angleToTarget) * 12;
      }
    }


     if (actingGK) {
      if (this.side === 'left' && targetX < ownGoalX + 8) targetX = ownGoalX + 8;
      if (this.side === 'right' && targetX > ownGoalX - 8) targetX = ownGoalX - 8;

      // Brankář nesmí vyjet za půlící čáru, pokud se nedotkl míče jako poslední
      const gkTouchedLast = (ball.lastTouchPlayer === this);
      if (!gkTouchedLast) {
        const halfLineLimit = (PITCH.WIDTH / 2) - 18 * dir;
        if (this.side === 'left' && targetX > halfLineLimit) targetX = halfLineLimit;
        if (this.side === 'right' && targetX < halfLineLimit) targetX = halfLineLimit;
      }
    }

    const fatigueFactor = 0.78 + (this.stamina / 100) * 0.22;
    const gkBonus = actingGK ? (0.9 + (defense.goalkeeping / 100) * 0.2) : 1.0;

    const kickSlowdown = this.isChargingKick ? 0.70 : 1.0;
    const currentSpeed = this.baseSpeed * kickSlowdown * fatigueFactor * gkBonus * speedBoost;

      let moveDx = targetX - this.x;
    let moveDy = targetY - this.y;
    const moveDist = Math.hypot(moveDx, moveDy);

    if (moveDist > 4) {
      let dirX = moveDx / moveDist;
      let dirY = moveDy / moveDist;

      // Aktivní vyhnutí se všem 4 tyčkám brány (hráč tyčku plynule oběhne)
      const posts = getGoalposts();
      for (const post of posts) {
        const pdx = this.x - post.x;
        const pdy = this.y - post.y;
        const pDist = Math.hypot(pdx, pdy);
        const safeRadius = this.radius + post.radius + 12;

        if (pDist < safeRadius && pDist > 0) {
          const nx = pdx / pDist;
          const ny = pdy / pDist;
          // Směřuje-li hráč do tyčky, odkloní vektor po tečně kolem tyče
          const dot = dirX * nx + dirY * ny;
          if (dot < 0.2) {
            const tx = -ny;
            const ty = nx;
            const sideSign = (dirX * tx + dirY * ty) >= 0 ? 1 : -1;
            dirX = nx * 0.45 + tx * sideSign * 0.9;
            dirY = ny * 0.45 + ty * sideSign * 0.9;
            const norm = Math.hypot(dirX, dirY) || 1;
            dirX /= norm;
            dirY /= norm;
          }
        }
      }

      this.vx += dirX * currentSpeed;
      this.vy += dirY * currentSpeed;
    }

    return kickResult;
  }


        enforceKickoffRules(kickoffTeam, isDesignatedKicker) {
    if (!kickoffTeam) return;

    const centerX = PITCH.WIDTH / 2;
    const centerY = PITCH.HEIGHT / 2;

    if (this.side === 'left' && this.x + this.radius > centerX) {
      this.x = centerX - this.radius;
      this.vx = 0;
    } else if (this.side === 'right' && this.x - this.radius < centerX) {
      this.x = centerX + this.radius;
      this.vx = 0;
    }

    if (this.team !== kickoffTeam) {
      const distFromCenter = Math.hypot(this.x - centerX, this.y - centerY);
      const minOutsideCircle = PITCH.CENTER_CIRCLE_RADIUS + this.radius + 6;
      if (distFromCenter < minOutsideCircle) {
        const dir = this.getAttackDir();
        this.x = centerX - minOutsideCircle * dir;
        this.vx = 0;
        this.vy = 0;
      }
    }
  }
}
