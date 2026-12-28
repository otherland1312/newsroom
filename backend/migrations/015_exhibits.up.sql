-- A deep dive has a free form (R-ROOM-3): a part is a row of blocks, each a text, a source or an exhibit.
alter table room_part add column blocks jsonb not null default '[]';      -- empty: only sources, as in older rooms
alter table room add column finds jsonb not null default '[]';            -- what the search found, shown while the room is filled
-- Open data that belongs to the topic, such as a price (R-ROOM-8). body: compact JSON.
create table room_data (
  id bigint generated always as identity primary key, room_id bigint not null references room on delete cascade,
  name text not null, url text not null, why text not null default '', body text not null, fetched_at timestamptz not null default now()
);
create index room_data_room on room_data (room_id);
-- What the model drew for the room. html runs only in the closed frame, and gets the data anew each time.
create table room_exhibit (
  id bigint generated always as identity primary key, room_id bigint not null references room on delete cascade,
  title text not null, wish text not null default '', data bigint[] not null default '{}', html text not null default '',
  state text not null default 'working' check (state in ('working','ready','failed')), made_at timestamptz not null default now()
);
create index room_exhibit_room on room_exhibit (room_id);
