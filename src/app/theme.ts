export const theme = {
  colors: {
    ink: '#17212B',
    muted: '#607080',
    paper: '#F6F3ED',
    panel: '#FFFFFF',
    line: '#D4DDE2',
    primary: '#176B87',
    primaryDark: '#0D4D63',
    accent: '#E58A3A',
    success: '#2C855A',
    warning: '#B96E16',
    danger: '#A33E3E',
    empty: '#EEF1F2',
    rail: '#263C48',
    railHighlight: '#C3E5E9',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  radius: {
    sm: 8,
    md: 14,
    lg: 22,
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
