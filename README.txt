
This patch adds reusable seed scripts for two large tournament test datasets.

Files included:
- AdminPage/golf-tournament-admin-starter/scripts/seed_test_tournaments.mjs
- AdminPage/golf-tournament-admin-starter/scripts/delete_test_tournaments.mjs

What the seed creates:
- 2 tournaments:
  - [Seed] Scramble QA 114
  - [Seed] Ironman QA 114
- 114-player roster in each tournament
  - your real admin/user account is one of the 114
  - 113 seed users are created if they do not already exist

Important detail:
- to preserve clean 4-player team structure AND leave the manual-test slots blank,
  not every rostered player gets a seeded round
- all seeded groups have full 18-hole data
- the reserved blank / standby players are intentionally left without rounds

Blank manual-test seats:
- Scramble:
  - you
  - Blank Group One
  - Blank Group Two
  - Blank Group Three
- Ironman:
  - you
  - Blank Group One
  - Blank Group Two
  - Blank Group Three
  - Paired Group One
  - Paired Group Two
  - Paired Group Three
  - Paired Group Four
- Standby users with no rounds:
  - Standby One
  - Standby Two

Seeded data totals:
- Scramble:
  - 114 tournament players
  - 108 players with completed 18-hole rounds
  - 4 blank test seats
  - 2 standby players with no rounds
- Ironman:
  - 114 tournament players
  - 104 players with completed 18-hole rounds
  - 8 blank test seats
  - 2 standby players with no rounds

Flights:
- the script attempts to assign Flight A / Flight B / Flight C on tournament_players
- if your schema supports flight_name, the admin live leaderboard should break into flights
- for Ironman, the two blank groups are intentionally placed in different flights:
  - your blank group in Flight A
  - paired blank group in Flight B

How to run (PowerShell):
1. open terminal in:
   C:\Android\CoalCreekStats\AdminPage\golf-tournament-admin-starter
2. set your admin email:
   $env:TEST_OWNER_EMAIL="you@example.com"
3. run:
   node scripts/seed_test_tournaments.mjs

How to clean them up later:
1. in the same folder:
   $env:TEST_OWNER_EMAIL="you@example.com"
2. run:
   node scripts/delete_test_tournaments.mjs

Notes:
- the script reads .env.local for your Supabase URL and service role key
- the seed users use deterministic emails like:
  seed.golf.player001@example.com
- default password for created seed users:
  CoalCreek123!
- the script tries to call submit_round if your database has that RPC
- if submit_round is unavailable, the raw rounds + hole scores are still inserted
