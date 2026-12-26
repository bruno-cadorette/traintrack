/** D-28: two first submissions; the POST of the older one creates the record, the newer is refused. */
import { save, scenario } from '../app';

const unapplied = (requests: { applied: number | null; method: string }[], method: string) =>
  requests.find((request) => request.applied === null && request.method === method)!;

scenario('first_submission_race', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }, null) }), [
  async (app) => {
    await app.launch();
    const [patchA] = await app.sendDelay();
    await app.serverHandles(patchA!);
    await app.answerArrives(patchA!);
    const postA = unapplied(await app.requests(1), 'POST') as typeof patchA;
    await app.tap('dailyPuzzle');
    await app.draw(1);
    const patchB = unapplied(await app.sendDelay(2), 'PATCH') as typeof patchA;
    await app.serverHandles(patchB!);
    await app.answerArrives(patchB!);
    const posts = (await app.requests(2)).filter(({ method }) => method === 'POST');
    const postB = posts.find(({ id }) => id !== postA!.id)!;
    await app.serverHandles(postA!);
    await app.answerArrives(postA!);
    await app.serverHandles(postB);
    await app.answerArrives(postB); // 400, no retry
    await app.pass(3000);
  },
]);
