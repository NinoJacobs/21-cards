-- Presence is separate from card state so heartbeats never invalidate moves.
CREATE TABLE IF NOT EXISTS cards_presence (
 room_id uuid NOT NULL REFERENCES cards_rooms(id) ON DELETE CASCADE,
 user_id text NOT NULL,
 client_id uuid NOT NULL,
 sequence bigint NOT NULL,
 status text NOT NULL CHECK (status IN ('online','left')),
 seen_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 PRIMARY KEY (room_id,user_id,client_id)
);
REVOKE ALL ON cards_presence FROM PUBLIC;
