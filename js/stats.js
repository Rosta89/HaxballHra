export class MatchStats {
  constructor() {
    this.reset();
  }

  reset() {
    this.possessionTicks = { red: 1, blue: 1 };
    this.shots = { red: 0, blue: 0 };
    this.passes = { red: 0, blue: 0 };
    this.wallPasses = { red: 0, blue: 0 };
    this.lastTouches = []; // Poslední 2 hráči, kteří se dotkli míče: [{ name, team, time }]
    this.goalEvents = [];  // Seznam branek v zápase
  }

  // Zaznamená dotyk hráče s míčem (kop nebo teč tělem)
  recordTouch(player, matchTime) {
    if (!player) return;
    const last = this.lastTouches[0];
    // Pokud se míče dotkl tentýž hráč znovu, jen aktualizujeme čas dotyku
    if (last && last.name === player.name && last.team === player.team) {
      last.time = matchTime;
      return;
    }
    this.lastTouches.unshift({
      name: player.name,
      team: player.team,
      time: matchTime
    });
    if (this.lastTouches.length > 2) {
      this.lastTouches.pop();
    }
  }

  clearTouches() {
    this.lastTouches = [];
  }

  // Vyhodnotí střelce, asistenta nebo vlastní gól (VG)
  registerGoal(scoringTeam, matchTime, teamShortNames) {
    const mins = Math.floor(matchTime / 60);
    const secs = Math.floor(matchTime % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const last = this.lastTouches[0];
    const prev = this.lastTouches[1];

    let scorer = 'Neznámý střelec';
    let assister = null;
    let isOwnGoal = false;

    if (last) {
      if (last.team !== scoringTeam) {
        // Poslední se dotkl hráč bránícího týmu -> Vlastní gól (VG)!
        scorer = last.name;
        isOwnGoal = true;
      } else {
        scorer = last.name;
        // Asistence se počítá, pokud předchozí dotyk patřil spoluhráči do 8 sekund před gólem
        if (prev && prev.team === scoringTeam && prev.name !== scorer && (matchTime - prev.time) <= 8) {
          assister = prev.name;
        }
      }
    }

    const event = {
      timeStr,
      scoringTeam,
      teamShort: teamShortNames[scoringTeam],
      scorer,
      assister,
      isOwnGoal
    };

    this.goalEvents.push(event);
    this.clearTouches();
    this.renderUI();
    return event;
  }

  recordAction(team, actionType) {
    if (actionType === 'shoot') {
      this.shots[team]++;
    } else if (actionType === 'pass') {
      this.passes[team]++;
    } else if (actionType === 'wall-pass') {
      this.passes[team]++;
      this.wallPasses[team]++;
    }
  }

  updatePossession(ball, players) {
    let closestPlayer = null;
    let minDist = 110;

    for (const p of players) {
      const d = Math.hypot(ball.x - p.x, ball.y - p.y);
      if (d < minDist) {
        minDist = d;
        closestPlayer = p;
      }
    }

    if (closestPlayer) {
      this.possessionTicks[closestPlayer.team]++;
    }
  }

  renderUI() {
    const totalPoss = this.possessionTicks.red + this.possessionTicks.blue;
    const redPct = Math.round((this.possessionTicks.red / totalPoss) * 100);
    const bluePct = 100 - redPct;

    document.getElementById('stat-poss-red').innerText = `${redPct}%`;
    document.getElementById('stat-poss-blue').innerText = `${bluePct}%`;
    document.getElementById('bar-poss-red').style.width = `${redPct}%`;
    document.getElementById('bar-poss-blue').style.width = `${bluePct}%`;

    document.getElementById('stat-shots-red').innerText = this.shots.red;
    document.getElementById('stat-shots-blue').innerText = this.shots.blue;

    document.getElementById('stat-passes-red').innerText = this.passes.red;
    document.getElementById('stat-passes-blue').innerText = this.passes.blue;

    document.getElementById('stat-wall-red').innerText = this.wallPasses.red;
    document.getElementById('stat-wall-blue').innerText = this.wallPasses.blue;

    const logList = document.getElementById('goal-log-list');
    if (this.goalEvents.length === 0) {
      logList.innerHTML = '<small style="color:#777;">Zatím bez branek</small>';
    } else {
      logList.innerHTML = this.goalEvents.map(ev => {
        const assistTxt = ev.assister ? ` <span style="color:#aaa;">(${ev.assister})</span>` : '';
        const ogTxt = ev.isOwnGoal ? ` <span class="own-goal-tag">(VG)</span>` : '';
        return `
          <div class="goal-entry">
            <span class="goal-time">${ev.timeStr}</span>
            <strong>[${ev.teamShort}]</strong> ${ev.scorer}${ogTxt}${assistTxt}
          </div>
        `;
      }).join('');
      logList.scrollTop = logList.scrollHeight;
    }
  }
}
