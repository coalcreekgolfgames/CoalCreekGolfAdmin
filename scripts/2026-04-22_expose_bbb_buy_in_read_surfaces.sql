-- Make BBB buy-in fully backend-readable for Expo settlement surfaces.
--
-- round_games.buy_in_cents is the canonical regular-round game buy-in. Keep
-- BBB read models exposing it directly so Expo live/history settlement logic
-- does not depend on local draft or saved-round values once backend data exists.

create or replace view public.v_round_game_bbb_hole_history as
select
  rg.round_id,
  rg.id as round_game_id,
  rg.status,
  rg.created_by_user_id,
  rg.name,
  bh.id as round_game_bbb_hole_id,
  bh.hole_number,
  bh.bingo_winner_participant_id,
  bh.bango_winner_participant_id,
  bh.bongo_winner_participant_id,
  bingo_participant.display_name as bingo_winner_display_name,
  bango_participant.display_name as bango_winner_display_name,
  bongo_participant.display_name as bongo_winner_display_name,
  hs.participant_id,
  score_participant.user_id,
  score_participant.display_name as participant_display_name,
  score_participant.seat_order,
  hs.score,
  rg.buy_in_cents
from public.round_games rg
join public.round_game_bbb_holes bh
  on bh.round_game_id = rg.id
left join public.round_game_participants bingo_participant
  on bingo_participant.round_game_id = rg.id
 and bingo_participant.participant_id = bh.bingo_winner_participant_id
left join public.round_game_participants bango_participant
  on bango_participant.round_game_id = rg.id
 and bango_participant.participant_id = bh.bango_winner_participant_id
left join public.round_game_participants bongo_participant
  on bongo_participant.round_game_id = rg.id
 and bongo_participant.participant_id = bh.bongo_winner_participant_id
left join public.round_game_bbb_hole_scores hs
  on hs.round_game_bbb_hole_id = bh.id
left join public.round_game_participants score_participant
  on score_participant.round_game_id = rg.id
 and score_participant.participant_id = hs.participant_id
where rg.game_type = 'bingo_bango_bongo';

comment on view public.v_round_game_bbb_hole_history is
  'BBB hole-by-hole detail rows, including every saved participant score, winner selections, and backend buy-in cents for settlement history.';
