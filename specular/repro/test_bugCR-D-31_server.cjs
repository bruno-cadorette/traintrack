// Shared helper for the CR-D-31 reproduction: talks to a real, stock PocketBase
// that holds the `scores` collection described in docs/leaderboard-api.md.
const BASE = 'http://127.0.0.1:18090';
const RECORDS = `${BASE}/api/collections/scores/records`;
const ADMIN = { identity: 'admin@example.test', password: 'local-test-only' };

const number = (name) => ({ name, type: 'number', required: false, onlyInt: true, min: 0, max: null });
/** Fields and rules of docs/leaderboard-api.md: anyone may list, view, create, update. */
const SCORES = {
  name: 'scores', type: 'base', system: false,
  listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: null,
  fields: [
    { name: 'id', type: 'text', system: true, primaryKey: true, required: true,
      autogeneratePattern: '[a-z0-9]{15}', pattern: '^[a-z0-9]+$', min: 15, max: 15 },
    { name: 'name', type: 'text', required: true, min: 1, max: 16 },
    { name: 'day', type: 'text', required: false, min: 0, max: 10, pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    number('stars'), number('levels'), number('tickets'), number('dayTickets'),
  ],
  indexes: [],
};

async function call(fetchImpl, method, url, body, token) {
  const response = await fetchImpl(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function login(fetchImpl) {
  const answer = await call(fetchImpl, 'POST', `${BASE}/api/collections/_superusers/auth-with-password`, ADMIN);
  if (answer.status !== 200) throw new Error(`admin login: ${JSON.stringify(answer)}`);
  return answer.body.token;
}

/** Empties the server and (re)creates the collection. Test set-up only. */
async function reset(fetchImpl) {
  const token = await login(fetchImpl);
  await call(fetchImpl, 'DELETE', `${BASE}/api/collections/scores`, undefined, token);
  const made = await call(fetchImpl, 'POST', `${BASE}/api/collections`, SCORES, token);
  if (made.status !== 200) throw new Error(`create collection: ${JSON.stringify(made)}`);
}

/**
 * The player's real rank, asked the way any client may ask under the documented
 * rules (no login): 1 + the number of records with a strictly higher value.
 */
async function realRank(fetchImpl, field, value, day) {
  const filter = field === 'dayTickets' ? `(day='${day}' && ${field}>${value})` : `(${field}>${value})`;
  const query = new URLSearchParams({ filter, perPage: '1', fields: 'id' });
  const answer = await call(fetchImpl, 'GET', `${RECORDS}?${query}`);
  if (answer.status !== 200) throw new Error(`rank: ${JSON.stringify(answer)}`);
  return answer.body.totalItems + 1;
}

const otherPlayer = (index, day) => ({
  playerId: `other${String(index).padStart(19, '0')}`.replace(/^(.{5})0{9}(.*)$/, '$1$2000000000'),
  name: `Player ${index}`,
  day,
  stars: index * 2,
  levels: index,
  tickets: index * 20,
  dayTickets: index * 5,
});

/**
 * A plain HTTP transport with the shape of fetch, for Jest only: there, React
 * Native's fetch sits on a native network module that does not exist. It sends
 * real requests and returns the server's real answers.
 */
function nodeFetch(url, init = {}) {
  return new Promise((resolve, reject) => {
    const request = require('http').request(url, { method: init.method || 'GET', headers: init.headers }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({
        ok: response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode,
        text: async () => text,
        json: async () => JSON.parse(text),
      }));
    });
    request.on('error', reject);
    request.end(init.body);
  });
}

module.exports = { nodeFetch, BASE, RECORDS, call, reset, realRank, otherPlayer };
