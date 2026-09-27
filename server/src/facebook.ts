import { timingSafeEqual } from 'node:crypto';

import type { FacebookConfig } from './config';
import { hmacSha256 } from './tokens';

export type FacebookProfile = {
  id: string;
  /** First name and initial, so strangers on the world ranking never see a full name. */
  displayName: string;
  avatarUrl: string | null;
};

export type FacebookClient = {
  authorizeUrl(redirectUri: string, state: string): string;
  exchangeCode(redirectUri: string, code: string): Promise<string>;
  fetchProfile(accessToken: string): Promise<FacebookProfile>;
  /** Friends who also play and allowed the app to see them. */
  fetchFriendIds(accessToken: string): Promise<string[]>;
  /** User id from a signed request posted by Facebook, or null if the signature is wrong. */
  parseSignedRequest(signedRequest: string): string | null;
};

/** Friend lists are paged; a few pages cover anyone's friends who play. */
const MAX_FRIEND_PAGES = 10;

export function shortDisplayName(firstName: string, lastName: string): string {
  const first = firstName.trim();
  const initial = lastName.trim().charAt(0);
  return (initial ? `${first} ${initial.toUpperCase()}.` : first).slice(0, 40) || 'Facebook';
}

type GraphError = { error?: { message?: string } };

export function createFacebookClient(
  config: FacebookConfig,
  fetchImpl: typeof fetch = fetch,
): FacebookClient {
  const graph = `https://graph.facebook.com/${config.graphVersion}`;

  async function getJson<T>(url: URL): Promise<T> {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
    const body = (await response.json()) as T & GraphError;
    if (!response.ok) {
      throw new Error(`Facebook : ${body.error?.message ?? response.status}`);
    }
    return body;
  }

  /** Signs Graph calls made with a user token, as Facebook recommends for server apps. */
  function userUrl(path: string, accessToken: string): URL {
    const url = new URL(`${graph}${path}`);
    url.searchParams.set('access_token', accessToken);
    url.searchParams.set('appsecret_proof', hmacSha256(config.appSecret, accessToken).toString('hex'));
    return url;
  }

  return {
    authorizeUrl(redirectUri, state) {
      const url = new URL(`https://www.facebook.com/${config.graphVersion}/dialog/oauth`);
      url.searchParams.set('client_id', config.appId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('state', state);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', 'public_profile,user_friends');
      return url.toString();
    },

    async exchangeCode(redirectUri, code) {
      const url = new URL(`${graph}/oauth/access_token`);
      url.searchParams.set('client_id', config.appId);
      url.searchParams.set('client_secret', config.appSecret);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('code', code);
      const body = await getJson<{ access_token?: string }>(url);
      if (!body.access_token) {
        throw new Error('Facebook : jeton absent.');
      }
      return body.access_token;
    },

    async fetchProfile(accessToken) {
      const url = userUrl('/me', accessToken);
      url.searchParams.set('fields', 'id,first_name,last_name,picture.width(128).height(128)');
      const body = await getJson<{
        id: string;
        first_name?: string;
        last_name?: string;
        picture?: { data?: { url?: string; is_silhouette?: boolean } };
      }>(url);
      const picture = body.picture?.data;
      return {
        id: body.id,
        displayName: shortDisplayName(body.first_name ?? '', body.last_name ?? ''),
        avatarUrl: picture?.url && !picture.is_silhouette ? picture.url : null,
      };
    },

    async fetchFriendIds(accessToken) {
      const ids: string[] = [];
      let url: URL | null = userUrl('/me/friends', accessToken);
      url.searchParams.set('fields', 'id');
      url.searchParams.set('limit', '500');
      for (let page = 0; url && page < MAX_FRIEND_PAGES; page += 1) {
        const body: { data?: { id: string }[]; paging?: { next?: string } } = await getJson(url);
        ids.push(...(body.data ?? []).map(({ id }) => id));
        url = body.paging?.next ? new URL(body.paging.next) : null;
      }
      return ids;
    },

    parseSignedRequest(signedRequest) {
      const [signature, payload] = signedRequest.split('.');
      if (!signature || !payload) {
        return null;
      }
      const expected = hmacSha256(config.appSecret, payload);
      const actual = Buffer.from(signature, 'base64url');
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
        return null;
      }
      try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
          algorithm?: string;
          user_id?: string;
        };
        return data.algorithm?.toUpperCase() === 'HMAC-SHA256' && data.user_id ? data.user_id : null;
      } catch {
        return null;
      }
    },
  };
}
