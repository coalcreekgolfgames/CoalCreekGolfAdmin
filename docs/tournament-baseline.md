# Tournament Baseline

This repo assumes three distinct layers for individual tournament entry:

- `tournament_players`: the tournament roster
- `play_groups`: the tournament tee groups
- `play_group_members`: the player-to-group assignment

## Baseline model

- A player can open a tournament after they have an active `tournament_players` row.
- A player can enter individual tournament yardage only after they also have:
  - a `play_groups` row for that tournament
  - a `play_group_members` row linking their user to that play group

## Why this matters

For individual tournaments, roster membership alone is not enough for the player app yardage flow.

The expected setup is:

1. Add the player to `tournament_players`.
2. Create or confirm the relevant `play_groups` row for the tournament.
3. Add the player to `play_group_members` for that group.

## Baseline schema and RLS

The baseline migrations for the current app state do two things:

- add read policies so tournament members and tournament owners can read tournament `play_groups` and `play_group_members`
- add Tournament Details fields on `public.tournaments`, including `course_name`

`course_name` remains in schema for future multi-course support and defaults to `Coal Creek Golf Resort`.
