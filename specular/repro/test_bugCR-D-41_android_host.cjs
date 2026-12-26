/**
 * CR-D-41, part B: the app's real Android production bundle (`expo export
 * --platform android`), run in Node on a small model of the native host.
 *
 * REAL code under test: the whole app plus React Native 0.86.3's Android
 * Modal.js, TextInput.js, ScrollView.js, Pressability and the ReactFabric
 * renderer, exactly as bundled. No app or library line is changed.
 *
 * MODELLED (Java/Kotlin/C++ cannot run here: no Android SDK, no KVM). Rules,
 * from node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react
 * (RA) and ReactCommon/react/renderer (RC):
 *  - A tap on anything but a text field leaves native focus alone:
 *    RA/views/view/ReactViewGroup.kt:281-292 returns true without super.
 *  - A tap on a text field focuses it (ReactEditText.kt:296-319).
 *  - Focus changes send topFocus / topBlur + topEndEditing:
 *    RA/views/textinput/ReactTextInputManager.kt:897-908.
 *  - Done sends topSubmitEditing, then clears focus: same file, 910-943.
 *  - Back closes the keyboard first (the system IME), then sends
 *    topRequestClose: RA/views/modal/ReactModalHostView.kt:288-319.
 *  - View commands run before mount items:
 *    RA/fabric/mounting/MountItemDispatcher.kt:142-200.
 *  - Removing a focused view clears its focus, which also sends topBlur.
 *  - An event for a view that a commit unmounted has a null target:
 *    RC/mounting/updateMountedFlag.cpp:94-107, RC/core/EventTarget.cpp:27-30.
 *    HOST=lenient drops this rule and hands late events to React anyway.
 *
 *   node test_bugCR-D-41_android_host.cjs <android bundle.js>
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const bundlePath = path.resolve(process.argv[2]);
const script = new vm.Script(fs.readFileSync(bundlePath, 'utf8'), { filename: 'index.android.js' });
const VERBOSE = Boolean(process.env.VERBOSE);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PRIORITY = { default: 0, discrete: 1, continuous: 2, idle: 3 };

/** One run of the app process. `disk` is AsyncStorage and outlives it. */
function launch(disk, { lenient = false } = {}) {
  const log = [];
  const sent = [];
  const errors = [];
  const timers = new Set();
  const callable = {};
  let handler = null;
  let priority = PRIORITY.default;
  let tree = [];
  const mounted = new Map(); // tag -> current node
  let commands = [];
  let mounts = [];
  let uiScheduled = false;
  let focused = null;
  let keyboard = false;
  const eventCounts = new Map();
  let touchId = 0;

  const track = (id) => (timers.add(id), id);
  const note = (line) => {
    log.push(line);
    if (VERBOSE) console.log('      ' + line);
  };

  // ---- events: native -> JS, always in a later JS task -------------------
  const emit = (node, type, payload = {}, p = PRIORITY.default) => {
    track(
      setImmediate(() => {
        const alive = mounted.has(node.tag);
        if (/Blur|Focus$|Submit|RequestClose/.test(type)) {
          note(`${type} -> JS${alive ? '' : lenient ? ' (view already unmounted, delivered anyway)' : ' (view already unmounted, target is null)'}`);
        }
        priority = p;
        try {
          handler(alive || lenient ? node.instanceHandle : null, type, { target: node.tag, ...payload });
        } catch (error) {
          errors.push(error);
        } finally {
          priority = PRIORITY.default;
        }
      }),
    );
  };
  const deviceEvent = (name, data) => callable.RCTDeviceEventEmitter?.().emit(name, data);
  const setKeyboard = (open) => {
    if (keyboard === open) return;
    keyboard = open;
    note(open ? 'keyboard opens' : 'keyboard closes');
    track(setImmediate(() => deviceEvent(open ? 'keyboardDidShow' : 'keyboardDidHide', {
      duration: 0, easing: 'keyboard',
      endCoordinates: { screenX: 0, screenY: open ? 600 : 915, width: 412, height: open ? 315 : 0 },
    })));
  };
  const clearFocus = (node) => {
    if (focused !== node.tag) return;
    focused = null;
    emit(node, 'topBlur');
    emit(node, 'topEndEditing', { text: node.props.text ?? '' });
  };
  const requestFocus = (node) => {
    if (focused !== node.tag) {
      if (focused !== null && mounted.has(focused)) clearFocus(mounted.get(focused));
      focused = node.tag;
      emit(node, 'topFocus');
    }
    setKeyboard(true);
  };

  // ---- UI thread ---------------------------------------------------------
  const scheduleUi = () => {
    if (uiScheduled) return;
    uiScheduled = true;
    track(setImmediate(() => {
      uiScheduled = false;
      const c = commands;
      const m = mounts;
      commands = [];
      mounts = [];
      for (const { node, name } of c) {
        if (node.viewName !== 'AndroidTextInput') continue;
        note(`view command "${name}"`);
        if (name === 'focus') requestFocus(node);
        if (name === 'blur') { clearFocus(node); setKeyboard(false); }
      }
      for (const run of m) run();
    }));
  };
  const walk = (nodes, visit) => nodes.forEach((n) => { visit(n); walk(n.children, visit); });
  const clone = (node, props, children) => ({
    ...node,
    props: props ? { ...node.props, ...props } : node.props,
    children: children ?? node.children.slice(),
  });
  const rect = [0, 0, 412, 600];
  const fabric = {
    createNode: (tag, viewName, rootTag, props, instanceHandle) => ({ tag, viewName, rootTag, props: { ...props }, instanceHandle, children: [] }),
    cloneNode: (n) => clone(n),
    cloneNodeWithNewChildren: (n, children) => clone(n, null, children ?? []),
    cloneNodeWithNewProps: (n, props) => clone(n, props),
    cloneNodeWithNewChildrenAndProps: (n, a, b) => (Array.isArray(a) ? clone(n, b, a) : clone(n, a, b ?? [])),
    createChildSet: () => [],
    appendChild: (parent, child) => (parent.children.push(child), parent),
    appendChildToSet: (set, child) => set.push(child),
    completeRoot: (_rootTag, set) => {
      const next = new Map();
      walk(set, (n) => next.set(n.tag, n));
      const removed = [...mounted.values()].filter((n) => !next.has(n.tag));
      const added = [...next.values()].filter((n) => !mounted.has(n.tag));
      tree = set;
      mounted.clear();
      next.forEach((n, tag) => mounted.set(tag, n));
      mounts.push(() => {
        for (const n of removed) {
          if (n.viewName === 'RCTModalHostView') note('Modal view removed, dialog dismissed');
          if (focused === n.tag) { clearFocus(n); setKeyboard(false); }
        }
        for (const n of added) {
          if (n.viewName === 'RCTModalHostView') { note('Modal view mounted'); emit(n, 'topShow'); }
          if (n.viewName === 'RNCSafeAreaProvider') {
            emit(n, 'topInsetsChange', { insets: { top: 24, bottom: 24, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 412, height: 915 } });
          }
          if (n.props.onLayout) emit(n, 'topLayout', { layout: { x: 0, y: 0, width: 412, height: 600 } });
        }
      });
      scheduleUi();
    },
    registerEventHandler: (fn) => { handler = fn; },
    dispatchCommand: (node, name) => { commands.push({ node, name }); scheduleUi(); },
    measure: (_n, cb) => track(setImmediate(() => cb(0, 0, 412, 60, 0, 0))),
    measureInWindow: (_n, cb) => track(setImmediate(() => cb(0, 0, 412, 60))),
    measureLayout: (_n, _r, _f, ok) => track(setImmediate(() => ok(0, 0, 412, 60))),
    getBoundingClientRect: () => rect,
    setNativeProps() {}, setIsJSResponder() {}, sendAccessibilityEvent() {}, configureNextLayoutAnimation() {},
    compareDocumentPosition: () => 0,
    findNodeAtPoint: (_n, _x, _y, cb) => cb(null),
    findShadowNodeByTag_DEPRECATED: (tag) => mounted.get(tag) ?? null,
    unstable_DefaultEventPriority: 0, unstable_DiscreteEventPriority: 1,
    unstable_ContinuousEventPriority: 2, unstable_IdleEventPriority: 3,
    unstable_getCurrentEventPriority: () => priority,
  };

  // ---- native modules ----------------------------------------------------
  const screen = { width: 412, height: 915, scale: 2, fontScale: 1, densityDpi: 320 };
  const modules = {
    PlatformConstants: { getConstants: () => ({ isTesting: false, isDisableAnimations: true, reactNativeVersion: { major: 0, minor: 86, patch: 3, prerelease: null }, Version: 36, Release: '16', Serial: '', Fingerprint: '', Model: 'model', Brand: '', Manufacturer: '', uiMode: 'normal' }) },
    SourceCode: { getConstants: () => ({ scriptURL: 'file:///index.android.bundle' }) },
    DeviceInfo: { getConstants: () => ({ Dimensions: { windowPhysicalPixels: { ...screen, width: 824, height: 1830 }, screenPhysicalPixels: { ...screen, width: 824, height: 1830 } }, isEdgeToEdge: true }) },
    I18nManager: { getConstants: () => ({ isRTL: false, doLeftAndRightSwapInRTL: true }) },
    StatusBarManager: { getConstants: () => ({ HEIGHT: 24, DEFAULT_BACKGROUND_COLOR: 0 }) },
    AppState: { getConstants: () => ({ initialAppState: 'active' }), getCurrentAppState: (ok) => ok({ app_state: 'active' }) },
    Appearance: { getColorScheme: () => 'light' },
    AccessibilityInfo: { isReduceMotionEnabled: (ok) => ok(true) },
    // Finite animations end at once; endless loops never report an end.
    NativeAnimatedModule: {
      startAnimatingNode: (_id, _node, config, done) => { if (config.iterations !== -1) track(setTimeout(() => done({ finished: true, value: config.toValue }), 0)); },
      getValue: (_tag, cb) => cb(0),
    },
    NativeDOMCxx: {
      linkRootNode: () => ({}),
      compareDocumentPosition: () => 0,
      measure: (_n, cb) => track(setImmediate(() => cb(0, 0, 412, 60, 0, 0))),
      measureInWindow: (_n, cb) => track(setImmediate(() => cb(0, 0, 412, 60))),
      getBoundingClientRect: () => [0, 0, 412, 60],
      getParentNode: () => null, getChildNodes: () => [], isConnected: () => true,
    },
    NativeMicrotasksCxx: { queueMicrotask: (fn) => queueMicrotask(fn) },
    RNCAsyncStorage: {
      multiGet: (keys, cb) => track(setImmediate(() => cb(null, keys.map((k) => [k, disk.get(k) ?? null])))),
      multiSet: (pairs, cb) => track(setImmediate(() => { pairs.forEach(([k, v]) => disk.set(k, v)); cb(null); })),
      multiRemove: (keys, cb) => track(setImmediate(() => { keys.forEach((k) => disk.delete(k)); cb(null); })),
    },
  };
  // Anything else exists but does nothing, like a module on an idle device.
  const inert = (known = {}) =>
    new Proxy(known, {
      get: (target, key) => {
        if (key in target || typeof key === 'symbol' || key === 'then') return target[key];
        if (key === 'getConstants') return () => ({});
        return (target[key] = () => Promise.resolve(null));
      },
    });
  const absent = new Set(['EXDevLauncher', 'PlatformLocalStorage', 'RNC_AsyncSQLiteDBStorage', 'NativePerformanceCxx', 'NativeIntersectionObserverCxx', 'NativeMutationObserverCxx', 'NativeReactNativeFeatureFlagsCxx', 'NativeIdleCallbacksCxx', 'NativeAnimatedTurboModule', 'NativeUnimoduleProxy', 'ExpoModulesCore', 'NativeViewTransitionCxx']);
  const cache = {};
  const turbo = (name) => (absent.has(name) ? null : (cache[name] ??= inert(modules[name])));

  class EventEmitter {
    addListener() { return { remove() {} }; }
    removeListener() {} removeAllListeners() {} emit() {} listenerCount() { return 0; }
  }
  class NativeModule extends EventEmitter {}
  class SharedObject extends EventEmitter { release() {} }
  class SharedRef extends SharedObject {}
  class AudioPlayer extends SharedObject { play() {} pause() {} replace() {} remove() {} seekTo() { return Promise.resolve(); } }
  const expoCache = {};
  const expoModules = new Proxy(expoCache, {
    get: (target, name) => {
      if (typeof name === 'symbol') return undefined;
      if (['ExpoGo', 'ExpoUpdates', 'EXUpdates', 'ExpoDomWebViewModule'].includes(name)) return undefined;
      if (target[name]) return target[name];
      if (name === 'ExponentConstants') {
        return (target[name] = Object.assign(new NativeModule(), { manifest: '{"name":"Train Track","slug":"traintrack"}' }));
      }
      const base = Object.assign(new NativeModule(), name === 'ExpoAudio' ? { AudioPlayer, AudioRecorder: SharedObject, AudioPlaylist: SharedObject, AudioStream: SharedObject } : {});
      return (target[name] = inert(base));
    },
  });

  // Two boot-time logs that change nothing here: without the C++ flag module React Native
  // uses its own flag defaults, and react-navigation probes for an optional masked view.
  const harmless = /Could not access feature flag|getViewManagerConfig\('RNCMaskedView'\)/;
  const report = (error) => harmless.test(String(error?.message)) || errors.push(error);
  const quiet = (level) => (...args) => {
    const text = args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ');
    if (level === 'error') report(new Error(text));
    if (VERBOSE) console.log(`      [console.${level}] ${text.slice(0, 600)}`);
  };
  const g = {
    console: { log: quiet('log'), info: quiet('info'), debug: quiet('debug'), warn: quiet('warn'), error: quiet('error') },
    setTimeout: (...a) => track(setTimeout(...a)), clearTimeout,
    setInterval: (...a) => track(setInterval(...a)), clearInterval,
    setImmediate: (...a) => track(setImmediate(...a)), clearImmediate,
    requestAnimationFrame: (fn) => track(setTimeout(() => fn(performance.now()), 16)),
    cancelAnimationFrame: (id) => clearTimeout(id),
    performance: { now: () => performance.now() },
    queueMicrotask, TextEncoder, TextDecoder,
    RN$Bridgeless: true, RN$enableMicrotasksInReact: true,
    RN$registerCallableModule: (name, factory) => { callable[name] = factory; },
    RN$handleException: (error) => { report(error); return true; },
    nativeFabricUIManager: fabric,
    __turboModuleProxy: turbo,
    nativeModuleProxy: new Proxy({}, { get: (_t, name) => (typeof name === 'string' ? turbo(name) : undefined) }),
    nativeLoggingHook: () => {},
    expo: { EventEmitter, NativeModule, SharedObject, SharedRef, modules: expoModules, getViewConfig: () => ({ validAttributes: {}, directEventTypes: {} }), uuidv4: () => require('crypto').randomUUID(), uuidv5: () => require('crypto').randomUUID() },
  };
  g.global = g;
  g.globalThis = g;
  g.window = g;
  g.self = g;
  vm.createContext(g);
  script.runInContext(g);

  // The leaderboard server, answered locally.
  g.fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    if (method !== 'GET') sent.push(JSON.parse(init.body).name);
    const body = { items: [] };
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body) };
  };
  if (errors.length) throw new Error('the bundle failed to start: ' + errors.map((e) => e.stack ?? e).join('\n'));
  (g.RN$AppRegistry ?? callable.AppRegistry()).runApplication('main', { rootTag: 1, initialProps: {}, fabric: true });

  // ---- the player ----------------------------------------------------------
  const all = () => { const out = []; walk(tree, (n) => out.push(n)); return out; };
  const labelOf = (n) => n.props.accessibilityLabel;
  const find = (label, view) => all().filter((n) => labelOf(n) === label && (!view || n.viewName === view)).pop();
  const findText = (text) => all().filter((n) => n.viewName === 'RCTText' && n.children.some((c) => c.props.text === text)).pop();
  const settle = (ms = 60) => sleep(ms);
  const until = async (what, probe, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
      const value = probe();
      if (value) return value;
    }
    throw new Error(`timed out waiting for ${what}; labels: ${all().map(labelOf).filter(Boolean).join(' | ')}; errors: ${errors.slice(0, 2).map((e) => e.stack).join('\n')}`);
  };
  const tap = async (node) => {
    const at = { identifier: 0, pageX: 20, pageY: 20, locationX: 5, locationY: 5, screenX: 20, screenY: 20, target: node.tag, force: 1 };
    touchId += 1;
    const t0 = performance.now();
    const down = { ...at, timestamp: t0, timeStamp: t0 };
    emit(node, 'topTouchStart', { ...down, touches: [down], changedTouches: [down], targetTouches: [down] }, PRIORITY.discrete);
    await sleep(40);
    const up = { ...at, timestamp: t0 + 40, timeStamp: t0 + 40 };
    if (node.viewName === 'AndroidTextInput') requestFocus(node);
    emit(node, 'topTouchEnd', { ...up, touches: [], changedTouches: [up], targetTouches: [] }, PRIORITY.discrete);
    await settle(200);
  };
  const type = async (text) => {
    for (const char of text) {
      const node = mounted.get(focused);
      const value = (node.props.text ?? '') + char;
      const eventCount = (eventCounts.get(node.tag) ?? 0) + 1;
      eventCounts.set(node.tag, eventCount);
      emit(node, 'topChange', { text: value, eventCount }, PRIORITY.discrete);
      await settle(30);
    }
  };
  const pressDone = async () => {
    const node = mounted.get(focused);
    emit(node, 'topSubmitEditing', { text: node.props.text });
    clearFocus(node);
    setKeyboard(false);
    await settle(100);
  };
  const pressBack = async () => {
    if (keyboard) { note('Back: the system closes the keyboard, the app gets no event'); setKeyboard(false); }
    else { note('Back: dialog asks JS to close'); emit(all().filter((n) => n.viewName === 'RCTModalHostView').pop(), 'topRequestClose'); }
    await settle(200);
  };
  const kill = () => { timers.forEach((t) => { clearTimeout(t); clearImmediate(t); }); };
  return { all, find, findText, until, tap, type, pressDone, pressBack, kill, settle, log, sent, errors, isFocused: () => focused !== null };
}

const NAME = 'Zoe';
const FIELD = 'Ton nom';
const CONTINUE = 'Fermer les paramètres';
const PICK = 'Choisir mon nom';
const KEY = '@traintrack/progress-v2';
const storedName = (disk) => JSON.parse(disk.get(KEY)).settings.playerName;

const pressableOf = (app, label) => app.until(label, () => app.find(label));
const buttonByText = (app, text) =>
  app.until(text, () => app.findText(text));
/** The Pressable behind the card: the Modal's first absolute-fill view. */
const backdrop = (app) => {
  const modal = app.all().filter((n) => n.viewName === 'RCTModalHostView').pop();
  let node = modal;
  while (node.children.length === 1) node = node.children[0];
  return node.children[0];
};

const CASES = [
  { label: 'Continue, keyboard open', expect: 'LOST', close: async (app) => app.tap(app.find(CONTINUE)) },
  { label: 'backdrop, keyboard open', expect: 'LOST', close: async (app) => app.tap(backdrop(app)) },
  { label: 'Back (keyboard), Back (dialog)', expect: 'LOST', close: async (app) => { await app.pressBack(); await app.pressBack(); } },
  { label: 'Back (keyboard), Continue', expect: 'LOST', close: async (app) => { await app.pressBack(); await app.tap(app.find(CONTINUE)); } },
  { label: 'Continue, late blur still delivered to React', expect: 'LOST', lenient: true, close: async (app) => app.tap(app.find(CONTINUE)) },
  { label: 'Back, Back, late blur still delivered to React', expect: 'LOST', lenient: true, close: async (app) => { await app.pressBack(); await app.pressBack(); } },
  { label: 'control: Done key, Continue', expect: 'saved', close: async (app) => { await app.pressDone(); await app.tap(app.find(CONTINUE)); } },
  { label: 'control: tap the scroll area, Continue', expect: 'saved', close: async (app) => { await app.tap(app.findText('Paramètres') ?? app.findText('Langue')); await app.tap(app.find(CONTINUE)); } },
];

async function runCase({ label, close, lenient }) {
  const disk = new Map();
  // First launch: the tutorial opens by itself; the save records it as seen.
  let app = launch(disk);
  await app.until('first save', () => disk.has(KEY) && JSON.parse(disk.get(KEY)).tutorialSeen && JSON.parse(disk.get(KEY)).playerId);
  app.kill();

  app = launch(disk, { lenient });
  await app.tap(await pressableOf(app, 'Ouvrir le classement'));
  await app.tap(await buttonByText(app, PICK));
  await app.tap(await app.until(FIELD, () => app.find(FIELD, 'AndroidTextInput')));
  await app.type(NAME);
  const typed = app.find(FIELD, 'AndroidTextInput').props.text;
  const from = app.log.length;
  await close(app);
  const open = Boolean(app.find(FIELD, 'AndroidTextInput'));
  const trace = app.log.slice(from);
  await sleep(2600); // LeaderboardSync sends 2 s after a change
  const stored = storedName(disk);
  const bannerStillAsks = Boolean(app.findText(PICK));
  let reopened = '(banner gone)';
  if (bannerStillAsks) {
    await app.tap(app.findText(PICK));
    reopened = JSON.stringify((await app.until(FIELD, () => app.find(FIELD, 'AndroidTextInput'))).props.text);
  }
  const { sent, errors } = app;
  app.kill();

  const next = launch(disk);
  await pressableOf(next, 'Ouvrir le classement');
  const afterRestart = storedName(disk);
  next.kill();
  return { label, typed, open, stored, bannerStillAsks, reopened, sent, afterRestart, trace, errors: [...errors, ...next.errors] };
}

module.exports = { launch };
if (require.main === module) {
  (async () => {
    console.log(`Android bundle ${path.basename(bundlePath)}`);
    const expected = process.env.EXPECT === 'fixed' ? () => 'saved' : (c) => c.expect;
    const results = await Promise.all(CASES.map((c) => runCase(c)));
    let ok = true;
    results.forEach((r, i) => {
      const got = r.stored === NAME ? 'saved' : 'LOST';
      const want = expected(CASES[i]);
      ok &&= got === want && !r.open && r.typed === NAME && r.errors.length === 0;
      console.log(
        `[${got.padEnd(5)}] ${r.label}\n        typed=${JSON.stringify(r.typed)} dialog closed=${!r.open} stored=${JSON.stringify(r.stored)} after restart=${JSON.stringify(r.afterRestart)} ` +
          `"${PICK}" still shown=${r.bannerStillAsks} field on reopening=${r.reopened} names sent=${JSON.stringify(r.sent)}\n        ${r.trace.join('\n        ')}`,
      );
      r.errors.slice(0, 2).forEach((e) => console.log('        app error: ' + String(e.stack ?? e).slice(0, 800)));
    });
    console.log(ok ? `all ${results.length} cases as expected` : 'UNEXPECTED RESULT');
    process.exit(ok ? 0 : 1);
  })().catch((error) => {
    console.error(error);
    process.exit(2);
  });
}
