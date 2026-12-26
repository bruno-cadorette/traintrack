import { deviceDir, realNode } from '../node';

type NativeCall = { turn: number; run: () => unknown; resolve: (value: unknown) => void };
type Scheduled = { id: string; at: number };

const fs = realNode.require('node:fs') as typeof import('node:fs');
const file = `${deviceDir}/notifications.json`;

let queue: NativeCall[] = [];
let turn = 0;
let turnOpen = false;
let held = false;
let stepping = false;
let granted = true;

/** The system keeps scheduled notifications when the app is killed, hence a file. */
function readScheduled(): Scheduled[] {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Scheduled[]) : [];
}
function writeScheduled(list: Scheduled[]): void {
  fs.writeFileSync(file, JSON.stringify(list));
}

function step(): void {
  const first = queue[0];
  if (!first) {
    return;
  }
  // Calls made in one JavaScript turn (one Promise.all) take effect together.
  const batch = queue.filter((call) => call.turn === first.turn);
  queue = queue.filter((call) => call.turn !== first.turn);
  const results = batch.map((call) => call.run());
  batch.forEach((call, index) => call.resolve(results[index]));
}

function drain(): void {
  if (stepping || held) {
    return;
  }
  stepping = true;
  void realNode.immediate().then(() => {
    stepping = false;
    if (!held && queue.length > 0) {
      step();
      drain();
    }
  });
}

function call(run: () => unknown): Promise<unknown> {
  if (!turnOpen) {
    turnOpen = true;
    turn += 1;
    queueMicrotask(() => {
      turnOpen = false;
    });
  }
  const answer = new Promise((resolve) => queue.push({ turn, run, resolve }));
  drain();
  return answer;
}

/** What expo-notifications' JavaScript finds behind requireNativeModule. */
export const nativeNotifications = {
  scheduler: {
    cancelAllScheduledNotificationsAsync: () => call(() => writeScheduled([])),
    scheduleNotificationAsync: (id: string, _content: unknown, trigger: { timestamp: number }) =>
      call(() => {
        writeScheduled([...readScheduled(), { id, at: Number(trigger.timestamp) }]);
        return id;
      }),
  },
  permissions: {
    getPermissionsAsync: () => call(() => ({ granted, canAskAgain: !granted })),
    requestPermissionsAsync: () => call(() => ({ granted, canAskAgain: !granted })),
  },
  channels: {
    setNotificationChannelAsync: (_id: string, channel: object) => call(() => channel),
  },
};

export const notificationDevice = {
  pendingCalls: () => queue.length,
  held: () => held,
  setGranted(value: boolean): void {
    granted = value;
  },
  /** Reminders still to come: one whose time has passed has rung. */
  scheduled: (): Date[] =>
    readScheduled()
      .filter(({ at }) => at > Date.now())
      .map(({ at }) => new Date(at)),
  hold(): void {
    held = true;
  },
  /** Carries out the oldest native call (or Promise.all of calls). */
  step,
  release(): void {
    held = false;
    drain();
  },
};
