/**
 * Stands in for the PocketBase server on 127.0.0.1:18090 (config.ts). It is a
 * process of its own, so it outlives a killed app. It never decides anything by
 * itself: a request waits until the control port says what happens to it.
 *
 *   POST /reset {records}   forget everything, start with these records
 *   GET  /state             {requests, records}
 *   POST /apply?id=         carry the request out, answer kept back
 *   POST /respond?id=       send the kept answer
 *   POST /drop?id=          cut the connection without carrying the request out
 *   POST /refuse?id=        answer 503 without carrying the request out
 */
import http from 'node:http';

const PORT = 18090;
const CONTROL_PORT = 18091;
const COLLECTION = '/api/collections/scores/records';

let records = new Map();
let requests = new Map();
let nextId = 1;

const read = (request) =>
  new Promise((resolve) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => resolve(text ? JSON.parse(text) : {}));
  });
const json = (response, status, body) => {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
};

http
  .createServer(async (request, response) => {
    const body = await read(request);
    const id = nextId;
    nextId += 1;
    const entry = { id, method: request.method, url: request.url, body, applied: null, gone: false, response };
    response.on('close', () => {
      entry.gone ||= !response.writableFinished;
    });
    requests.set(id, entry);
  })
  .listen(PORT, '127.0.0.1');

/**
 * PocketBase's answers (docs/leaderboard-api.md): 404 to a GET or PATCH of a missing
 * record and to a PATCH whose `rev` is not above the stored one (the Update rule),
 * 400 to a POST of a known id. A number field that was never sent reads 0.
 */
function apply(entry) {
  const recordId = entry.method === 'POST' ? entry.body.id : entry.url.slice(COLLECTION.length + 1);
  const known = records.has(recordId);
  if (entry.method === 'GET') {
    entry.applied = known ? 200 : 404;
  } else if (entry.method === 'PATCH' && known && entry.body.rev > records.get(recordId).rev) {
    records.set(recordId, { ...records.get(recordId), ...entry.body });
    entry.applied = 200;
  } else if (entry.method === 'POST' && !known) {
    records.set(recordId, { rev: 0, ...entry.body });
    entry.applied = 200;
  } else {
    entry.applied = entry.method === 'PATCH' ? 404 : 400;
  }
  entry.answer = entry.applied === 200 ? { ...records.get(recordId) } : {};
  return { status: entry.applied, recordId, record: records.get(recordId) ?? null, gone: entry.gone };
}

http
  .createServer(async (request, response) => {
    const url = new URL(request.url, 'http://control');
    const body = await read(request);
    const entry = requests.get(Number(url.searchParams.get('id')));
    switch (url.pathname) {
      case '/reset':
        requests.forEach((item) => item.response.destroy());
        requests = new Map();
        records = new Map(Object.entries(body.records ?? {}));
        return json(response, 200, {});
      case '/state':
        return json(response, 200, {
          requests: [...requests.values()].map(({ response: _response, answer: _answer, ...item }) => item),
          records: Object.fromEntries(records),
        });
      case '/apply': {
        const result = apply(entry);
        if (entry.gone) {
          requests.delete(entry.id);
        }
        return json(response, 200, result);
      }
      case '/respond':
        json(entry.response, entry.applied, entry.answer);
        requests.delete(entry.id);
        return json(response, 200, {});
      case '/refuse':
        json(entry.response, 503, {});
        requests.delete(entry.id);
        return json(response, 200, {});
      case '/drop':
        entry.response.destroy();
        requests.delete(entry.id);
        return json(response, 200, {});
      default:
        return json(response, 404, {});
    }
  })
  .listen(CONTROL_PORT, '127.0.0.1', () => console.log('leaderboard stub ready'));
