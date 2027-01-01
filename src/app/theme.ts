/**
 * Colours of the light (day) look; the dark palette mirrors every key.
 *
 * The interface is warm paper, dark ink and one slate blue for what can be
 * acted on. Green, amber and red only ever say something about a state.
 */
export const lightPalette = {
  /** Ink of the drawings, and of text printed on paper tickets, by day and by night. */
  outline: '#22303C',
  /** Main text; the same ink as the drawings by day. */
  text: '#22303C',
  /** Captions, units and other second-level text. */
  textMuted: '#5F6B76',
  /** Section headings and figures picked out in blue. */
  accentText: '#2F5D7C',
  /** Ground of every screen. */
  canvas: '#F4F2EC',
  /** Cards, tiles and other raised faces. */
  surface: '#FFFFFF',
  /** Recessed areas: empty bars, tab tracks, locked items. */
  surfaceSunken: '#E9E5DB',
  /** Soft panel inside a card. */
  surfaceSoft: '#F7F5F0',
  /** Behind the trains of the shop, pale enough by night to show their dark wheels. */
  showcase: '#F7F5F0',
  /** Pale gold panel, such as a price tag. */
  surfaceGold: '#F8EED6',
  /** Hairline around cards and between rows. */
  border: '#DFDACE',
  /** Line of a control, a perforation or a dashed outline. */
  borderStrong: '#C9C3B8',
  /** Soft shadow under cards. */
  shadow: 'rgba(34, 48, 60, 0.07)',
  /** Dim layer behind modal dialogs. */
  scrim: 'rgba(24, 34, 44, 0.5)',
  /** Veil over painted scenery (map, backdrops); clear by day. */
  sceneryShade: 'rgba(18, 25, 31, 0)',
  /** The one colour of actions and selections, with white text on it. */
  primary: '#2F5D7C',
  primaryDark: '#234860',
  /** Tint of the primary colour, behind icons. */
  primarySoft: '#E2EBF0',
  /** Pure white, for text and highlights on coloured faces in both looks. */
  white: '#FFFFFF',
  switchOff: '#C4C6C4',
  starEmpty: '#DAD6CB',
  statusTodo: '#B8453B',
  statusTodoSoft: '#F8E6E2',
  statusDraft: '#A4630F',
  statusDraftSoft: '#F8EBD3',
  statusDone: '#35785A',
  statusDoneSoft: '#E0EEE6',
  danger: '#B8453B',
  boardCell: '#FFFEFB',
  boardGrid: '#DAD4C6',
  boardPressed: '#E2EBF0',
  boardFixed: '#F3EBD6',
  boardInvalid: '#F6D5CF',
  boardCross: '#98A1A8',
  boardClue: '#F1ECE0',
  boardClueLine: '#DAD4C6',
  boardCorner: '#E9E2D2',
  /** Special ground: station platforms, ice, bridge decks and the shadows they cast. */
  boardStation: '#EFE3C8',
  boardStationLine: '#C99A3C',
  boardIce: '#DFECF3',
  boardIceGlint: '#FFFFFF',
  boardIceCrack: '#A3C3D5',
  bridgeDeck: '#DDD0B7',
  bridgeStone: '#AE9C7E',
  terrainShadow: 'rgba(34, 48, 60, 0.16)',
  skyTop: '#B5CEDB',
  skyHorizon: '#F5EDDF',
  sun: '#F8E3B8',
  cloud: '#FFFFFF',
  hillFar: '#BACCC6',
  hillNear: '#8FAB9D',
  treeLeaf: '#5E8A70',
  treeLeafLight: '#86AC94',
  treeTrunk: '#7A5C45',
  ballast: '#C3B69E',
  ballastDark: '#A99A80',
  sleeper: '#7A5C45',
  rail: '#5D6873',
  railShine: '#C9D2DC',
  trainRed: '#C8443A',
  trainGold: '#DDA336',
  trainIron: '#2B333D',
  coal: '#3A424C',
  smoke: '#FFFFFF',
};

export type Palette = typeof lightPalette;

/** Night look: deep slate surfaces with light text and the same accents, a step brighter. */
export const darkPalette: Palette = {
  outline: '#1A242D',
  text: '#E8ECEF',
  textMuted: '#9DA9B3',
  accentText: '#9CC3DB',
  canvas: '#12191F',
  surface: '#1C262E',
  surfaceSunken: '#2A3640',
  surfaceSoft: '#232E37',
  showcase: '#4A5B69',
  surfaceGold: '#3D3422',
  border: '#2E3A44',
  borderStrong: '#4A5864',
  shadow: 'rgba(0, 0, 0, 0.25)',
  scrim: 'rgba(0, 0, 0, 0.65)',
  sceneryShade: 'rgba(15, 27, 40, 0.84)',
  primary: '#3F7396',
  primaryDark: '#305A77',
  primarySoft: '#24394A',
  white: '#FFFFFF',
  switchOff: '#4A5864',
  starEmpty: '#3E4A55',
  statusTodo: '#EE9287',
  statusTodoSoft: '#43272A',
  statusDraft: '#E3B166',
  statusDraftSoft: '#3F331F',
  statusDone: '#7CC3A0',
  statusDoneSoft: '#1F3A30',
  danger: '#B8453B',
  boardCell: '#1F2A33',
  boardGrid: '#36434E',
  boardPressed: '#2B4459',
  boardFixed: '#3A3426',
  boardInvalid: '#552C2D',
  boardCross: '#7E8B96',
  boardClue: '#26323C',
  boardClueLine: '#36434E',
  boardCorner: '#2E3B46',
  boardStation: '#453B28',
  boardStationLine: '#B68D3C',
  boardIce: '#243F52',
  boardIceGlint: '#A9C6D8',
  boardIceCrack: '#5D87A0',
  bridgeDeck: '#5B5142',
  bridgeStone: '#867760',
  terrainShadow: 'rgba(0, 0, 0, 0.35)',
  skyTop: '#131D2A',
  skyHorizon: '#34455A',
  sun: '#DCE2E6',
  cloud: '#3A4A5C',
  hillFar: '#2A3D44',
  hillNear: '#243A37',
  treeLeaf: '#2F5243',
  treeLeafLight: '#3F6755',
  treeTrunk: '#4B3A2E',
  ballast: '#4C4A44',
  ballastDark: '#3D3B36',
  sleeper: '#57432F',
  rail: '#8A95A0',
  railShine: '#C9D2DC',
  trainRed: '#C8443A',
  trainGold: '#DDA336',
  trainIron: '#2B333D',
  coal: '#3A424C',
  smoke: '#B4BEC8',
};

export const theme = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  /** Corner radii: controls and chips, cards, dialogs and sheets. */
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
  },
  text: {
    title: 30,
    heading: 22,
    body: 16,
    small: 13,
    clue: 15,
  },
} as const;

export type Theme = typeof theme;
