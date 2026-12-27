# Leaderboard server (PocketBase)

The online leaderboard is a PocketBase server used as a plain key-value store
through its default records API: no server code, one record per player,
replaced whenever the player's totals or name change. The server's base URL
is `LEADERBOARD_URL` in `src/leaderboard/config.ts`, currently
`https://leaderboard.miclamb.com` (no trailing slash). Set it to an empty
string to turn the online leaderboard off.

## Collection to create: `scores` (type Base)

| Field        | Type   | Meaning                                                     |
| ------------ | ------ | ----------------------------------------------------------- |
| `id`         | system | set by the game: the first 15 characters of its player id   |
| `name`       | Text   | 0 to 16 characters, chosen in the game's settings; empty once the player leaves the boards |
| `day`        | Text   | the player's local date `dayTickets` belongs to (`2026-11-06`) |
| `stars`      | Number | campaign stars won in total                                 |
| `levels`     | Number | levels beaten in total: campaign levels plus Inferno levels |
| `tickets`    | Number | tickets earned in total (shopping does not lower it)        |
| `dayTickets` | Number | tickets earned on `day`                                     |
| `rev`        | Number | optional: goes up by one with each update (see "Late requests") |

Keep the `id` field's default pattern (`^[a-z0-9]+$`, 15 characters) and
allow ids to be given on create (PocketBase's default): the game creates each
record with its own id so it can update it later without looking it up or
saving anything. The player's id stays in the game; the server only sees
the record id.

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

Save, with `{id}` = the first 15 characters of the player's id:

1. `GET /api/collections/scores/records/{id}` to read what the server holds.
2. `PATCH` on the same URL with the record as JSON. Totals never go down in one
   game, so the higher of the two values is kept for `stars`, `levels` and
   `tickets`, and for `dayTickets` when `day` is the same: an older copy of a
   transferred save cannot lower the player's record.
3. If the first request answers `404` (first time), `POST
   /api/collections/scores/records` instead, with the same JSON plus
   `"id": "{id}"`.

```json
{
  "name": "Bruno",
  "day": "2026-11-06",
  "stars": 42,
  "levels": 31,
  "tickets": 1250,
  "dayTickets": 75
}
```

The game sends a record only while the player has a name and their progress can
be saved, at most once every couple of seconds, and one at a time. A request
that fails for a passing reason (no network, no answer within the time limit,
`408`, `429`, `5xx`) is tried again after 15 seconds, then at growing intervals
up to 10 minutes, and when the player comes back to the game.

### Leaving the boards

A player who clears their name is taken off the boards. Players cannot delete
records, so the game empties theirs: `PATCH` with `"name": ""` and every total
at `0`. A server where `name` is still required (minimum of 1 character)
answers `400`; the game then sends the name `-` instead. Rows with no name, or
named `-` with a total of `0`, are not shown.

To accept empty names, turn off "Nonempty" and set the minimum length to 0 on
the `name` field.

### Late requests

A request the game has given up on can still reach the server, after a newer
one. To have the server refuse it, add the `rev` field (Number, "Nonzero" off)
and set the Update rule to:

```
@request.body.rev > rev
```

The game sends `rev` only when the record it reads has one, so it works with or
without this field. Versions of the game from before `rev` existed never send
it: with this rule in place, they can no longer update their record.

## What the game reads

Read a board:

```
GET /api/collections/scores/records?sort=-{field}&perPage=50&skipTotal=1&fields=id,name,{field}
```

with `{field}` = `stars`, `levels`, `tickets`, or `dayTickets` for today's
board, which also adds `&filter=(day='2026-11-06')`. The game reads `items`
from the usual PocketBase list response, drops malformed rows and re-sorts
what it gets.

When the list is full (50 rows) and the player is further down, the game asks
how many players are ahead of them:

```
GET /api/collections/scores/records?filter=({field}>{value} && id!='{id}')&perPage=1&fields=id
```

with `&& day='2026-11-06'` added to the filter for today's board. The rank is
the response's `totalItems` plus one.

## Notes

- No authentication: anyone can write any record. Fine for playing among
  friends; do not use it for anything that matters.
- Names come from players: the game shows them as plain text, and so should
  anything else that displays them.
