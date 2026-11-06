# Leaderboard server API

The game talks to a small key-value server: one record per player, replaced
whenever the player's totals or name change. Set its base URL in
`src/leaderboard/config.ts` (`LEADERBOARD_URL`); while it is empty the game
sends nothing and the leaderboard screen says it is not set up yet.

Every response must allow cross-origin calls, since the web build runs on
another origin (the Claude artifact, for one):

```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, PUT, OPTIONS
Access-Control-Allow-Headers: Content-Type
```

and `OPTIONS` requests must answer `204` with those headers.

## Save a player — `PUT /scores/{playerId}`

`playerId` is 16 to 32 lowercase letters and digits, made by the game once
and kept for good. Body (JSON):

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

| Field        | Meaning                                                          |
| ------------ | ---------------------------------------------------------------- |
| `name`       | 1 to 16 characters, chosen in the game's settings                |
| `day`        | the player's local date that `dayTickets` belongs to             |
| `stars`      | campaign stars won in total                                      |
| `levels`     | levels beaten in total: campaign levels plus Inferno levels      |
| `tickets`    | tickets earned in total (shopping does not lower it)             |
| `dayTickets` | tickets earned on `day`                                          |

Store the body under the key `playerId`, replacing what was there. Answer
`200` or `204`. The game sends a record only while the player has a name.

## Read a board — `GET /leaderboard?board=…&limit=50[&day=YYYY-MM-DD]`

`board` is one of:

| `board`   | Ranks by     | Players included                      |
| --------- | ------------ | ------------------------------------- |
| `stars`   | `stars`      | everyone                              |
| `levels`  | `levels`     | everyone                              |
| `tickets` | `tickets`    | everyone                              |
| `day`     | `dayTickets` | only records whose `day` equals `day` |

Answer `200` with the best `limit` players, best first:

```json
{
  "entries": [
    { "playerId": "k3f9a2x0q8m1z7c4v6b2n5t9", "name": "Bruno", "value": 42 }
  ]
}
```

`value` is the ranked field for that board. The game drops malformed rows and
re-sorts what it gets, so ordering mistakes on the server are harmless.

## Notes

- There is no authentication: anyone can write any record. Fine for playing
  among friends; do not use it for anything that matters.
- Names come from players: the game shows them as plain text, and so should
  anything else that displays them.
