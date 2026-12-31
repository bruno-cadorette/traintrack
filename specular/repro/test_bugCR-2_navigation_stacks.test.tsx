/**
 * CR-2, part 1: can any navigation stack hold two games of one draft slot?
 *
 * Explores every stack the app can build, with the navigator's own StackRouter
 * (@react-navigation/routers) and the navigation calls that the screens make.
 * The first test fails if a screen gains or loses a navigation call, so the
 * table below cannot silently miss one.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { CommonActions, StackActions, StackRouter } from '@react-navigation/routers';

const NAMES = [
  'Home', 'Campaign', 'Game', 'DailySummary', 'Tutorial', 'DailyArchive',
  'Stats', 'Shop', 'Achievements', 'StampBook', 'FreePlay', 'Leaderboard',
];
const MAX_DEPTH = 7;

const say = (text: string, more = '') => process.stdout.write(`${text}${more ? ` ${more}` : ''}\n`);

type R = { key: string; name: string; params?: { mode?: string; id?: string; date?: number; won?: boolean; done?: boolean } };
/** `leaving`: the last step opened a screen, so the one below is still sliding away. */
type State = { today: number; routes: R[]; leaving?: boolean; doubled?: boolean };
/** `solve` and `restart` change the game on top instead of the stack. `won`: a solved game asks for it, once per win. */
type Step = { label: string; action?: object; solve?: boolean; restart?: boolean; won?: boolean };

const nav = (name: string, params?: object) => CommonActions.navigate(name, params as never);
const rep = (name: string, params?: object) => StackActions.replace(name, params);

/** What each mounted screen can ask for. `today` is 1, then 2 after midnight. */
function calls({ name, params }: R, today: number): Step[] {
  const back = { label: 'goBack', action: CommonActions.goBack() };
  const go = (label: string, action: object): Step => ({ label, action });
  const game = (mode: string, id: string, date?: number) => ({ mode, id, ...(date ? { date } : {}) });
  switch (name) {
    case 'Home':
      return [
        ...['Tutorial', 'Leaderboard', 'Campaign', 'FreePlay', 'DailyArchive', 'Shop', 'Stats'].map((s) => go(s, nav(s))),
        go('summary', nav('DailySummary', { date: today })),
        go('daily', nav('Game', game('daily', `d${today}`, today))),
        // The two days are in two different ISO weeks: the worst case for the weekly slot.
        go('weekly', nav('Game', game('weekly', `w${today}`, today))),
        ...[1, 2].map((n) => go(`hell${n}`, nav('Game', game('hell', `h${n}`)))),
      ];
    case 'Campaign':
      return [back, ...[1, 2].map((n) => go(`level${n}`, nav('Game', game('campaign', `c${n}`))))];
    case 'FreePlay':
      return [back, ...['A', 'B'].map((n) => go(`free${n}`, nav('Game', game('free', `f${n}`))))];
    case 'DailyArchive':
      return [
        back,
        go('today summary', nav('DailySummary', { date: today })),
        go('today game', nav('Game', game('daily', `d${today}`, today))),
        ...[-1, 0, 1].filter((d) => d < today).map((d) => go(`archive${d}`, nav('Game', game('archive', `d${d}`, d)))),
      ];
    case 'DailySummary': {
      const date = params!.date!;
      return [
        go('menu', StackActions.popToTop()),
        go('replay', rep('Game', game(date === today ? 'daily' : 'archive', `d${date}`, date))),
        back, // system back gesture
      ];
    }
    case 'Tutorial':
      return [back, go('start campaign', StackActions.popTo('Campaign')), go('menu', StackActions.popToTop())];
    case 'Achievements':
      return [back, go('stamps', nav('StampBook'))];
    case 'Stats':
      return [back, go('achievements', nav('Achievements'))];
    case 'Game': {
      const mode = params!.mode!;
      const list: Step[] = [back, go('tutorial', nav('Tutorial')), go('unknown puzzle: menu', StackActions.popToTop())];
      list.push({ label: 'solve', solve: true }, { label: 'restart', restart: true });
      // From the train's arrival or the result dialog.
      const won = (label: string, action: object) => list.push({ label, action, won: true });
      if (mode === 'daily') { won('summary', rep('DailySummary', { date: params!.date })); won('menu', StackActions.popToTop()); }
      if (mode === 'weekly' || mode === 'hell') won('menu', StackActions.popToTop());
      if (mode === 'hell') won('next', rep('Game', game('hell', 'h2')));
      if (mode === 'campaign') { won('next', rep('Game', game('campaign', 'c2'))); won('map', StackActions.popTo('Campaign')); }
      if (mode === 'free') { for (const n of ['A', 'B']) won(`again${n}`, rep('Game', game('free', `f${n}`))); won('settings', StackActions.popTo('FreePlay')); }
      if (mode === 'archive') won('archive', StackActions.popTo('DailyArchive'));
      return list;
    }
    default:
      return [back];
  }
}

const router = StackRouter({ initialRouteName: 'Home' });
const options = { routeNames: NAMES, routeParamList: {}, routeGetIdList: {} } as never;

function apply(state: State, step: Step, source?: string): State | null {
  const full = {
    type: 'stack', key: 'stack', stale: false, index: state.routes.length - 1,
    routeNames: NAMES, routes: state.routes, preloadedRoutes: [],
  };
  if (step.solve !== undefined || step.restart !== undefined) {
    const routes = [...state.routes];
    const game = routes.pop()!;
    return { ...state, leaving: false, routes: [...routes, { ...game, params: { ...game.params, won: step.solve === true, done: false } }] };
  }
  // As useNavigationCache does: a source but no target, so the router acts on the top screen.
  const action = source ? { source, ...step.action } : step.action;
  const next = router.getStateForAction(full as never, action as never, options);
  if (!next) return null;
  let routes = next.routes as unknown as R[];
  // The arrival is used once and the dialog closes itself: see GameScreen's effect and resultBackAction.
  if (step.won) routes = routes.map((r) => (r.key === source ? { ...r, params: { ...r.params, done: true } } : r));
  return { today: state.today, routes, leaving: routes.length > state.routes.length, doubled: state.doubled };
}

const show = (s: State) =>
  `day${s.today} ${s.routes.map((r) => (r.name === 'Game' ? `Game(${r.params!.mode} ${r.params!.id}${r.params!.won ? ' won' : ''}${r.params!.done ? '.' : ''})` : r.name)).join(' > ')}`;
const key = (s: State, touches: boolean) => (touches ? `${show(s)} ${s.leaving ? 'L' : ''}${s.doubled ? 'D' : ''}` : show(s));
const canon = (s: State): State => ({ ...s, routes: s.routes.map((r, i) => ({ ...r, key: `r${i}` })) });
const slot = (r: R) => (r.params!.mode === 'campaign' ? `campaign:${r.params!.id}` : r.params!.mode!);

function shared(s: State): R[] | null {
  const seen = new Map<string, R>();
  for (const r of s.routes.filter(({ name }) => name === 'Game')) {
    const other = seen.get(slot(r));
    if (other) return [other, r];
    seen.set(slot(r), r);
  }
  return null;
}

type Found = { stack: string; path: string[] };

/**
 * `doubleTouch`: once per run, a second tap may land on the screen just left,
 * before the transition ends.
 */
function explore(doubleTouch: boolean) {
  const start: State = { today: 1, routes: [{ key: 'r0', name: 'Home' }] };
  const parent = new Map<string, [string, string] | null>([[key(start, doubleTouch), null]]);
  let frontier = [start];
  let games = 0;
  const bad = new Map<string, Found>();
  const pathTo = (end: string) => {
    const path: string[] = [];
    for (let at = parent.get(end); at; at = parent.get(at[0])) path.unshift(at[1]);
    return path;
  };
  while (frontier.length) {
    const next: State[] = [];
    for (const state of frontier) {
      const from = key(state, doubleTouch);
      const top = state.routes.length - 1;
      const steps: [string, State | null][] = [];
      state.routes.forEach((route, i) => {
        for (const step of calls(route, state.today)) {
          if (step.won && (!route.params!.won || route.params!.done)) continue;
          const second = doubleTouch && state.leaving && !state.doubled && i === top - 1;
          // The screen just below is not frozen: a game won there still ends its train run and shows its dialog.
          if (i === top || (step.won && i === top - 1)) steps.push([`${route.name}: ${step.label}`, apply(state, step, route.key)]);
          else if (second) {
            const to = apply(state, step, route.key);
            steps.push([`(second touch) ${route.name}: ${step.label}`, to && { ...to, doubled: true }]);
          }
        }
      });
      steps.push(['achievement banner', apply(state, { label: '', action: nav('Achievements') })]);
      if (state.today === 1) steps.push(['midnight', { ...state, today: 2, leaving: false }]);
      for (const [label, raw] of steps) {
        if (!raw || raw.routes.length > MAX_DEPTH) continue;
        const to = canon(raw);
        const id = key(to, doubleTouch);
        if (parent.has(id)) continue;
        parent.set(id, [from, label]);
        if (to.routes.filter((r) => r.name === 'Game').length > 1) games += 1;
        const pair = shared(to);
        if (pair) {
          const kind = pair.map((r) => `${r.params!.mode} ${r.params!.id}${r.params!.won ? ' won' : ''}`).join(' + ');
          if (!bad.has(kind)) bad.set(kind, { stack: show(to), path: pathTo(id) });
        }
        next.push(to);
      }
    }
    frontier = next;
  }
  return { stacks: parent.size, withTwoGames: games, bad };
}

it('table: the screens make exactly the navigation calls modelled here', () => {
  const root = join(__dirname, '..', 'src');
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
  const found: Record<string, number> = {};
  for (const file of files(root)) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?:navigation|navigationRef)\.(navigate|replace|push|pop|popTo|popToTop|goBack|dispatch|reset|setParams|preload)\(\s*(?:'(\w+)')?/g)) {
      const key = `${file.split('/').pop()!.replace('.tsx', '')}.${m[1]}${m[2] ? `:${m[2]}` : ''}`;
      found[key] = (found[key] ?? 0) + 1;
    }
  }
  say('NAV CALLS', `${Object.values(found).reduce((a, b) => a + b, 0)} in ${files(root).length} source files`);
  expect(found).toEqual({
    'AchievementToaster.navigate:Achievements': 1,
    'AchievementsScreen.goBack': 1, 'AchievementsScreen.navigate:StampBook': 1,
    'CampaignScreen.goBack': 1, 'CampaignScreen.navigate:Game': 1,
    'DailyArchiveScreen.goBack': 1, 'DailyArchiveScreen.navigate:DailySummary': 1, 'DailyArchiveScreen.navigate:Game': 2,
    'DailySummaryScreen.popToTop': 2, 'DailySummaryScreen.replace:Game': 1,
    'FreePlayScreen.goBack': 1, 'FreePlayScreen.navigate:Game': 2,
    'GameScreen.goBack': 1, 'GameScreen.navigate:Tutorial': 1, 'GameScreen.popTo': 1, 'GameScreen.popTo:FreePlay': 1,
    'GameScreen.popToTop': 2, 'GameScreen.replace:DailySummary': 1, 'GameScreen.replace:Game': 3,
    'HomeScreen.navigate:Campaign': 1, 'HomeScreen.navigate:DailyArchive': 1, 'HomeScreen.navigate:DailySummary': 1,
    'HomeScreen.navigate:FreePlay': 1, 'HomeScreen.navigate:Game': 3, 'HomeScreen.navigate:Leaderboard': 1,
    'HomeScreen.navigate:Shop': 1, 'HomeScreen.navigate:Stats': 1, 'HomeScreen.navigate:Tutorial': 2,
    'LeaderboardScreen.goBack': 1, 'ShopScreen.goBack': 1, 'StampBookScreen.goBack': 1,
    'StatsScreen.goBack': 1, 'StatsScreen.navigate:Achievements': 1,
    'TutorialScreen.goBack': 3, 'TutorialScreen.popTo:Campaign': 1, 'TutorialScreen.popToTop': 1,
  });
});

/** Under every shared slot, is the lower game always one that is already won? */
const lowerNotWon = (bad: Map<string, Found>) => [...bad.keys()].filter((kind) => !kind.split(' + ')[0]!.endsWith(' won'));
const report = (title: string, { stacks, withTwoGames, bad }: ReturnType<typeof explore>) => {
  say(`${title}: ${stacks} states up to ${MAX_DEPTH} screens, ${withTwoGames} hold several games, ${bad.size} kinds of shared slot, ${lowerNotWon(bad).length} over a game not won`);
  for (const [kind, { stack, path }] of bad) say(`  ${kind}: ${stack}\n    ${path.join(' | ')}`);
};

it('normal use: a slot is only ever shared with a game already won', () => {
  const result = explore(false);
  report('NORMAL USE', result);
  expect(lowerNotWon(result.bad)).toEqual([]);
});

it('one double touch during a transition: lists the slots shared', () => {
  report('ONE DOUBLE TOUCH', explore(true));
});
