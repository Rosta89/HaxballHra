import { PITCH, PHYSICS, MATCH, FORMATIONS, GAME_VERSION } from './config.js';
import { TEAMS } from './teams.js';
import { Disc, resolveCollision, checkBoundaries } from './physics.js';
import { Player } from './player.js';
import { Renderer } from './renderer.js';
import { MatchStats } from './stats.js';
import { AICoach } from './aiCoach.js';
import { LeagueManager } from './league.js';
import { NetworkManager } from './network.js';

const canvas = document.getElementById('pitch');
const renderer = new Renderer(canvas);
const stats = new MatchStats();
const aiCoach = new AICoach();

const ball = new Disc(PITCH.WIDTH / 2, PITCH.HEIGHT / 2, 10, 1, '#fff');
let players = [];
let league = null;

let seasonTeams = JSON.parse(JSON.stringify(TEAMS));

const FIXED_DT = 1 / 60;
const STORAGE_KEY = 'haxball_manager_save_v2';
const SNAKE_ORDER = ['p1', 'p2', 'p2', 'p1', 'p1', 'p2', 'p2', 'p1', 'p1', 'p2'];

const state = {
  mode: 'league',
  userTeam: null,
  opponentTeam: null,
  userIsHome: true,
  activeRosterIndices: [0, 1, 2, 3],
  blueActiveRosterIndices: [0, 1, 2, 3],
  selectedStarterSlot: null,
  editingRosterIdx: null,
  benchStamina: {},
  blueBenchStamina: {},
  selectedPitchSlot: null,
  selectedPitchSlotP2: null,
  score: { red: 0, blue: 0 },
  redSettings: { formation: '1-2-1', tactic: 'balanced', playStyle: 'tiki-taka' },
  blueSettings: { formation: '1-2-1', tactic: 'balanced', playStyle: 'tiki-taka' },
  redSide: 'left',
  kickoffTeam: 'red',
  gameSpeed: 1,
  matchHalf: 1,
  elapsedTime: 0,
  matchPhase: 'idle',
  lastTimestamp: null
};

const draftState = {
  pool: [],
  p1Roster: [],
  p2Roster: [],
  pickIndex: 0
};

let netSyncCounter = 0;

const network = new NetworkManager(
  (msg) => handleNetworkMessage(msg),
  (role) => {
    if (role === 'host') {
      openDraftMode(true);
    } else {
      document.getElementById('guest-status').innerText = 'Připojeno! Načítám seznam hráčů od Hosta...';
    }
  },
  () => {
    alert('Spojení se soupeřem bylo přerušeno.');
    state.mode = 'league';
    state.matchPhase = 'idle';
    showScreen('screen-select');
  }
);

function handleNetworkMessage(msg) {
  const { type, payload } = msg;

  if (type === 'DRAFT_POOL') {
    state.mode = 'online_draft';
    draftState.p1Roster = [];
    draftState.p2Roster = [];
    draftState.pickIndex = 0;
    draftState.pool = payload.pool;

    document.getElementById('btn-draft-random').style.display = 'none';
    document.getElementById('draft-p1-name').disabled = true;
    document.getElementById('draft-p1-color').disabled = true;
    document.getElementById('draft-p2-name').disabled = false;
    document.getElementById('draft-p2-color').disabled = false;

    renderDraftScreen();
    showScreen('screen-draft');
  } else if (type === 'DRAFT_PICK') {
    const picked = draftState.pool.find(p => p.uid === payload.uid);
    if (picked) {
      applyDraftPickLocal(picked);
    }
  } else if (type === 'DRAFT_META') {
    if (payload.p1Name !== undefined) document.getElementById('draft-p1-name').value = payload.p1Name;
    if (payload.p1Color !== undefined) document.getElementById('draft-p1-color').value = payload.p1Color;
    if (payload.p2Name !== undefined) document.getElementById('draft-p2-name').value = payload.p2Name;
    if (payload.p2Color !== undefined) document.getElementById('draft-p2-color').value = payload.p2Color;
    renderDraftScreen();
  } else if (type === 'OPEN_ONLINE_PREMATCH') {
    startDraftMatch(false);
  } else if (type === 'START_ONLINE_MATCH') {
    launchMatchCommon(false);
  } else if (type === 'REMOTE_PRE_LINEUP') {
    state.blueActiveRosterIndices = payload.indices;
    renderPrematchRoom();
  } else if (type === 'REMOTE_TACTIC') {
    const { settingType, value } = payload;
    state.blueSettings[settingType] = value;
    if (settingType === 'formation' && state.matchPhase === 'playing') {
      applyFormation('blue', value, false);
    }
    syncTacticButtonsUI();
  } else if (type === 'REMOTE_SUB') {
    const { slotIdx, rosterIdx } = payload;
    performSubstitution('blue', slotIdx, rosterIdx);
  } else if (type === 'OVERLAY_CONTINUE') {
    proceedOverlayAction(false);
  } else if (type === 'WORLD_STATE' && network.role === 'guest') {
    applyWorldSnapshot(payload);
  }
}

function buildWorldSnapshot() {
  return {
    ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy },
    players: players.map(p => ({
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      stamina: p.stamina,
      isChargingKick: p.isChargingKick,
      role: p.role,
      name: p.name
    })),
    score: state.score,
    elapsedTime: state.elapsedTime,
    matchHalf: state.matchHalf,
    matchPhase: state.matchPhase,
    redSide: state.redSide,
    overlayTitle: document.getElementById('overlay-title').innerText,
    overlayText: document.getElementById('overlay-text').innerText,
    overlayBtn: document.getElementById('overlay-btn').innerText,
    matchStats: {
      possessionTicks: stats.possessionTicks,
      shots: stats.shots,
      passes: stats.passes,
      wallPasses: stats.wallPasses,
      goalEvents: stats.goalEvents
    }
  };
}

function applyWorldSnapshot(snap) {
  ball.x = snap.ball.x;
  ball.y = snap.ball.y;
  ball.vx = snap.ball.vx;
  ball.vy = snap.ball.vy;

  snap.players.forEach((sp, i) => {
    if (players[i]) {
      players[i].x = sp.x;
      players[i].y = sp.y;
      players[i].vx = sp.vx;
      players[i].vy = sp.vy;
      players[i].stamina = sp.stamina;
      players[i].isChargingKick = sp.isChargingKick;
      players[i].role = sp.role;
      players[i].name = sp.name;
    }
  });

  if (snap.matchStats) {
    stats.possessionTicks = snap.matchStats.possessionTicks;
    stats.shots = snap.matchStats.shots;
    stats.passes = snap.matchStats.passes;
    stats.wallPasses = snap.matchStats.wallPasses;
    stats.goalEvents = snap.matchStats.goalEvents;
  }

  state.score = snap.score;
  state.elapsedTime = snap.elapsedTime;
  state.matchHalf = snap.matchHalf;
  state.redSide = snap.redSide;
  document.getElementById('half-badge').innerText = `${state.matchHalf}. POLOČAS`;

  if (snap.matchPhase !== state.matchPhase) {
    if (snap.matchPhase === 'playing') {
      document.getElementById('overlay').style.display = 'none';
      state.matchPhase = 'playing';
    } else if (snap.matchPhase === 'goal_pause' || snap.matchPhase === 'halftime' || snap.matchPhase === 'fulltime') {
      openMatchOverlay(
        snap.matchPhase,
        snap.overlayTitle,
        snap.overlayText,
        snap.overlayBtn,
        snap.matchPhase !== 'fulltime'
      );
    }
  }

  updateMatchUI();
}


function saveSeason() {
  if (state.mode !== 'league' || !state.userTeam || !league) return;
  try {
    const payload = {
      userTeamId: state.userTeam.id,
      seasonTeams,
      activeRosterIndices: state.activeRosterIndices,
      redSettings: state.redSettings,
      leagueData: league.exportState()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Nepodařilo se uložit sezónu:', err);
  }
}

function loadSavedSeason() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;

    const data = JSON.parse(raw);
    if (data.seasonTeams) {
      seasonTeams = data.seasonTeams;
    }
    const foundTeam = seasonTeams.find(t => t.id === data.userTeamId);
    if (!foundTeam || !data.leagueData) return false;

    state.mode = 'league';
    state.userTeam = foundTeam;
    state.activeRosterIndices = data.activeRosterIndices || [0, 1, 2, 3];
    if (data.redSettings) state.redSettings = data.redSettings;

    league = new LeagueManager(seasonTeams, foundTeam.id, data.leagueData);
    return true;
  } catch (err) {
    console.warn('Nepodařilo se načíst uloženou sezónu:', err);
    return false;
  }
}

function clearSavedSeason() {
  localStorage.removeItem(STORAGE_KEY);
  seasonTeams = JSON.parse(JSON.stringify(TEAMS));
}

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
}

function initTeamSelection() {
  const grid = document.getElementById('team-grid');
  grid.innerHTML = '';

  seasonTeams.forEach(team => {
    const captain = team.roster.find(p => p.roleTag === 'C')?.name || team.roster[0].name;
    const card = document.createElement('div');
    card.className = 'team-card';
    card.innerHTML = `
      <div class="team-card-header">
        <div class="team-badge" style="background:${team.colors.primary}; color:${team.colors.text}; border-color:${team.colors.secondary}">
          ${team.shortName}
        </div>
        <div>
          <h3>${team.name}</h3>
          <small>Kapitán: ${captain} | Hráčů: ${team.roster.length}</small>
        </div>
      </div>
      <small>${team.roster.map(p => p.name).join(', ')}</small>
    `;
    card.addEventListener('click', () => startSeasonWithTeam(team));
    grid.appendChild(card);
  });
}

function startSeasonWithTeam(team) {
  state.mode = 'league';
  state.userTeam = team;
  state.activeRosterIndices = [0, 1, 2, 3];
  state.selectedStarterSlot = null;
  league = new LeagueManager(seasonTeams, team.id);
  saveSeason();
  renderLeagueHub();
  showScreen('screen-league');
}

function openDraftMode(isOnline = false) {
  state.mode = isOnline ? 'online_draft' : 'draft';
  draftState.p1Roster = [];
  draftState.p2Roster = [];
  draftState.pickIndex = 0;

  const allPlayers = [];
  seasonTeams.forEach(t => {
    t.roster.forEach((p, idx) => {
      const copy = JSON.parse(JSON.stringify(p));
      copy.originTeam = t.shortName;
      copy.uid = `${t.id}_${idx}_${p.name}`;
      allPlayers.push(copy);
    });
  });

  draftState.pool = allPlayers;

  if (isOnline && network.role === 'host') {
    network.send('DRAFT_POOL', { pool: allPlayers });
  }

  const isGuest = isOnline && network.role === 'guest';
  document.getElementById('btn-draft-random').style.display = isGuest ? 'none' : 'inline-block';
  document.getElementById('draft-p1-name').disabled = isGuest;
  document.getElementById('draft-p1-color').disabled = isGuest;
  document.getElementById('draft-p2-name').disabled = isOnline && network.role === 'host';
  document.getElementById('draft-p2-color').disabled = isOnline && network.role === 'host';

  renderDraftScreen();
  showScreen('screen-draft');
}


function getPlayerOverallScore(p, sortBy = 'overall') {
  const { general, attack, defense } = p.stats;
  if (sortBy === 'attack') {
    return Math.round((attack.shootingAccuracy + attack.shootingPower + attack.passingAccuracy + attack.dribbling) / 4);
  }
  if (sortBy === 'defense') {
    return Math.round((defense.defending + defense.positioning + general.strength) / 3);
  }
  if (sortBy === 'gk') {
    return defense.goalkeeping;
  }
  if (sortBy === 'decision') {
    return general.decision;
  }
  return Math.round(
    (general.decision + general.strength + attack.shootingAccuracy + attack.passingAccuracy + defense.defending + defense.positioning) / 6
  );
}

function canLocalUserPickDraft() {
  if (draftState.pickIndex >= SNAKE_ORDER.length) return false;
  if (state.mode !== 'online_draft') return true;
  const turn = SNAKE_ORDER[draftState.pickIndex];
  return (network.role === 'host' && turn === 'p1') || (network.role === 'guest' && turn === 'p2');
}

function renderDraftScreen() {
  const totalPicks = SNAKE_ORDER.length;
  const isFinished = draftState.pickIndex >= totalPicks;
  const currentTurn = isFinished ? null : SNAKE_ORDER[draftState.pickIndex];
  const isOnline = state.mode === 'online_draft';
  const myTurn = canLocalUserPickDraft();

  const banner = document.getElementById('draft-turn-banner');
  const colRed = document.getElementById('draft-col-red');
  const colBlue = document.getElementById('draft-col-blue');
  const startBtn = document.getElementById('btn-start-draft-match');

  colRed.classList.toggle('active-turn', currentTurn === 'p1');
  colBlue.classList.toggle('active-turn', currentTurn === 'p2');

  if (isFinished) {
    banner.innerText = 'Draft dokončen! Oba týmy mají 5 hráčů.';
    banner.style.color = '#2e8b57';
    if (isOnline && network.role === 'guest') {
      startBtn.disabled = true;
      startBtn.style.opacity = '0.6';
      startBtn.innerText = 'Čekám na spuštění Hostem...';
    } else {
      startBtn.disabled = false;
      startBtn.style.opacity = '1';
      startBtn.innerText = 'Spustit duel (10/10)';
    }
  } else {
    const pName = currentTurn === 'p1'
      ? (document.getElementById('draft-p1-name').value.trim() || 'Hráč 1')
      : (document.getElementById('draft-p2-name').value.trim() || 'Hráč 2');
    const turnNote = isOnline ? (myTurn ? ' (TVŮJ TAH!)' : ' (Vybírá soupeř...)') : '';
    banner.innerText = `Na tahu (${draftState.pickIndex + 1}/${totalPicks}): ${pName}${turnNote}`;
    banner.style.color = currentTurn === 'p1' ? '#ff8a75' : '#7aa7ff';
    startBtn.disabled = true;
    startBtn.style.opacity = '0.5';
    startBtn.innerText = `Spustit duel (${draftState.pickIndex}/10)`;
  }

  const roles = ['GK / 1', 'DEF / 2', 'DEF / 3', 'FWD / 4', 'Lavička'];
  const renderPickedList = (listElId, countElId, roster) => {
    document.getElementById(countElId).innerText = roster.length;
    const el = document.getElementById(listElId);
    el.innerHTML = '';
    roster.forEach((p, idx) => {
      const { general, attack, defense } = p.stats;
      const div = document.createElement('div');
      div.className = `roster-item ${idx < 4 ? 'starter' : 'bench'}`;
      div.style.cursor = 'default';
      div.innerHTML = `
        <div>
          <strong>[${roles[idx]}] ${p.name}</strong> <small style="color:#aaa;">(${p.originTeam})</small>
          <div style="font-size:11px; color:#aaa;">
            ROZ ${general.decision} | STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | OBR ${defense.defending} | CHY ${defense.goalkeeping}
          </div>
        </div>
      `;
      el.appendChild(div);
    });
  };

  renderPickedList('draft-p1-list', 'draft-p1-count', draftState.p1Roster);
  renderPickedList('draft-p2-list', 'draft-p2-count', draftState.p2Roster);

  const query = document.getElementById('draft-search').value.trim().toLowerCase();
  const sortBy = document.getElementById('draft-sort').value;
  const pickedUids = new Set([
    ...draftState.p1Roster.map(p => p.uid),
    ...draftState.p2Roster.map(p => p.uid)
  ]);

  const available = draftState.pool
    .filter(p => !pickedUids.has(p.uid))
    .filter(p => !query || p.name.toLowerCase().includes(query) || p.originTeam.toLowerCase().includes(query))
    .sort((a, b) => getPlayerOverallScore(b, sortBy) - getPlayerOverallScore(a, sortBy));

  const poolEl = document.getElementById('draft-pool-list');
  poolEl.innerHTML = '';

  available.forEach(p => {
    const { general, attack, defense } = p.stats;
    const ovr = getPlayerOverallScore(p, sortBy);
    const card = document.createElement('div');
    card.className = 'draft-player-card';
    if (!myTurn) card.style.opacity = '0.65';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>${p.name} <span style="color:#888; font-weight:normal;">(${p.originTeam})</span></strong>
        <span style="background:#333; padding:2px 7px; border-radius:4px; font-size:12px; color:#ffeb3b;">OVR ${ovr}</span>
      </div>
      <div style="font-size:11px; color:#aaa; margin-top:3px;">
        ROZ ${general.decision} | SÍL ${general.strength} | STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | KLI ${attack.dribbling} | OBR ${defense.defending} | POZ ${defense.positioning} | CHY ${defense.goalkeeping}
      </div>
    `;
    card.addEventListener('click', () => {
      if (!canLocalUserPickDraft()) return;
      pickDraftPlayer(p);
    });
    poolEl.appendChild(card);
  });
}

function applyDraftPickLocal(playerObj) {
  if (draftState.pickIndex >= SNAKE_ORDER.length) return;
  const turn = SNAKE_ORDER[draftState.pickIndex];
  if (turn === 'p1') {
    draftState.p1Roster.push(playerObj);
  } else {
    draftState.p2Roster.push(playerObj);
  }
  draftState.pickIndex++;
  renderDraftScreen();
}

function pickDraftPlayer(playerObj) {
  if (draftState.pickIndex >= SNAKE_ORDER.length) return;
  applyDraftPickLocal(playerObj);
  if (state.mode === 'online_draft') {
    network.send('DRAFT_PICK', { uid: playerObj.uid });
  }
}

function autoCompleteDraft() {
  const pickedUids = new Set([
    ...draftState.p1Roster.map(p => p.uid),
    ...draftState.p2Roster.map(p => p.uid)
  ]);
  const remaining = draftState.pool
    .filter(p => !pickedUids.has(p.uid))
    .sort((a, b) => getPlayerOverallScore(b, 'overall') - getPlayerOverallScore(a, 'overall'));

  while (draftState.pickIndex < SNAKE_ORDER.length && remaining.length > 0) {
    const nextPlayer = remaining.shift();
    pickDraftPlayer(nextPlayer);
  }
}

function startDraftMatch(broadcast = true) {
  if (draftState.pickIndex < SNAKE_ORDER.length) return;

  if (broadcast && state.mode === 'online_draft' && network.role === 'host') {
    network.send('OPEN_ONLINE_PREMATCH', {});
  }

  const p1Name = document.getElementById('draft-p1-name').value.trim() || 'Manažer 1';
  const p2Name = document.getElementById('draft-p2-name').value.trim() || 'Manažer 2';
  const p1Color = document.getElementById('draft-p1-color').value || '#e56e56';
  const p2Color = document.getElementById('draft-p2-color').value || '#5689e5';

  const makeShort = (name) => name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'TÝM';

  state.userTeam = {
    id: 'draft_p1',
    name: p1Name,
    shortName: makeShort(p1Name),
    colors: { primary: p1Color, secondary: '#ffffff', text: '#ffffff' },
    roster: draftState.p1Roster
  };

  state.opponentTeam = {
    id: 'draft_p2',
    name: p2Name,
    shortName: makeShort(p2Name),
    colors: { primary: p2Color, secondary: '#ffffff', text: '#ffffff' },
    roster: draftState.p2Roster
  };

  state.userIsHome = true;
  state.activeRosterIndices = [0, 1, 2, 3];
  state.blueActiveRosterIndices = [0, 1, 2, 3];

  openPrematchRoom();
}
function switchHubTab(tabName) {
  const isMyTeam = tabName === 'my-team';
  document.getElementById('tab-my-team').classList.toggle('active', isMyTeam);
  document.getElementById('tab-browse-teams').classList.toggle('active', !isMyTeam);
  document.getElementById('panel-my-team').style.display = isMyTeam ? 'block' : 'none';
  document.getElementById('panel-browse-teams').style.display = isMyTeam ? 'none' : 'block';
}

function renderLeagueHub() {
  document.getElementById('league-team-title').innerText = `${state.userTeam.name} (${state.userTeam.shortName})`;
  document.getElementById('edit-team-name').value = state.userTeam.name;
  document.getElementById('edit-team-short').value = state.userTeam.shortName;
  document.getElementById('edit-team-color').value = state.userTeam.colors.primary;

  const nextMatch = league.getUserNextMatch();
  const playBtn = document.getElementById('btn-play-match');

  if (!nextMatch) {
    document.getElementById('league-round-info').innerText = 'Konec základní části sezóny!';
    document.getElementById('next-match-banner').innerText = 'Všech 11 kol odehráno!';
    playBtn.innerText = 'Hrát novou sezónu';
    playBtn.onclick = () => {
      clearSavedSeason();
      initTeamSelection();
      showScreen('screen-select');
    };
  } else {
    document.getElementById('league-round-info').innerText = `${league.currentRound + 1}. kolo z ${league.schedule.length}`;
    const homeTeam = seasonTeams.find(t => t.id === nextMatch.home);
    const awayTeam = seasonTeams.find(t => t.id === nextMatch.away);
    document.getElementById('next-match-banner').innerHTML = `
      <span style="color:${homeTeam.colors.primary}">${homeTeam.name} (${homeTeam.shortName})</span>
      &nbsp;vs&nbsp;
      <span style="color:${awayTeam.colors.primary}">${awayTeam.name} (${awayTeam.shortName})</span>
    `;
    playBtn.innerText = 'Nastoupit k zápasu';
    playBtn.onclick = () => openRoundOverview('preview', nextMatch);
  }

  const tbody = document.getElementById('standings-body');
  tbody.innerHTML = '';
  league.getSortedStandings().forEach((row, idx) => {
    const tr = document.createElement('tr');
    if (row.id === state.userTeam.id) tr.className = 'user-row';
    tr.title = 'Klikni pro zobrazení soupisky a statistik tohoto týmu';
    tr.innerHTML = `
      <td>${idx + 1}.</td>
      <td>${row.name} (${row.shortName})</td>
      <td>${row.played}</td>
      <td>${row.won}</td>
      <td>${row.drawn}</td>
      <td>${row.lost}</td>
      <td>${row.gf}:${row.ga}</td>
      <td><strong>${row.points}</strong></td>
    `;
    tr.addEventListener('click', () => {
      if (row.id === state.userTeam.id) {
        switchHubTab('my-team');
      } else {
        switchHubTab('browse');
        document.getElementById('browse-team-select').value = row.id;
        renderBrowsedTeam(row.id);
      }
    });
    tbody.appendChild(tr);
  });

  const scorersBody = document.getElementById('scorers-body');
  scorersBody.innerHTML = '';
  const topScorers = league.getTopScorers(10);
  if (topScorers.length === 0) {
    scorersBody.innerHTML = '<tr><td colspan="6" style="color:#777;">Zatím žádné body v lize</td></tr>';
  } else {
    topScorers.forEach((p, idx) => {
      const tr = document.createElement('tr');
      if (p.teamId === state.userTeam.id) tr.className = 'user-row';
      tr.innerHTML = `
        <td>${idx + 1}.</td>
        <td>${p.name}</td>
        <td>${p.teamShort}</td>
        <td>${p.goals}</td>
        <td>${p.assists}</td>
        <td><strong>${p.goals + p.assists}</strong></td>
      `;
      scorersBody.appendChild(tr);
    });
  }

  initTeamBrowser();
  renderPrematchLineup();
}

function initTeamBrowser() {
  const select = document.getElementById('browse-team-select');
  const currentVal = select.value;
  select.innerHTML = '';

  seasonTeams.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.innerText = `${t.name} (${t.shortName})`;
    select.appendChild(opt);
  });

  const defaultId = currentVal && seasonTeams.some(t => t.id === currentVal)
    ? currentVal
    : (seasonTeams.find(t => t.id !== state.userTeam.id)?.id || seasonTeams[0].id);

  select.value = defaultId;
  renderBrowsedTeam(defaultId);
}

function renderBrowsedTeam(teamId) {
  const team = seasonTeams.find(t => t.id === teamId);
  if (!team) return;

  const tableRow = league.table[teamId];
  document.getElementById('browse-team-meta').innerText = tableRow
    ? `Body: ${tableRow.points} | Skóre: ${tableRow.gf}:${tableRow.ga}`
    : '';

  const list = document.getElementById('browse-roster-list');
  list.innerHTML = '';

  team.roster.forEach((p, idx) => {
    const { general, attack, defense } = p.stats;
    const tagText = p.roleTag ? `(${p.roleTag})` : '';
    const pStat = league.playerStats[`${team.id}_${p.name}`] || { goals: 0, assists: 0 };
    const isStarter = idx < 4;

    const div = document.createElement('div');
    div.className = `roster-item ${isStarter ? 'starter' : 'bench'}`;
    div.style.cursor = 'default';
    div.innerHTML = `
      <div style="width:100%;">
        <div style="display:flex; justify-content:space-between;">
          <strong>${isStarter ? '[Základ]' : '[Lavička]'} ${p.name} ${tagText}</strong>
          <span style="color:#ffeb3b; font-size:11.5px;">G: ${pStat.goals} | A: ${pStat.assists}</span>
        </div>
        <div style="font-size:11px; color:#aaa; margin-top:3px;">
          ROZ ${general.decision} (${general.decisionSpeed}/${general.decisionAccuracy}) | SÍL ${general.strength} | DOC ${general.punctuality}<br>
          STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | KLI ${attack.dribbling} | 
          OBR ${defense.defending} | POZ ${defense.positioning} | CHY ${defense.goalkeeping}
        </div>
      </div>
    `;
    list.appendChild(div);
  });
}

function renderPrematchLineup() {
  const container = document.getElementById('prematch-lineup');
  container.innerHTML = '';
  const roles = ['GK / 1', 'DEF / 2', 'DEF / 3', 'FWD / 4'];

  state.activeRosterIndices.forEach((rosterIdx, slotIdx) => {
    const p = state.userTeam.roster[rosterIdx];
    const { general, attack, defense } = p.stats;
    const tagText = p.roleTag ? `(${p.roleTag})` : '';
    const isSelected = state.selectedStarterSlot === slotIdx;

    const div = document.createElement('div');
    div.className = `roster-item starter ${isSelected ? 'selected-slot' : ''}`;
    div.innerHTML = `
      <div style="flex:1;">
        <strong>[${roles[slotIdx]}] ${p.name} ${tagText}</strong>
        <div style="font-size:11px; color:#aaa; margin-top:2px;">
          ROZ ${general.decision} | SÍL ${general.strength} | DOC ${general.punctuality} | 
          STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | KLI ${attack.dribbling} | 
          OBR ${defense.defending} | POZ ${defense.positioning} | CHY ${defense.goalkeeping}
        </div>
      </div>
      <button class="edit-player-btn" title="Upravit jméno a atributy hráče">✎</button>
    `;

    div.addEventListener('click', (e) => {
      if (e.target.classList.contains('edit-player-btn')) {
        openPlayerEditor(rosterIdx);
        return;
      }
      state.selectedStarterSlot = isSelected ? null : slotIdx;
      renderPrematchLineup();
    });
    container.appendChild(div);
  });

  state.userTeam.roster.forEach((p, rosterIdx) => {
    if (state.activeRosterIndices.includes(rosterIdx)) return;
    const { general, attack, defense } = p.stats;
    const tagText = p.roleTag ? `(${p.roleTag})` : '';
    const div = document.createElement('div');
    div.className = 'roster-item bench';
    div.title = state.selectedStarterSlot !== null
      ? `Vyměnit za pozici ${roles[state.selectedStarterSlot]}`
      : 'Klikni pro nasazení do základní sestavy';

    div.innerHTML = `
      <div style="flex:1;">
        <span>[Lavička] ${p.name} ${tagText} ⇄</span>
        <div style="font-size:11px; color:#888; margin-top:2px;">
          ROZ ${general.decision} | SÍL ${general.strength} | DOC ${general.punctuality} | 
          STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | KLI ${attack.dribbling} | 
          OBR ${defense.defending} | POZ ${defense.positioning} | CHY ${defense.goalkeeping}
        </div>
      </div>
      <button class="edit-player-btn" title="Upravit jméno a atributy hráče">✎</button>
    `;

    div.addEventListener('click', (e) => {
      if (e.target.classList.contains('edit-player-btn')) {
        openPlayerEditor(rosterIdx);
        return;
      }
      if (state.selectedStarterSlot !== null) {
        state.activeRosterIndices[state.selectedStarterSlot] = rosterIdx;
        state.selectedStarterSlot = null;
      } else {
        state.activeRosterIndices.shift();
        state.activeRosterIndices.push(rosterIdx);
      }
      saveSeason();
      renderPrematchLineup();
    });
    container.appendChild(div);
  });
}

function openPlayerEditor(rosterIdx) {
  const p = state.userTeam.roster[rosterIdx];
  if (!p) return;

  state.editingRosterIdx = rosterIdx;
  document.getElementById('modal-player-title').innerText = `Úprava hráče: ${p.name}`;
  document.getElementById('mod-p-name').value = p.name;
  document.getElementById('mod-p-role').value = p.roleTag || '';

  document.getElementById('mod-p-dec-speed').value = p.stats.general.decisionSpeed;
  document.getElementById('mod-p-dec-acc').value = p.stats.general.decisionAccuracy;
  document.getElementById('mod-p-str').value = p.stats.general.strength;
  document.getElementById('mod-p-punc').value = p.stats.general.punctuality;

  document.getElementById('mod-p-shot-acc').value = p.stats.attack.shootingAccuracy;
  document.getElementById('mod-p-shot-pow').value = p.stats.attack.shootingPower;
  document.getElementById('mod-p-pass').value = p.stats.attack.passingAccuracy;
  document.getElementById('mod-p-drib').value = p.stats.attack.dribbling;

  document.getElementById('mod-p-def').value = p.stats.defense.defending;
  document.getElementById('mod-p-pos').value = p.stats.defense.positioning;
  document.getElementById('mod-p-gk').value = p.stats.defense.goalkeeping;

  document.getElementById('player-modal').style.display = 'flex';
}

function savePlayerEdits() {
  const idx = state.editingRosterIdx;
  if (idx === null) return;
  const p = state.userTeam.roster[idx];

  const oldName = p.name;
  const newName = document.getElementById('mod-p-name').value.trim() || oldName;
  const newRole = document.getElementById('mod-p-role').value || null;
  const clamp = (val) => Math.max(40, Math.min(99, Number(val) || 75));

  const decSpeed = clamp(document.getElementById('mod-p-dec-speed').value);
  const decAcc = clamp(document.getElementById('mod-p-dec-acc').value);

  p.name = newName;
  p.roleTag = newRole;
  p.stats.general.decisionSpeed = decSpeed;
  p.stats.general.decisionAccuracy = decAcc;
  p.stats.general.decision = Math.round((decSpeed + decAcc) / 2);
  p.stats.general.strength = clamp(document.getElementById('mod-p-str').value);
  p.stats.general.punctuality = clamp(document.getElementById('mod-p-punc').value);

  p.stats.attack.shootingAccuracy = clamp(document.getElementById('mod-p-shot-acc').value);
  p.stats.attack.shootingPower = clamp(document.getElementById('mod-p-shot-pow').value);
  p.stats.attack.passingAccuracy = clamp(document.getElementById('mod-p-pass').value);
  p.stats.attack.dribbling = clamp(document.getElementById('mod-p-drib').value);

  p.stats.defense.defending = clamp(document.getElementById('mod-p-def').value);
  p.stats.defense.positioning = clamp(document.getElementById('mod-p-pos').value);
  p.stats.defense.goalkeeping = clamp(document.getElementById('mod-p-gk').value);

  if (oldName !== newName && league.playerStats[`${state.userTeam.id}_${oldName}`]) {
    const oldStat = league.playerStats[`${state.userTeam.id}_${oldName}`];
    oldStat.name = newName;
    league.playerStats[`${state.userTeam.id}_${newName}`] = oldStat;
    delete league.playerStats[`${state.userTeam.id}_${oldName}`];
  }

  document.getElementById('player-modal').style.display = 'none';
  state.editingRosterIdx = null;
  saveSeason();
  renderLeagueHub();
}
function openRoundOverview(mode, nextMatch = null) {
  const isPreview = mode === 'preview';
  const titleEl = document.getElementById('round-overview-title');
  const subEl = document.getElementById('round-overview-subtitle');
  const listEl = document.getElementById('round-matches-list');
  const continueBtn = document.getElementById('btn-round-continue');

  listEl.innerHTML = '';

  if (isPreview) {
    const roundNum = league.currentRound + 1;
    const roundMatches = league.schedule[league.currentRound] || [];

    titleEl.innerText = `📅 Rozpis ${roundNum}. kola`;
    subEl.innerText = 'Přehled všech utkání před výkopem';
    continueBtn.innerText = 'Pokračovat do taktické kabiny ➔';

    roundMatches.forEach(m => {
      const home = seasonTeams.find(t => t.id === m.home);
      const away = seasonTeams.find(t => t.id === m.away);
      const isUser = m.home === state.userTeam.id || m.away === state.userTeam.id;

      const row = document.createElement('div');
      row.style.cssText = `
        display:flex; justify-content:space-between; align-items:center;
        padding:12px 16px; border-radius:8px;
        background:${isUser ? '#243428' : '#1b1b1b'};
        border:1px solid ${isUser ? '#2e8b57' : '#333'};
      `;
      row.innerHTML = `
        <div style="flex:1; text-align:right; font-weight:bold; color:${home.colors.primary};">
          ${home.name} (${home.shortName})
        </div>
        <div style="padding:0 18px; color:#aaa; font-weight:bold;">VS</div>
        <div style="flex:1; text-align:left; font-weight:bold; color:${away.colors.primary};">
          ${away.name} (${away.shortName})
        </div>
      `;
      listEl.appendChild(row);
    });

    continueBtn.onclick = () => startMatch(nextMatch);
  } else {
    const data = league.lastRoundResults;
    titleEl.innerText = `📊 Výsledky ${data.roundNumber}. kola`;
    subEl.innerText = 'Konečné výsledky všech utkání tohoto kola';
    continueBtn.innerText = 'Zpět do ligové tabulky ➔';

    data.matches.forEach(m => {
      const row = document.createElement('div');
      row.style.cssText = `
        display:flex; flex-direction:column; gap:4px;
        padding:12px 16px; border-radius:8px;
        background:${m.isUserMatch ? '#243428' : '#1b1b1b'};
        border:1px solid ${m.isUserMatch ? '#2e8b57' : '#333'};
      `;
      const scorersHtml = m.scorers.length > 0
        ? `<div style="text-align:center; font-size:11.5px; color:#bbb;">⚽ ${m.scorers.join(', ')}</div>`
        : '';

      row.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div style="flex:1; text-align:right; font-weight:bold; color:${m.homeColor};">
            ${m.homeName} (${m.homeShort})
          </div>
          <div style="padding:2px 14px; margin:0 12px; background:#111; border-radius:6px; font-size:16px; font-weight:bold; color:#ffeb3b;">
            ${m.homeGoals} : ${m.awayGoals}
          </div>
          <div style="flex:1; text-align:left; font-weight:bold; color:${m.awayColor};">
            ${m.awayName} (${m.awayShort})
          </div>
        </div>
        ${scorersHtml}
      `;
      listEl.appendChild(row);
    });

    continueBtn.onclick = () => {
      renderLeagueHub();
      showScreen('screen-league');
    };
  }

  showScreen('screen-round-overview');
}
function startMatch(matchInfo) {
  state.mode = 'league';
  state.userIsHome = matchInfo.home === state.userTeam.id;
  const oppId = state.userIsHome ? matchInfo.away : matchInfo.home;
  state.opponentTeam = seasonTeams.find(t => t.id === oppId);
  state.blueActiveRosterIndices = [0, 1, 2, 3];

  const latePlayers = [];
  state.activeRosterIndices.forEach((rosterIdx, slotIdx) => {
    const p = state.userTeam.roster[rosterIdx];
    const missChance = Math.max(0, (78 - p.stats.general.punctuality) * 0.03);
    if (Math.random() < missChance) {
      const subIdx = state.userTeam.roster.findIndex((_, idx) => !state.activeRosterIndices.includes(idx));
      if (subIdx !== -1) {
        latePlayers.push(`${p.name} (dochvilnost ${p.stats.general.punctuality}) nestihl začátek! Zaskakuje ${state.userTeam.roster[subIdx].name}.`);
        state.activeRosterIndices[slotIdx] = subIdx;
      }
    }
  });

  if (latePlayers.length > 0) {
    alert('Pozdní příchod na zápas!\n\n' + latePlayers.join('\n'));
  }

  openPrematchRoom();
}

let preSelectedSlotP1 = null;
let preSelectedSlotP2 = null;

function syncTacticButtonsUI() {
  ['red', 'blue'].forEach(team => {
    const settings = team === 'red' ? state.redSettings : state.blueSettings;

    document.querySelectorAll(`.pre-form-btn[data-team="${team}"], .form-btn[data-team="${team}"]`).forEach(b => {
      b.classList.toggle('active', b.dataset.form === settings.formation);
    });
    document.querySelectorAll(`.pre-tactic-btn[data-team="${team}"], .tactic-btn[data-team="${team}"]`).forEach(b => {
      b.classList.toggle('active', b.dataset.tactic === settings.tactic);
    });
    document.querySelectorAll(`.pre-style-btn[data-team="${team}"], .style-btn[data-team="${team}"]`).forEach(b => {
      b.classList.toggle('active', b.dataset.style === settings.playStyle);
    });
  });
}

function openPrematchRoom() {
  preSelectedSlotP1 = null;
  preSelectedSlotP2 = null;

  const isLocalDraft = state.mode === 'draft';
  const isOnlineDraft = state.mode === 'online_draft';
  const isGuest = isOnlineDraft && network.role === 'guest';

  document.getElementById('prematch-teams-banner').innerHTML = `
    <span style="color:${state.userTeam.colors.primary}">${state.userTeam.name} (${state.userTeam.shortName})</span>
    &nbsp;vs&nbsp;
    <span style="color:${state.opponentTeam.colors.primary}">${state.opponentTeam.name} (${state.opponentTeam.shortName})</span>
  `;

  document.getElementById('prematch-p1-title').innerText = `${state.userTeam.name} – Taktika & Sestava`;
  document.getElementById('prematch-p1-title').style.color = state.userTeam.colors.primary;

  document.getElementById('prematch-p2-title').innerText = `${state.opponentTeam.name} – Taktika & Sestava`;
  document.getElementById('prematch-p2-title').style.color = state.opponentTeam.colors.primary;

  const p1Card = document.getElementById('prematch-card-p1');
  const p2Controls = document.getElementById('prematch-p2-controls');
  const kickoffBtn = document.getElementById('btn-prematch-kickoff');

  if (isOnlineDraft) {
    p1Card.style.opacity = isGuest ? '0.65' : '1';
    p2Controls.style.display = isGuest ? 'flex' : 'none';
    document.getElementById('prematch-p2-hint').innerText = isGuest
      ? 'Nastav svou taktiku a základní sestavu:'
      : 'Sestava soupeře (nastavuje Manažer 2):';
    kickoffBtn.disabled = isGuest;
    kickoffBtn.style.opacity = isGuest ? '0.6' : '1';
    kickoffBtn.innerText = isGuest ? 'Čekám na zahájení Hostem...' : '⚽ Zahájit zápas';
  } else {
    p1Card.style.opacity = '1';
    p2Controls.style.display = isLocalDraft ? 'flex' : 'none';
    document.getElementById('prematch-p2-hint').innerText = isLocalDraft
      ? 'Manažer 2 – klikni na hráče pro úpravu sestavy:'
      : 'Předpokládaná sestava soupeře:';
    kickoffBtn.disabled = false;
    kickoffBtn.style.opacity = '1';
    kickoffBtn.innerText = '⚽ Zahájit zápas';
  }

  syncTacticButtonsUI();
  renderPrematchRoom();
  showScreen('screen-prematch');
}

function renderPrematchRoom() {
  const isLocalDraft = state.mode === 'draft';
  const isOnlineDraft = state.mode === 'online_draft';
  const isGuest = isOnlineDraft && network.role === 'guest';
  const roles = ['GK / 1', 'DEF / 2', 'DEF / 3', 'FWD / 4'];

  const renderTeamBox = (containerId, teamObj, activeIndices, canEdit, selectedSlot, onSelectSlot, onSwapBench) => {
    const el = document.getElementById(containerId);
    el.innerHTML = '';

    activeIndices.forEach((rosterIdx, slotIdx) => {
      const p = teamObj.roster[rosterIdx];
      const { general, attack, defense } = p.stats;
      const isSel = canEdit && selectedSlot === slotIdx;
      const div = document.createElement('div');
      div.className = `roster-item starter ${isSel ? 'selected-slot' : ''}`;
      div.style.cursor = canEdit ? 'pointer' : 'default';
      div.innerHTML = `
        <div>
          <strong>[${roles[slotIdx]}] ${p.name}</strong>
          <div style="font-size:11px; color:#aaa; margin-top:2px;">
            ROZ ${general.decision} | SÍL ${general.strength} | STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | OBR ${defense.defending} | CHY ${defense.goalkeeping}
          </div>
        </div>
      `;
      if (canEdit) {
        div.addEventListener('click', () => onSelectSlot(isSel ? null : slotIdx));
      }
      el.appendChild(div);
    });

    teamObj.roster.forEach((p, rosterIdx) => {
      if (activeIndices.includes(rosterIdx)) return;
      const { general, attack, defense } = p.stats;
      const div = document.createElement('div');
      div.className = 'roster-item bench';
      div.style.cursor = canEdit ? 'pointer' : 'default';
      div.innerHTML = `
        <div>
          <span>[Lavička] ${p.name} ${canEdit ? '⇄' : ''}</span>
          <div style="font-size:11px; color:#888; margin-top:2px;">
            ROZ ${general.decision} | SÍL ${general.strength} | STŘ ${attack.shootingAccuracy}/${attack.shootingPower} | PŘI ${attack.passingAccuracy} | OBR ${defense.defending} | CHY ${defense.goalkeeping}
          </div>
        </div>
      `;
      if (canEdit) {
        div.addEventListener('click', () => onSwapBench(rosterIdx));
      }
      el.appendChild(div);
    });
  };

  renderTeamBox(
    'prematch-squad-p1',
    state.userTeam,
    state.activeRosterIndices,
    !isGuest,
    preSelectedSlotP1,
    (slot) => { preSelectedSlotP1 = slot; renderPrematchRoom(); },
    (benchIdx) => {
      const targetSlot = preSelectedSlotP1 !== null ? preSelectedSlotP1 : 0;
      state.activeRosterIndices[targetSlot] = benchIdx;
      preSelectedSlotP1 = null;
      saveSeason();
      renderPrematchRoom();
    }
  );

  const canEditP2 = isLocalDraft || isGuest;
  renderTeamBox(
    'prematch-squad-p2',
    state.opponentTeam,
    state.blueActiveRosterIndices,
    canEditP2,
    preSelectedSlotP2,
    (slot) => { preSelectedSlotP2 = slot; renderPrematchRoom(); },
    (benchIdx) => {
      const targetSlot = preSelectedSlotP2 !== null ? preSelectedSlotP2 : 0;
      state.blueActiveRosterIndices[targetSlot] = benchIdx;
      preSelectedSlotP2 = null;
      if (isGuest) {
        network.send('REMOTE_PRE_LINEUP', { indices: state.blueActiveRosterIndices });
      }
      renderPrematchRoom();
    }
  );
}

function launchMatchCommon(broadcast = true) {
  const isLocalDraft = state.mode === 'draft';
  const isOnlineDraft = state.mode === 'online_draft';

  if (broadcast && isOnlineDraft && network.role === 'host') {
    network.send('START_ONLINE_MATCH', {});
  }

  document.getElementById('home-team-label').innerText = state.userTeam.shortName;
  document.getElementById('home-team-label').style.color = state.userTeam.colors.primary;
  document.getElementById('away-team-label').innerText = state.opponentTeam.shortName;
  document.getElementById('away-team-label').style.color = state.opponentTeam.colors.primary;

  document.getElementById('p1-controls-label').innerText = `${state.userTeam.name}:`;
  document.getElementById('p1-controls-label').style.color = state.userTeam.colors.primary;

  const p1Controls = document.getElementById('controls');
  const p2Controls = document.getElementById('controls-p2');
  const speedControls = document.getElementById('speed-controls');

  if (isOnlineDraft) {
    const isGuest = network.role === 'guest';
    p1Controls.style.display = isGuest ? 'none' : 'flex';
    p2Controls.style.display = isGuest ? 'flex' : 'none';
    speedControls.style.display = isGuest ? 'none' : 'flex';
    document.getElementById('p2-controls-label').innerText = `${state.opponentTeam.name}:`;
    document.getElementById('p2-controls-label').style.color = state.opponentTeam.colors.primary;
    document.getElementById('blue-tactic-info').innerText = 'Online 1v1 Duel';
    document.getElementById('blue-coach-thought').innerText = 'Oba týmy řídí živí manažeři';
  } else {
    p1Controls.style.display = 'flex';
    speedControls.style.display = 'flex';
    p2Controls.style.display = isLocalDraft ? 'flex' : 'none';
    if (isLocalDraft) {
      document.getElementById('p2-controls-label').innerText = `${state.opponentTeam.name}:`;
      document.getElementById('p2-controls-label').style.color = state.opponentTeam.colors.primary;
      document.getElementById('blue-tactic-info').innerText = 'Ovládá Manažer 2';
      document.getElementById('blue-coach-thought').innerText = 'Ruční taktické pokyny hráče 2';
    }
  }

  syncTacticButtonsUI();

  state.score = { red: 0, blue: 0 };
  state.matchHalf = 1;
  state.elapsedTime = 0;
  state.redSide = 'left';
  state.kickoffTeam = 'red';
  state.matchPhase = 'playing';
  state.lastTimestamp = null;
  state.benchStamina = {};
  state.blueBenchStamina = {};

  state.userTeam.roster.forEach((_, idx) => { state.benchStamina[idx] = 100; });
  state.opponentTeam.roster.forEach((_, idx) => { state.blueBenchStamina[idx] = 100; });

  stats.reset();
  aiCoach.decisionCooldown = 0;

  document.getElementById('half-badge').innerText = '1. POLOČAS';
  showScreen('screen-match');
  spawnPlayers();
  updateMatchUI();
}


function spawnPlayers() {
  players = [];
  state.activeRosterIndices.forEach(rosterIdx => {
    const pData = state.userTeam.roster[rosterIdx];
    const p = new Player(0, 0, 'red', 'MID', 0, 0, pData, state.userTeam.colors);
    p.rosterIdx = rosterIdx;
    p.stamina = state.benchStamina[rosterIdx] ?? 100;
    players.push(p);
  });

  state.blueActiveRosterIndices.forEach(rosterIdx => {
    const pData = state.opponentTeam.roster[rosterIdx];
    const p = new Player(0, 0, 'blue', 'MID', 0, 0, pData, state.opponentTeam.colors);
    p.rosterIdx = rosterIdx;
    p.stamina = state.blueBenchStamina[rosterIdx] ?? 100;
    players.push(p);
  });

  resetPositionsKeepStamina(state.kickoffTeam);
}

function applyFormation(team, formationKey, snap = false) {
  const layout = FORMATIONS[formationKey];
  const teamPlayers = players.filter(p => p.team === team);
  const w = PITCH.WIDTH - PITCH.PADDING * 2;
  const h = PITCH.HEIGHT - PITCH.PADDING * 2;
  const teamSide = team === 'red' ? state.redSide : (state.redSide === 'left' ? 'right' : 'left');

  teamPlayers.forEach((p, idx) => {
    const slot = layout[idx];
    p.side = teamSide;
    p.role = slot.role;
    p.homeX = teamSide === 'left' ? PITCH.PADDING + slot.rx * w : PITCH.WIDTH - PITCH.PADDING - slot.rx * w;
    p.homeY = PITCH.PADDING + slot.ry * h;

    if (snap) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
    }
  });
}

function resetPositionsKeepStamina(kickoffTeam = null) {
  state.kickoffTeam = kickoffTeam;
  stats.clearTouches();
  ball.x = PITCH.WIDTH / 2;
  ball.y = PITCH.HEIGHT / 2;
  ball.vx = 0;
  ball.vy = 0;

  applyFormation('red', state.redSettings.formation, true);
  applyFormation('blue', state.blueSettings.formation, true);

  const centerX = PITCH.WIDTH / 2;
  const centerY = PITCH.HEIGHT / 2;

  players.forEach(p => {
    const dir = p.side === 'left' ? 1 : -1;
    const maxOwnX = centerX - (p.radius + 10) * dir;
    if ((p.x - maxOwnX) * dir > 0) {
      p.x = maxOwnX;
    }

    if (kickoffTeam && p.team !== kickoffTeam) {
      const distFromCenter = Math.hypot(p.x - centerX, p.y - centerY);
      const minOutside = PITCH.CENTER_CIRCLE_RADIUS + p.radius + 8;
      if (distFromCenter < minOutside) {
        p.x = centerX - minOutside * dir;
      }
    }
  });

  if (kickoffTeam) {
    const teamPlayers = players.filter(p => p.team === kickoffTeam);
    const kicker = teamPlayers[teamPlayers.length - 1];
    const dir = kicker.side === 'left' ? 1 : -1;
    kicker.x = centerX - 24 * dir;
    kicker.y = centerY;
    kicker.vx = 0;
    kicker.vy = 0;
  }
}




function updateMatchUI() {
  document.getElementById('scoreRed').innerText = state.score.red;
  document.getElementById('scoreBlue').innerText = state.score.blue;

  const mins = Math.floor(state.elapsedTime / 60);
  const secs = Math.floor(state.elapsedTime % 60);
  document.getElementById('time-display').innerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  stats.renderUI();

  const myTeamKey = (state.mode === 'online_draft' && network.role === 'guest') ? 'blue' : 'red';
  const bar = document.getElementById('live-squad-bar');
  bar.innerHTML = '';
  players.filter(p => p.team === myTeamKey).forEach(p => {
    const stam = Math.round(p.stamina);
    const color = stam > 65 ? '#2e8b57' : (stam > 45 ? '#e6a100' : '#d9381e');
    bar.innerHTML += `
      <div class="live-player-pill">
        <div style="display:flex; justify-content:space-between;">
          <strong>${p.name} (${p.role})</strong>
          <span>${stam}%</span>
        </div>
        <div class="stamina-track">
          <div class="stamina-fill" style="width:${stam}%; background:${color}"></div>
        </div>
      </div>
    `;
  });
}

function openMatchOverlay(phase, title, text, btnText, allowSubs) {
  state.matchPhase = phase;
  state.selectedPitchSlot = null;
  state.selectedPitchSlotP2 = null;

  document.getElementById('overlay-title').innerText = title;
  document.getElementById('overlay-text').innerText = text;
  document.getElementById('overlay-btn').innerText = btnText;

  const subPanel = document.getElementById('sub-panel');
  const subPanelP2 = document.getElementById('sub-panel-p2');
  const isOnline = state.mode === 'online_draft';

  if (allowSubs) {
    if (isOnline && network.role === 'guest') {
      subPanel.style.display = 'none';
      subPanelP2.style.display = 'grid';
      document.getElementById('sub-p2-title').innerText = `${state.opponentTeam.name} – Na hřišti`;
      renderSubstitutionLists('blue');
    } else if (isOnline && network.role === 'host') {
      subPanel.style.display = 'grid';
      subPanelP2.style.display = 'none';
      document.getElementById('sub-p1-title').innerText = `${state.userTeam.name} – Na hřišti`;
      renderSubstitutionLists('red');
    } else {
      subPanel.style.display = 'grid';
      document.getElementById('sub-p1-title').innerText = `${state.userTeam.name} – Na hřišti`;
      renderSubstitutionLists('red');

      if (state.mode === 'draft') {
        subPanelP2.style.display = 'grid';
        document.getElementById('sub-p2-title').innerText = `${state.opponentTeam.name} – Na hřišti`;
        renderSubstitutionLists('blue');
      } else {
        subPanelP2.style.display = 'none';
      }
    }
  } else {
    subPanel.style.display = 'none';
    subPanelP2.style.display = 'none';
  }

  document.getElementById('overlay').style.display = 'flex';
}

function performSubstitution(team, slotIdx, rosterIdx) {
  const isRed = team === 'red';
  const teamPlayers = players.filter(p => p.team === team);
  const activeIndices = isRed ? state.activeRosterIndices : state.blueActiveRosterIndices;
  const benchStam = isRed ? state.benchStamina : state.blueBenchStamina;
  const fullRoster = isRed ? state.userTeam.roster : state.opponentTeam.roster;

  const outgoingPlayer = teamPlayers[slotIdx];
  const pData = fullRoster[rosterIdx];
  if (!outgoingPlayer || !pData) return;

  benchStam[outgoingPlayer.rosterIdx] = outgoingPlayer.stamina;
  activeIndices[slotIdx] = rosterIdx;
  outgoingPlayer.rosterIdx = rosterIdx;
  outgoingPlayer.replacePlayerData(pData, benchStam[rosterIdx] ?? 100);
}

function renderSubstitutionLists(team = 'red') {
  const isRed = team === 'red';
  const activeList = document.getElementById(isRed ? 'sub-active-list' : 'sub-active-list-p2');
  const benchList = document.getElementById(isRed ? 'sub-bench-list' : 'sub-bench-list-p2');
  activeList.innerHTML = '';
  benchList.innerHTML = '';

  const teamPlayers = players.filter(p => p.team === team);
  const activeIndices = isRed ? state.activeRosterIndices : state.blueActiveRosterIndices;
  const benchStam = isRed ? state.benchStamina : state.blueBenchStamina;
  const fullRoster = isRed ? state.userTeam.roster : state.opponentTeam.roster;
  const selectedSlot = isRed ? state.selectedPitchSlot : state.selectedPitchSlotP2;

  teamPlayers.forEach((p, slotIdx) => {
    const div = document.createElement('div');
    div.className = `sub-card ${selectedSlot === slotIdx ? 'selected' : ''}`;
    div.innerHTML = `<span>[${p.role}] ${p.name}</span><span>Kondice: ${Math.round(p.stamina)}%</span>`;
    div.addEventListener('click', () => {
      if (isRed) state.selectedPitchSlot = slotIdx;
      else state.selectedPitchSlotP2 = slotIdx;
      renderSubstitutionLists(team);
    });
    activeList.appendChild(div);
  });

  fullRoster.forEach((pData, rosterIdx) => {
    if (activeIndices.includes(rosterIdx)) return;
    const stam = Math.round(benchStam[rosterIdx] ?? 100);
    const { general, attack, defense } = pData.stats;
    const div = document.createElement('div');
    div.className = 'sub-card';
    div.innerHTML = `
      <div>
        <strong>${pData.name}</strong>
        <div style="font-size:11px; color:#aaa;">ROZ ${general.decision} | STŘ ${attack.shootingAccuracy} | OBR ${defense.defending} | CHY ${defense.goalkeeping}</div>
      </div>
      <span>${stam}%</span>
    `;
    div.addEventListener('click', () => {
      const curSlot = isRed ? state.selectedPitchSlot : state.selectedPitchSlotP2;
      if (curSlot === null) {
        alert('Nejdříve klikni vlevo na hráče na hřišti, kterého chceš vystřídat.');
        return;
      }

      performSubstitution(team, curSlot, rosterIdx);

      if (state.mode === 'online_draft' && network.role === 'guest') {
        network.send('REMOTE_SUB', { slotIdx: curSlot, rosterIdx });
      }

      if (isRed) state.selectedPitchSlot = null;
      else state.selectedPitchSlotP2 = null;

      renderSubstitutionLists(team);
      updateMatchUI();
    });
    benchList.appendChild(div);
  });
}

function updateClock(dt) {
  if (state.matchPhase !== 'playing' || state.gameSpeed === 0) return;

  state.elapsedTime += dt * state.gameSpeed;

  if (state.elapsedTime >= MATCH.HALF_DURATION) {
    state.elapsedTime = MATCH.HALF_DURATION;
    updateMatchUI();

    if (state.matchHalf === 1) {
      players.forEach(p => {
        p.stamina = Math.min(100, p.stamina + 15);
      });
      openMatchOverlay(
        'halftime',
        `Poločas (${state.userTeam.shortName} ${state.score.red} - ${state.score.blue} ${state.opponentTeam.shortName})`,
        'Výměna stran! Hráči si odpočinuli (+15 % kondice). Můžete vystřídat před 2. poločasem.',
        'Spustit 2. poločas',
        true
      );
    } else {
      const msg = state.score.red > state.score.blue
        ? `Vítězí ${state.userTeam.name}!`
        : (state.score.red < state.score.blue ? `Vítězí ${state.opponentTeam.name}!` : 'Remíza!');
      const btnLabel = (state.mode === 'draft' || state.mode === 'online_draft')
        ? 'Zpět do Draftu / Menu'
        : 'Zapsat výsledek a zpět do ligy';
      openMatchOverlay(
        'fulltime',
        `Konec zápasu – ${msg}`,
        `Výsledek: ${state.userTeam.name} ${state.score.red} - ${state.score.blue} ${state.opponentTeam.name}`,
        btnLabel,
        false
      );
    }
    return;
  }
  updateMatchUI();
}

function getCurrentTotalMatchSeconds() {
  return (state.matchHalf - 1) * MATCH.HALF_DURATION + state.elapsedTime;
}

function stepSimulation() {
  const redTeam = players.filter(p => p.team === 'red');
  const blueTeam = players.filter(p => p.team === 'blue');
  const matchSeconds = getCurrentTotalMatchSeconds();

  stats.updatePossession(ball, players);

  if (state.mode === 'league') {
    aiCoach.evaluate(state, stats, applyFormation);
  }

  const activeKickoff = state.kickoffTeam;
  let kickoffCompleted = false;

  const kickoffTeamPlayers = activeKickoff ? players.filter(p => p.team === activeKickoff) : [];
  const designatedKicker = kickoffTeamPlayers.length > 0 ? kickoffTeamPlayers[kickoffTeamPlayers.length - 1] : null;

  players.forEach(p => {
    const isRed = p.team === 'red';
    const isKicker = (p === designatedKicker);

    const kickResult = p.think(
      ball,
      isRed ? redTeam : blueTeam,
      isRed ? blueTeam : redTeam,
      isRed ? state.redSettings : state.blueSettings,
      activeKickoff,
      isKicker
    );

    if (kickResult) {
      ball.lastTouchPlayer = p;
      stats.recordTouch(p, matchSeconds);
      stats.recordAction(p.team, kickResult.actionType);
      renderer.setPassVisual(kickResult.visual);
      if (kickResult.kickedOff) {
        kickoffCompleted = true;
      }
    }

    p.update(PHYSICS.FRICTION);
    p.enforceKickoffRules(activeKickoff, isKicker);
  });

  if (kickoffCompleted) {
    state.kickoffTeam = null;
  }

  ball.update(PHYSICS.BALL_FRICTION);

  for (let i = 0; i < players.length; i++) {
    const col = resolveCollision(players[i], ball, PHYSICS.PLAYER_BALL_BOUNCE);
    if (col.collided) {
      ball.lastTouchPlayer = players[i];
      stats.recordTouch(players[i], matchSeconds);
    }
    for (let j = i + 1; j < players.length; j++) {
      resolveCollision(players[i], players[j], PHYSICS.PLAYER_PLAYER_BOUNCE);
    }
  }

  if (state.kickoffTeam && Math.hypot(ball.x - PITCH.WIDTH / 2, ball.y - PITCH.HEIGHT / 2) > 4) {
    state.kickoffTeam = null;
  }

  players.forEach(p => p.enforceKickoffRules(state.kickoffTeam, p === designatedKicker));

  const goalScorer = checkBoundaries(ball, players, state.redSide);
  if (goalScorer) {
    state.score[goalScorer]++;

    const teamShortNames = {
      red: state.userTeam.shortName,
      blue: state.opponentTeam.shortName
    };
    const goalInfo = stats.registerGoal(goalScorer, matchSeconds, teamShortNames);
    updateMatchUI();

    const nextKickoff = goalScorer === 'red' ? 'blue' : 'red';
    state.kickoffTeam = nextKickoff;

    let goalDesc = `Střelec: ${goalInfo.scorer}`;
    if (goalInfo.isOwnGoal) {
      goalDesc = `Vlastní gól: ${goalInfo.scorer} (VG)`;
    } else if (goalInfo.assister) {
      goalDesc += ` (Asistence: ${goalInfo.assister})`;
    }

    openMatchOverlay(
      'goal_pause',
      `GÓL! ${goalInfo.teamShort} (${state.score.red} : ${state.score.blue})`,
      `${goalDesc} | Rozehrávat bude ${teamShortNames[nextKickoff]}.`,
      'Rozehrát ze středu',
      true
    );
  }
}



function skipCurrentHalf() {
  if (state.matchPhase !== 'playing') return;

  while (state.elapsedTime < MATCH.HALF_DURATION && state.matchPhase === 'playing') {
    state.elapsedTime += FIXED_DT;
    stepSimulation();

    if (state.matchPhase === 'goal_pause') {
      document.getElementById('overlay').style.display = 'none';
      resetPositionsKeepStamina(state.kickoffTeam);
      state.matchPhase = 'playing';
    }
  }

  state.elapsedTime = MATCH.HALF_DURATION;
  updateClock(0);
}

let timeAccumulator = 0;

function gameLoop(timestamp) {
  if (!state.lastTimestamp) state.lastTimestamp = timestamp;
  const frameDt = Math.min(0.1, (timestamp - state.lastTimestamp) / 1000);
  state.lastTimestamp = timestamp;

  const isGuestOnline = state.mode === 'online_draft' && network.role === 'guest';

  if (!isGuestOnline && state.matchPhase === 'playing' && state.gameSpeed > 0) {
    timeAccumulator += frameDt * state.gameSpeed;

    while (timeAccumulator >= FIXED_DT && state.matchPhase === 'playing') {
      timeAccumulator -= FIXED_DT;
      updateClock(FIXED_DT);

      if (state.matchPhase === 'playing') {
        stepSimulation();
      }
    }
  } else {
    timeAccumulator = 0;
  }

  if (state.matchPhase !== 'idle') {
    renderer.render(players, ball);

    if (state.mode === 'online_draft' && network.role === 'host') {
      netSyncCounter++;
      if (netSyncCounter % 2 === 0) {
        network.send('WORLD_STATE', buildWorldSnapshot());
      }
    }
  }

  requestAnimationFrame(gameLoop);
}

function proceedOverlayAction(broadcast = true) {
  document.getElementById('overlay').style.display = 'none';

  if (broadcast && state.mode === 'online_draft') {
    network.send('OVERLAY_CONTINUE', {});
  }

  if (state.matchPhase === 'goal_pause') {
    timeAccumulator = 0;
    resetPositionsKeepStamina(state.kickoffTeam);
    state.matchPhase = 'playing';
  } else if (state.matchPhase === 'halftime') {
    state.matchHalf = 2;
    state.elapsedTime = 0;
    state.redSide = 'right';
    timeAccumulator = 0;
    document.getElementById('half-badge').innerText = '2. POLOČAS';
    resetPositionsKeepStamina('red');
    state.matchPhase = 'playing';
  } else if (state.matchPhase === 'fulltime') {
    state.matchPhase = 'idle';

    if (state.mode === 'online_draft') {
      openDraftMode(true);
    } else if (state.mode === 'draft') {
      openDraftMode(false);
    } else {
      const homeGoals = state.userIsHome ? state.score.red : state.score.blue;
      const awayGoals = state.userIsHome ? state.score.blue : state.score.red;
      league.completeRound(homeGoals, awayGoals, stats.goalEvents, state.userTeam.id, state.opponentTeam.id);
      saveSeason();

      openRoundOverview('results');
    }
  }
}


function setupEventListeners() {
  document.getElementById('btn-open-online').addEventListener('click', () => {
    document.getElementById('host-room-box').style.display = 'none';
    document.getElementById('guest-status').innerText = '';
    showScreen('screen-online-lobby');
  });

  document.getElementById('btn-online-back').addEventListener('click', () => {
    network.disconnect();
    state.mode = 'league';
    showScreen('screen-select');
  });

  document.getElementById('btn-host-create').addEventListener('click', () => {
    const roomBox = document.getElementById('host-room-box');
    const codeEl = document.getElementById('host-room-code');
    const statusEl = document.getElementById('host-status');
    roomBox.style.display = 'block';
    codeEl.innerText = 'Generuji...';
    statusEl.innerText = 'Připojuji se k signalizačnímu serveru...';

    network.createRoom(
      (roomId) => {
        codeEl.innerText = roomId;
        statusEl.innerText = 'Místnost připravena! Pošli tento kód soupeři a čekej na připojení...';
      },
      (err) => {
        statusEl.innerText = `Chyba připojení: ${err.type || err}`;
      }
    );
  });

  document.getElementById('host-room-code').addEventListener('click', () => {
    const code = document.getElementById('host-room-code').innerText;
    if (code && code.startsWith('HM-')) {
      navigator.clipboard?.writeText(code);
      document.getElementById('host-status').innerText = `Kód ${code} zkopírován do schránky! Čekám na soupeře...`;
    }
  });

  document.getElementById('btn-guest-join').addEventListener('click', () => {
    const code = document.getElementById('join-room-input').value.trim();
    const statusEl = document.getElementById('guest-status');
    if (!code) {
      statusEl.innerText = 'Zadej platný kód místnosti (např. HM-4821).';
      return;
    }

    network.joinRoom(
      code,
      (msg) => { statusEl.innerText = msg; },
      (err) => { statusEl.innerText = `Nepodařilo se připojit: ${err.type || err}`; }
    );
  });

  document.getElementById('btn-open-draft').addEventListener('click', () => openDraftMode(false));

  document.getElementById('btn-draft-back').addEventListener('click', () => {
    if (state.mode === 'online_draft') network.disconnect();
    state.mode = 'league';
    showScreen('screen-select');
  });

  document.getElementById('btn-draft-random').addEventListener('click', autoCompleteDraft);
  document.getElementById('btn-start-draft-match').addEventListener('click', () => startDraftMatch(true));

  const draftSearchInput = document.getElementById('draft-search');
  const draftSortSelect = document.getElementById('draft-sort');
  draftSearchInput.addEventListener('input', renderDraftScreen);
  draftSortSelect.addEventListener('change', renderDraftScreen);

  const syncDraftMeta = () => {
    renderDraftScreen();
    if (state.mode === 'online_draft') {
      network.send('DRAFT_META', {
        p1Name: document.getElementById('draft-p1-name').value,
        p1Color: document.getElementById('draft-p1-color').value,
        p2Name: document.getElementById('draft-p2-name').value,
        p2Color: document.getElementById('draft-p2-color').value
      });
    }
  };

  document.getElementById('draft-p1-name').addEventListener('input', syncDraftMeta);
  document.getElementById('draft-p1-color').addEventListener('input', syncDraftMeta);
  document.getElementById('draft-p2-name').addEventListener('input', syncDraftMeta);
  document.getElementById('draft-p2-color').addEventListener('input', syncDraftMeta);

  document.getElementById('btn-reset-season').addEventListener('click', () => {
    if (confirm('Opravdu chceš smazat aktuální sezónu a vybrat nový tým?')) {
      clearSavedSeason();
      initTeamSelection();
      showScreen('screen-select');
    }
  });

  document.getElementById('tab-my-team').addEventListener('click', () => switchHubTab('my-team'));
  document.getElementById('tab-browse-teams').addEventListener('click', () => switchHubTab('browse'));

  document.getElementById('browse-team-select').addEventListener('change', (e) => {
    renderBrowsedTeam(e.target.value);
  });

  document.getElementById('btn-save-team-info').addEventListener('click', () => {
    const newName = document.getElementById('edit-team-name').value.trim();
    const newShort = document.getElementById('edit-team-short').value.trim().toUpperCase();
    const newColor = document.getElementById('edit-team-color').value;

    if (newName) state.userTeam.name = newName;
    if (newShort) state.userTeam.shortName = newShort;
    if (newColor) state.userTeam.colors.primary = newColor;

    if (league.table[state.userTeam.id]) {
      league.table[state.userTeam.id].name = state.userTeam.name;
      league.table[state.userTeam.id].shortName = state.userTeam.shortName;
    }
    Object.values(league.playerStats).forEach(ps => {
      if (ps.teamId === state.userTeam.id) ps.teamShort = state.userTeam.shortName;
    });

    saveSeason();
    renderLeagueHub();
  });

  document.getElementById('btn-cancel-player').addEventListener('click', () => {
    document.getElementById('player-modal').style.display = 'none';
    state.editingRosterIdx = null;
  });
  document.getElementById('btn-save-player').addEventListener('click', savePlayerEdits);

  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.gameSpeed = Number(btn.dataset.speed);
      document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.getElementById('btn-skip-half').addEventListener('click', () => {
    skipCurrentHalf();
  });

  document.querySelectorAll('.form-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.formation = btn.dataset.form;

      document.querySelectorAll(`.form-btn[data-team="${team}"]`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'formation', value: settings.formation });
      } else {
        applyFormation(team, settings.formation, false);
      }
    });
  });

  document.querySelectorAll('.tactic-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.tactic = btn.dataset.tactic;

      document.querySelectorAll(`.tactic-btn[data-team="${team}"]`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'tactic', value: settings.tactic });
      }
    });
  });

  document.querySelectorAll('.style-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.playStyle = btn.dataset.style;

      document.querySelectorAll(`.style-btn[data-team="${team}"]`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'playStyle', value: settings.playStyle });
      }
    });
  });

  document.getElementById('overlay-btn').addEventListener('click', () => {
    proceedOverlayAction(true);
  });
    document.getElementById('btn-prematch-back').addEventListener('click', () => {
    if (state.mode === 'league') {
      renderLeagueHub();
      showScreen('screen-league');
    } else {
      renderDraftScreen();
      showScreen('screen-draft');
    }
  });

  document.getElementById('btn-prematch-kickoff').addEventListener('click', () => {
    launchMatchCommon(true);
  });

  document.querySelectorAll('.pre-form-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      if (state.mode === 'online_draft' && network.role === 'host' && team === 'blue') return;
      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'red') return;

      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.formation = btn.dataset.form;
      syncTacticButtonsUI();

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'formation', value: settings.formation });
      }
    });
  });

  document.querySelectorAll('.pre-tactic-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      if (state.mode === 'online_draft' && network.role === 'host' && team === 'blue') return;
      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'red') return;

      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.tactic = btn.dataset.tactic;
      syncTacticButtonsUI();

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'tactic', value: settings.tactic });
      }
    });
  });

  document.querySelectorAll('.pre-style-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const team = btn.dataset.team || 'red';
      if (state.mode === 'online_draft' && network.role === 'host' && team === 'blue') return;
      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'red') return;

      const settings = team === 'red' ? state.redSettings : state.blueSettings;
      settings.playStyle = btn.dataset.style;
      syncTacticButtonsUI();

      if (state.mode === 'online_draft' && network.role === 'guest' && team === 'blue') {
        network.send('REMOTE_TACTIC', { settingType: 'playStyle', value: settings.playStyle });
      }
    });
  });
}

if (loadSavedSeason()) {
  initTeamSelection();
  setupEventListeners();
  renderLeagueHub();
  showScreen('screen-league');
} else {
  initTeamSelection();
  setupEventListeners();
  showScreen('screen-select');
}
const versionEl = document.getElementById('app-version');
if (versionEl) versionEl.innerText = `v${GAME_VERSION}`;
requestAnimationFrame(gameLoop);
