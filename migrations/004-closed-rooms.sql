-- Keep a closure marker so connected players receive a final safe snapshot.
ALTER TABLE cards_rooms ADD COLUMN IF NOT EXISTS closed_at timestamptz;
