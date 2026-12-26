type DialogConfig = { buttonPositive?: string; buttonNegative?: string; buttonNeutral?: string };
type DialogAction = (action: string, key?: number) => void;

let dialog: { config: DialogConfig; onAction: DialogAction } | null = null;
const KEYS = { buttonPositive: -1, buttonNegative: -2, buttonNeutral: -3 };

/** Android's alert dialog; `press` is the player's tap on one of its buttons. */
export const nativeDialogs = {
  getConstants: () => ({ buttonClicked: 'buttonClicked', dismissed: 'dismissed', ...KEYS }),
  showAlert(config: DialogConfig, _onError: unknown, onAction: DialogAction) {
    dialog = { config, onAction };
  },
};

export function pressDialogButton(label: string): void {
  const shown = dialog;
  dialog = null;
  const key = (Object.keys(KEYS) as (keyof typeof KEYS)[]).find((name) => shown?.config[name] === label);
  if (!shown || !key) {
    throw new Error(`specular: no alert button "${label}" (${JSON.stringify(shown?.config)})`);
  }
  shown.onAction('buttonClicked', KEYS[key]);
}

export const nativeAppState = {
  getConstants: () => ({ initialAppState: 'active' }),
  getCurrentAppState: (done: (state: { app_state: string }) => void) => done({ app_state: 'active' }),
  addListener: () => undefined,
  removeListeners: () => undefined,
};
