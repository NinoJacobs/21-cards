-- Add seats without removing the legacy two-player columns or resetting games.
ALTER TABLE cards_rooms ADD COLUMN IF NOT EXISTS seats jsonb DEFAULT '[]'::jsonb;
UPDATE cards_rooms SET seats=jsonb_build_array(host_id,guest_id)
WHERE seats IS NULL OR jsonb_array_length(seats)=0;
