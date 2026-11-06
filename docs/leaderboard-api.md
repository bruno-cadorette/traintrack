# Leaderboard server (PocketBase)

The online leaderboard is a PocketBase server used as a plain key-value store
through its default records API: no server code, one record per player,
replaced whenever the player's totals or name change. Put the server's base
URL in `src/leaderboard/config.ts` (`LEADERBOARD_URL`, for example
`https://traintrack.pockethost.io`, no trailing slash). While it is empty the
game sends nothing and the leaderboard screen says it is not set up yet.

## Collection to create: `scores` (type Base)

| Field        | Type   | Meaning                                                     |
| ------------ | ------ | ----------------------------------------------------------- |
| `id`         | system | first 15 characters of `playerId`, set by the game          |
| `playerId`   | Text   | the player's random id, 24 lowercase letters and digits     |
| `name`       | Text   | 1 to 16 characters, chosen in the game's settings           |
| `day`        | Text   | the player's local date `dayTickets` belongs to (`2026-11-06`) |
| `stars`      | Number | campaign stars won in total                                 |
| `levels`     | Number | levels beaten in total: campaign levels plus Inferno levels |
| `tickets`    | Number | tickets earned in total (shopping does not lower it)        |
| `dayTickets` | Number | tickets earned on `day`                                     |

Keep the `id` field's default pattern (`^[a-z0-9]+$`, 15 characters): the game
creates each record with its own id so it can update it later without
looking it up.

API rules, since players are not signed in:

| Rule   | Value                            |
| ------ | -------------------------------- |
| List   | empty (anyone)                   |
| View   | empty (anyone)                   |
| Create | empty (anyone)                   |
| Update | empty (anyone)                   |
| Delete | locked (superusers only), to tidy up |

PocketBase allows calls from any origin by default, which the web build
(the Claude artifact) needs; keep it that way.

## What the game sends

Save, with `{id}` = the first 15 characters of `playerId`:

1. `PATCH /api/collections/scores/records/{id}` with the record as JSON.
2. If that answers `404` (first time), `POST /api/collections/scores/records`
   with the same JSON plus `"id": "{id}"`.

```json
{
  "playerId": "k3f9a2x0q8m1z7c4v6b2n5t9",
  "name": "Bruno",
  "day": "2026-11-06",
  "stars": 42,
  "levels": 31,
  "tickets": 1250,
  "dayTickets": 75
}
```

The game sends a record only while the player has a name, and at most once
every couple of seconds.

Read a board:

```
GET /api/collections/scores/records?sort=-{field}&perPage=50&skipTotal=1&fields=playerId,name,{field}
```

with `{field}` = `stars`, `levels`, `tickets`, or `dayTickets` for today's
board, which also adds `&filter=day='2026-11-06'`. The game reads `items`
from the usual PocketBase list response, drops malformed rows and re-sorts
what it gets.

## Notes

- No authentication: anyone can write any record. Fine for playing among
  friends; do not use it for anything that matters.
- Names come from players: the game shows them as plain text, and so should
  anything else that displays them.
