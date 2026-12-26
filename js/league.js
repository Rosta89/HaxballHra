export class LeagueManager {
  constructor(teams, userTeamId, savedData = null) {
    this.teams = teams;
    this.userTeamId = userTeamId;

    if (savedData) {
      this.currentRound = savedData.currentRound;
      this.table = savedData.table;
      this.playerStats = savedData.playerStats;
      this.schedule = savedData.schedule;
      return;
    }

    this.currentRound = 0;
    this.table = {};
    this.playerStats = {};

    teams.forEach(t => {
      this.table[t.id] = {
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        points: 0
      };

      t.roster.forEach(p => {
        this.playerStats[`${t.id}_${p.name}`] = {
          name: p.name,
          teamId: t.id,
          teamShort: t.shortName,
          goals: 0,
          assists: 0
        };
      });
    });

    this.schedule = this.generateRoundRobinSchedule(teams.map(t => t.id));
  }

  exportState() {
    return {
      userTeamId: this.userTeamId,
      currentRound: this.currentRound,
      table: this.table,
      playerStats: this.playerStats,
      schedule: this.schedule
    };
  }

  generateRoundRobinSchedule(teamIds) {
    const list = [...teamIds];
    const rounds = [];
    const numRounds = list.length - 1;
    const half = list.length / 2;

    for (let r = 0; r < numRounds; r++) {
      const matches = [];
      for (let i = 0; i < half; i++) {
        const home = list[i];
        const away = list[list.length - 1 - i];
        matches.push(r % 2 === 0 ? { home, away } : { home: away, away: home });
      }
      rounds.push(matches);
      list.splice(1, 0, list.pop());
    }
    return rounds;
  }

  getUserNextMatch() {
    if (this.currentRound >= this.schedule.length) return null;
    const roundMatches = this.schedule[this.currentRound];
    return roundMatches.find(m => m.home === this.userTeamId || m.away === this.userTeamId);
  }

  addPlayerGoal(teamId, playerName) {
    const key = `${teamId}_${playerName}`;
    if (this.playerStats[key]) this.playerStats[key].goals++;
  }

  addPlayerAssist(teamId, playerName) {
    const key = `${teamId}_${playerName}`;
    if (this.playerStats[key]) this.playerStats[key].assists++;
  }

  recordMatchResult(homeId, awayId, homeGoals, awayGoals) {
    const h = this.table[homeId];
    const a = this.table[awayId];

    h.played++;
    a.played++;
    h.gf += homeGoals;
    h.ga += awayGoals;
    a.gf += awayGoals;
    a.ga += homeGoals;

    if (homeGoals > awayGoals) {
      h.won++;
      h.points += 3;
      a.lost++;
    } else if (homeGoals < awayGoals) {
      a.won++;
      a.points += 3;
      h.lost++;
    } else {
      h.drawn++;
      a.drawn++;
      h.points += 1;
      a.points += 1;
    }
  }

  simulateTeamGoals(teamId, goalsCount) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) return;
    const activeFour = team.roster.slice(0, 4);

    for (let i = 0; i < goalsCount; i++) {
      const weights = [0.05, 0.25, 0.35, 0.35];
      const r = Math.random();
      let acc = 0;
      let scorerIdx = 3;
      for (let w = 0; w < weights.length; w++) {
        acc += weights[w];
        if (r <= acc) { scorerIdx = w; break; }
      }
      const scorer = activeFour[scorerIdx];
      this.addPlayerGoal(teamId, scorer.name);

      if (Math.random() < 0.75) {
        const candidates = activeFour.filter((_, idx) => idx !== scorerIdx);
        const assister = candidates[Math.floor(Math.random() * candidates.length)];
        if (assister) this.addPlayerAssist(teamId, assister.name);
      }
    }
  }

  completeRound(userHomeGoals, userAwayGoals, goalEvents = [], userTeamId, oppTeamId) {
    const roundMatches = this.schedule[this.currentRound];

    goalEvents.forEach(ev => {
      if (ev.isOwnGoal) return;
      const teamId = ev.scoringTeam === 'red' ? userTeamId : oppTeamId;
      this.addPlayerGoal(teamId, ev.scorer);
      if (ev.assister) {
        this.addPlayerAssist(teamId, ev.assister);
      }
    });

    for (const match of roundMatches) {
      if (match.home === this.userTeamId || match.away === this.userTeamId) {
        this.recordMatchResult(match.home, match.away, userHomeGoals, userAwayGoals);
      } else {
        const g1 = Math.floor(Math.random() * 5);
        const g2 = Math.floor(Math.random() * 5);
        this.recordMatchResult(match.home, match.away, g1, g2);
        this.simulateTeamGoals(match.home, g1);
        this.simulateTeamGoals(match.away, g2);
      }
    }

    this.currentRound++;
  }

  getSortedStandings() {
    return Object.values(this.table).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const diffA = a.gf - a.ga;
      const diffB = b.gf - b.ga;
      if (diffB !== diffA) return diffB - diffA;
      return b.gf - a.gf;
    });
  }

  getTopScorers(limit = 10) {
    return Object.values(this.playerStats)
      .filter(p => p.goals > 0 || p.assists > 0)
      .sort((a, b) => {
        const ptsA = a.goals + a.assists;
        const ptsB = b.goals + b.assists;
        if (ptsB !== ptsA) return ptsB - ptsA;
        return b.goals - a.goals;
      })
      .slice(0, limit);
  }
}
