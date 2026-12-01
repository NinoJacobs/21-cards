CREATE TABLE IF NOT EXISTS cards_rooms (
 id uuid PRIMARY KEY,
 code text NOT NULL UNIQUE CHECK(code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'),
 host_id text NOT NULL,
 guest_id text,
 game jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1,
 status text NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','playing')),
 round integer NOT NULL DEFAULT 1,
 starts integer NOT NULL DEFAULT 0,
 rematch jsonb NOT NULL DEFAULT '[false,false]',
 message text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT(now()+interval '24 hours')
);
CREATE INDEX IF NOT EXISTS cards_host_rooms ON cards_rooms(host_id,expires_at);
CREATE TABLE IF NOT EXISTS cards_views (
 room_id uuid NOT NULL REFERENCES cards_rooms(id) ON DELETE CASCADE,
 user_id text NOT NULL,
 room_code text NOT NULL,
 state jsonb NOT NULL,
 PRIMARY KEY(room_id,user_id)
);
CREATE TABLE IF NOT EXISTS cards_actions (
 room_id uuid NOT NULL REFERENCES cards_rooms(id) ON DELETE CASCADE,
 user_id text NOT NULL,
 action_id uuid NOT NULL,
 PRIMARY KEY(room_id,user_id,action_id)
);
CREATE TABLE IF NOT EXISTS cards_limits (
 principal text NOT NULL,
 bucket text NOT NULL,
 count integer NOT NULL DEFAULT 1,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(principal,bucket)
);
