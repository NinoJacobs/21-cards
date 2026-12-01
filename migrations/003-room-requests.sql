-- Preserve existing rooms and occupied seats.
ALTER TABLE cards_rooms ADD COLUMN IF NOT EXISTS join_requests jsonb NOT NULL DEFAULT '[]'::jsonb;
