/** Remote control of the leaderboard stub (server/leaderboard-stub.mjs). */
import { realNode } from './node';

const CONTROL = 'http://127.0.0.1:18091';

export type ServerRequest = {
  id: number;
  method: string;
  url: string;
  body: Record<string, unknown>;
  applied: number | null;
  gone: boolean;
};
type Applied = { status: number; recordId: string; record: object | null; gone: boolean };

async function control<T>(path: string, body?: object): Promise<T> {
  const response = await realNode.fetch(`${CONTROL}${path}`, {
    method: body ? 'POST' : 'GET',
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return (await response.json()) as T;
}

export const server = {
  reset: (records: Record<string, object> = {}) => control('/reset', { records }),
  requests: async () => (await control<{ requests: ServerRequest[] }>('/state')).requests,
  records: async () => (await control<{ records: Record<string, object> }>('/state')).records,
  apply: (id: number) => control<Applied>(`/apply?id=${id}`, {}),
  respond: (id: number) => control(`/respond?id=${id}`, {}),
  drop: (id: number) => control(`/drop?id=${id}`, {}),
  refuse: (id: number) => control(`/refuse?id=${id}`, {}),
};

export function recordIdOf(request: ServerRequest): string {
  return request.method === 'PATCH' ? request.url.split('/').pop()! : String(request.body.id);
}
