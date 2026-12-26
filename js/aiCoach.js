import { MATCH } from './config.js';

export class AICoach {
  constructor() {
    this.decisionCooldown = 0;
  }

  // Vyhodnocuje situaci každých ~5 herních sekund a případně mění rozestavení či styl soupeře
  evaluate(state, stats, applyFormationCallback) {
    if (this.decisionCooldown > 0) {
      this.decisionCooldown--;
      return;
    }
    this.decisionCooldown = 300; // Kontrola zhruba každých 5 sekund (při 60 FPS)

    const diff = state.score.blue - state.score.red; // Kladné = modří vedou, záporné = modří prohrávají
    const totalMatchTime = MATCH.HALF_DURATION * 2;
    const currentTotalTime = (state.matchHalf - 1) * MATCH.HALF_DURATION + state.elapsedTime;
    const remainingTime = totalMatchTime - currentTotalTime;

    let newForm = state.blueSettings.formation;
    let newTactic = state.blueSettings.tactic;
    let newStyle = state.blueSettings.playStyle;
    let thought = 'Drží standardní herní plán.';

    // 1. Závěrečný tlak (poslední 2 minuty zápasu)
    if (remainingTime <= 120 && diff < 0) {
      if (diff === -1) {
        newForm = '1-2-2'; // Powerplay bez brankáře
        newTactic = 'attacking';
        newStyle = 'direct';
        thought = 'Závěrečný tlak! Odvolává brankáře a hraje powerplay 1-2-2.';
      } else {
        newForm = '2-2';
        newTactic = 'attacking';
        newStyle = 'direct';
        thought = 'Snaží se rychle snížit ztrátu přímou střelbou.';
      }
    }
    // 2. Závěrečné bránění výsledku (posledních 90 sekund při těsném vedení)
    else if (remainingTime <= 90 && diff === 1) {
      newForm = '2-1-1';
      newTactic = 'defensive';
      newStyle = 'tiki-taka';
      thought = 'Zatahuje obranu do bloku 2-1-1 a drží míč.';
    }
    // 3. Průběžná reakce na skóre během zápasu
    else if (diff <= -2) {
      newForm = '2-2';
      newTactic = 'attacking';
      newStyle = 'tiki-taka';
      thought = 'Prohrává o 2+ góly, otevírá hru do rozestavení 2-2.';
    } else if (diff >= 2) {
      newForm = '1-2-1';
      newTactic = 'defensive';
      newStyle = 'tiki-taka';
      thought = 'Pohodlné vedení, soustředí se na kontrolu míče.';
    } else {
      // Vyrovnaný stav – reaguje na držení míče
      const totalPoss = stats.possessionTicks.red + stats.possessionTicks.blue;
      const bluePossPct = (stats.possessionTicks.blue / totalPoss) * 100;

      if (bluePossPct < 40) {
        newForm = '1-2-1';
        newTactic = 'balanced';
        newStyle = 'direct';
        thought = 'Má nízké držení míče, přechází na rychlé protiútoky.';
      } else {
        newForm = '1-2-1';
        newTactic = 'balanced';
        newStyle = 'tiki-taka';
        thought = 'Vyrovnaný zápas, kombinuje ve středu pole.';
      }
    }

    // Pokud trenér změnil formaci, aplikujeme ji
    if (newForm !== state.blueSettings.formation) {
      state.blueSettings.formation = newForm;
      applyFormationCallback('blue', newForm, false);
    }

    state.blueSettings.tactic = newTactic;
    state.blueSettings.playStyle = newStyle;

    this.updateUI(newForm, newTactic, newStyle, thought);
  }

  updateUI(form, tactic, style, thought) {
    const tacticNames = { defensive: 'Beton', balanced: 'Vyvážená', attacking: 'Útok' };
    const styleNames = { 'tiki-taka': 'Kombinace', direct: 'Střelba' };

    document.getElementById('blue-tactic-info').innerText = `${form} | ${tacticNames[tactic]} | ${styleNames[style]}`;
    document.getElementById('blue-coach-thought').innerText = thought;
  }
}
