/** D-33: two plans within one native round trip: 14 reminders, then 7 with reminders off. */
import { save, scenario } from '../app';
import { notificationDevice } from '../device/notifications';

scenario('reminder_syncs_overlap', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await app.tap('reminder');
    notificationDevice.hold();
    await app.tap('reminderHour', { hour: 20 });
    await app.tap('reminderHour', { hour: 12 });
    notificationDevice.release();
    await app.settle();
    notificationDevice.hold();
    await app.tap('reminderHour', { hour: 9 });
    await app.tap('reminder');
    notificationDevice.release();
    await app.settle();
    await app.closeSettings();
  },
]);
