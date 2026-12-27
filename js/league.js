export class LeagueManager {
  constructor(teams, userTeamId, savedData = null) {
    this.teams = teams;
    this.userTeamId = userTeamId;
    this.lastRoundResults = null;

    if (savedData) {
      this.currentRound = savedData.currentRound || 0;
      this.table = savedData.table || {};
      this.schedule = savedData.schedule || [];
      this.playerStats = savedData.playerStats || {};
      this.lastRoundResults = savedData.lastRoundResults || null;
    } else {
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
      });

      this.schedule = this.generateRoundRobinSchedule(teams);
    }
  }

  exportState() {
    return {
      currentRound: this.currentRound,
      table: this.table,
      schedule: this.schedule,
      playerStats: this.playerStats,
      lastRoundResults: this.lastRoundResults
    };
  }

  generateRoundRobinSchedule(teams) {
    const teamIds = teams.map(t => t.id);
    if (teamIds.length % 2 !== 0) teamIds.push(null);

    const numTeams = teamIds.length;
    const numRounds = numTeams - 1;
    const half = numTeams / 2;
    const rounds = [];

    const list = [...teamIds];
    for (let r = 0; r < numRounds; r++) {
      const roundMatches = [];
      for (let i = 0; i < half; i++) {
        const home = list[i];
        const away = list[numTeams - 1 - i];
        if (home && away) {
          roundMatches.push(r % 2 === 0 ? { home, away } : { home: away, away: home });
        }
      }
      rounds.push(roundMatches);

      const last = list.pop();
      list.splice(1, 0, last);
    }
    return rounds;
  }

  getUserNextMatch() {
    if (this.currentRound >= this.schedule.length) return null;
    const roundMatches = this.schedule[this.currentRound];
    return roundMatches.find(m => m.home === this.userTeamId || m.away === this.userTeamId) || null;
  }

  addPlayerStat(teamId, playerName, type) {
    if (!playerName) return;
    const team = this.teams.find(t => t.id === teamId);
    const key = `${teamId}_${playerName}`;
    if (!this.playerStats[key]) {
      this.playerStats[key] = {
        name: playerName,
        teamId,
        teamShort: team ? team.shortName : '???',
        goals: 0,
        assists: 0
      };
    }
    if (type === 'goals') this.playerStats[key].goals++;
    if (type === 'assists') this.playerStats[key].assists++;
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

  getTeamStrength(teamId) {
    const team = this.teams.find(t => t.id === teamId);
    if (!team) return 75;
    let total = 0;
    team.roster.slice(0, 4).forEach(p => {
      const { general, attack, defense } = p.stats;
      total += (general.decision + attack.shootingAccuracy + attack.passingAccuracy + defense.defending + defense.goalkeeping) / 5;
    });
    return total / 4;
  }

  recordMatchResult(homeId, awayId, homeGoals, awayGoals) {
    const h = this.table[homeId];
    const a = this.table[awayId];
    if (!h || !a) return;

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

  simulateAIMatch(homeId, awayId) {
    const strHome = this.getTeamStrength(homeId);
    const strAway = this.getTeamStrength(awayId);
    const diff = (strHome - strAway) * 0.06;

    const homeGoals = Math.max(0, Math.min(7, Math.round(Math.random() * 3.2 + diff + (Math.random() - 0.4))));
    const awayGoals = Math.max(0, Math.min(7, Math.round(Math.random() * 3.0 - diff + (Math.random() - 0.4))));

    this.recordMatchResult(homeId, awayId, homeGoals, awayGoals);

    const scorers = [];
    const assignAIScorers = (teamId, count) => {
      const team = this.teams.find(t => t.id === teamId);
      if (!team) return;
      const outfield = team.roster.slice(1, 5);
      for (let i = 0; i < count; i++) {
        const scorer = outfield[Math.floor(Math.random() * outfield.length)];
        this.addPlayerStat(teamId, scorer.name, 'goals');
        if (Math.random() < 0.65) {
          const assisters = outfield.filter(p => p.name !== scorer.name);
          const assister = assisters[Math.floor(Math.random() * assisters.length)];
          if (assister) {
            this.addPlayerStat(teamId, assister.name, 'assists');
            scorers.push(`${scorer.name} (${assister.name})`);
          } else {
            scorers.push(scorer.name);
          }
        } else {
          scorers.push(scorer.name);
        }
      }
    };

    assignAIScorers(homeId, homeGoals);
    assignAIScorers(awayId, awayGoals);

    return { homeGoals, awayGoals, scorers };
  }

  completeRound(userHomeGoals, userAwayGoals, userGoalEvents, userTeamId, oppTeamId) {
    const roundMatches = this.schedule[this.currentRound];
    if (!roundMatches) return null;

    const resultsSummary = [];

    roundMatches.forEach(match => {
      const isUserMatch = (match.home === userTeamId || match.away === userTeamId);
      const homeTeam = this.teams.find(t => t.id === match.home);
      const awayTeam = this.teams.find(t => t.id === match.away);

      if (isUserMatch) {
        this.recordMatchResult(match.home, match.away, userHomeGoals, userAwayGoals);
        match.played = true;
        match.homeGoals = userHomeGoals;
        match.awayGoals = userAwayGoals;

        const scorers = [];
        (userGoalEvents || []).forEach(ev => {
          const teamSideId = ev.team === 'red'
            ? (match.home === userTeamId ? match.home : match.away)
            : (match.home === oppTeamId ? match.home : match.away);

          if (ev.isOwnGoal) {
            scorers.push(`${ev.scorer} (VG)`);
          } else {
            this.addPlayerStat(teamSideId, ev.scorer, 'goals');
            if (ev.assister) {
              this.addPlayerStat(teamSideId, ev.assister, 'assists');
            }
            scorers.push(ev.assister ? `${ev.scorer} (${ev.assister})` : ev.scorer);
          }
        });

        resultsSummary.push({
          homeId: match.home,
          awayId: match.away,
          homeName: homeTeam.name,
          homeShort: homeTeam.shortName,
          homeColor: homeTeam.colors.primary,
          awayName: awayTeam.name,
          awayShort: awayTeam.shortName,
          awayColor: awayTeam.colors.primary,
          homeGoals: userHomeGoals,
          awayGoals: userAwayGoals,
          isUserMatch: true,
          scorers
        });
      } else {
        const sim = this.simulateAIMatch(match.home, match.away);
        match.played = true;
        match.homeGoals = sim.homeGoals;
        match.awayGoals = sim.awayGoals;

        resultsSummary.push({
          homeId: match.home,
          awayId: match.away,
          homeName: homeTeam.name,
          homeShort: homeTeam.shortName,
          homeColor: homeTeam.colors.primary,
          awayName: awayTeam.name,
          awayShort: awayTeam.shortName,
          awayColor: awayTeam.colors.primary,
          homeGoals: sim.homeGoals,
          awayGoals: sim.awayGoals,
          isUserMatch: false,
          scorers: sim.scorers || []
        });
      }
    });

    this.lastRoundResults = {
      roundNumber: this.currentRound + 1,
      matches: resultsSummary
    };

    this.currentRound++;
    return this.lastRoundResults;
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
}
