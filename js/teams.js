// Pomocná funkce: pro 2 hodnoty je medián roven jejich aritmetickému průměru
function calcMedian(a, b) {
  return Math.round((a + b) / 2);
}

function createPlayer(name, roleTag = null, country = 'CZE') {
  const isCaptain = roleTag === 'C';
  const isAssistant = roleTag === 'A';
  const bonus = isCaptain ? 5 : (isAssistant ? 3 : 0);

  const r = (min = 70, max = 92) => Math.min(98, min + bonus + Math.floor(Math.random() * (max - min + 1)));

  const decSpeed = r(72, 92);
  const decAccuracy = r(72, 92);

  return {
    name,
    roleTag,
    country,
    stats: {
      general: {
        decisionSpeed: decSpeed,
        decisionAccuracy: decAccuracy,
        decision: calcMedian(decSpeed, decAccuracy), // Výsledný atribut = medián obou složek
        strength: r(70, 94),
        punctuality: r(68, 98) // Dochvilnost na zápasy
      },
      attack: {
        shootingAccuracy: r(70, 94),
        shootingPower: r(70, 94),
        passingAccuracy: r(72, 95),
        dribbling: r(70, 94)
      },
      defense: {
        defending: r(70, 94),
        positioning: r(72, 94),
        goalkeeping: r(65, 92)
      }
    }
  };
}

export const TEAMS = [
  {
    id: 'gosu',
    name: 'Group of Specialists',
    shortName: 'GOSU',
    colors: { primary: '#d9d9d9', secondary: '#2b2b2b', text: '#111111' },
    roster: [
      createPlayer('Forsbi', 'C'),
      createPlayer('Bonaparte', 'A'),
      createPlayer('Rohlíček', 'A'),
      createPlayer('Zembou'),
      createPlayer('lukyno'),
      createPlayer('Popi'),
      createPlayer('killiu'),
      createPlayer('Titfuck')
    ]
  },
  {
    id: 'oil',
    name: 'Oilers',
    shortName: 'OIL',
    colors: { primary: '#e06d24', secondary: '#1c2b4a', text: '#ffffff' },
    roster: [
      createPlayer('Vacek25', 'C'),
      createPlayer('SEWI', 'A'),
      createPlayer('Counter', 'A'),
      createPlayer('dandy'),
      createPlayer('Joe'),
      createPlayer('Redboy', null, 'SPA'),
      createPlayer('Pain', null, 'HUN'),
      createPlayer('HASTLA', null, 'POL'),
      createPlayer('WillYouReallyBeatME?', null, 'GER')
    ]
  },
  {
    id: 'cpsf',
    name: 'Crying Pandas Set on Fire',
    shortName: 'CPSF',
    colors: { primary: '#e63926', secondary: '#111111', text: '#ffffff' },
    roster: [
      createPlayer('doupi', 'C'),
      createPlayer('Kojak', 'A'),
      createPlayer('danny', 'A'),
      createPlayer('Pique'),
      createPlayer('Ferry'),
      createPlayer('DAVIS'),
      createPlayer('Watička♥'),
      createPlayer('Frosty'),
      createPlayer('Bra', null, 'NED')
    ]
  },
  {
    id: 'can',
    name: 'Canucks',
    shortName: 'CAN',
    colors: { primary: '#1e3a6e', secondary: '#1f8a4c', text: '#ffffff' },
    roster: [
      createPlayer('Skinny', 'C'),
      createPlayer('KEANU', 'A'),
      createPlayer('M_ROSTICEK25 !!', 'A'),
      createPlayer('KAPPA !!!'),
      createPlayer('666'),
      createPlayer('Maddude', null, 'GBR'),
      createPlayer('cyk', null, 'POR'),
      createPlayer('Duke', null, 'POR')
    ]
  },
  {
    id: 'fzth',
    name: 'From zeroes to heroes',
    shortName: 'FZTH',
    colors: { primary: '#2d8a34', secondary: '#111111', text: '#ffffff' },
    roster: [
      createPlayer('Jandis', 'C'),
      createPlayer('oookkk', 'A'),
      createPlayer('Strider', 'A'),
      createPlayer('Meld@'),
      createPlayer('ORBIT'),
      createPlayer('Mish')
    ]
  },
  {
    id: 'grz',
    name: 'Grizzlies',
    shortName: 'GRZ',
    colors: { primary: '#3b6ba5', secondary: '#182638', text: '#ffffff' },
    roster: [
      createPlayer('Honza cz', 'C'),
      createPlayer('Anty', 'A'),
      createPlayer('Sloboda', 'A'),
      createPlayer('Click'),
      createPlayer('mikel'),
      createPlayer(',,friendly,,'),
      createPlayer('Mourinho', null, 'POL'),
      createPlayer('iks', null, 'POL')
    ]
  },
  {
    id: 'ttn',
    name: 'TitanS',
    shortName: 'TTN',
    colors: { primary: '#d4af37', secondary: '#141414', text: '#111111' },
    roster: [
      createPlayer('Badboy', 'C'),
      createPlayer('Justman', 'A'),
      createPlayer('Dubinek', 'A'),
      createPlayer('michal1985'),
      createPlayer('goLK'),
      createPlayer('kapr5'),
      createPlayer('Martyk'),
      createPlayer('Kucera'),
      createPlayer('Keetlock')
    ]
  },
  {
    id: 'nm',
    name: 'No Mercy',
    shortName: 'NM',
    colors: { primary: '#235a9c', secondary: '#0d1b2a', text: '#ffffff' },
    roster: [
      createPlayer('Parek228', 'C'),
      createPlayer('poraon96', 'A'),
      createPlayer('Cash', 'A'),
      createPlayer('PoMpej'),
      createPlayer('SemteX'),
      createPlayer('Keynak'),
      createPlayer('G.Bale', null, 'ITA'),
      createPlayer('Reus', null, 'ITA')
    ]
  },
  {
    id: 'dck',
    name: 'Dickenzkies',
    shortName: 'DCK',
    colors: { primary: '#2998e0', secondary: '#111111', text: '#ffffff' },
    roster: [
      createPlayer('PRO', 'C'),
      createPlayer('Cabaye', 'A'),
      createPlayer('Marcelo^', 'A'),
      createPlayer('Icarus'),
      createPlayer('Neophytty'),
      createPlayer('Kriml'),
      createPlayer('kojot'),
      createPlayer('Abdell')
    ]
  },
  {
    id: 'kaz',
    name: 'KazTela',
    shortName: 'KAZ',
    colors: { primary: '#c92a2a', secondary: '#1a1a1a', text: '#ffffff' },
    roster: [
      createPlayer('adfka', 'C'),
      createPlayer('Ice Cube', 'A'),
      createPlayer('Jaky', 'A'),
      createPlayer('Joker'),
      createPlayer('satiery'),
      createPlayer('arek'),
      createPlayer('DRAMO'),
      createPlayer('Rib@ry')
    ]
  },
  {
    id: 'gzg',
    name: 'Gornik ze Gusta',
    shortName: 'GZG',
    colors: { primary: '#f5d020', secondary: '#111111', text: '#111111' },
    roster: [
      createPlayer('vikytor87', 'C'),
      createPlayer('Batis', 'A'),
      createPlayer('dEu'),
      createPlayer('Adik'),
      createPlayer('Respect'),
      createPlayer('Benjaminn'),
      createPlayer('Jardiss'),
      createPlayer('ŠPALDA'),
      createPlayer('lama.sk'),
      createPlayer('Milhaus')
    ]
  },
  {
    id: 'mad',
    name: 'MaDDogS',
    shortName: 'MAD',
    colors: { primary: '#333333', secondary: '#e0e0e0', text: '#ffffff' },
    roster: [
      createPlayer('71', 'C'),
      createPlayer('dani alves', 'A'),
      createPlayer('xDééčko', 'A'),
      createPlayer('aXis'),
      createPlayer('ΛΞM'),
      createPlayer('kajka007'),
      createPlayer('amigos'),
      createPlayer('bocian'),
      createPlayer('Bryndza'),
      createPlayer('c(,)(,)liik')
    ]
  }
];
