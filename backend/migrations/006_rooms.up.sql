-- Deep dive rooms: a topic, and the best sources about it, from all years.
create table room (
  id bigint generated always as identity primary key,
  name text not null check (name <> ''), goal text not null default '',
  state text not null default 'working' check (state in ('working','ready','failed')),
  step text not null default '', error text not null default '',
  chosen boolean not null default false,           -- Claude chose. Otherwise the numbers did.
  intro text not null default '', missing text not null default '',
  questions text[] not null default '{}', words text[] not null default '{}', searches text[] not null default '{}',
  looked_at integer not null default 0,
  created_at timestamptz not null default now(), changed_at timestamptz not null default now()
);
create table room_part (
  room_id bigint not null references room on delete cascade, position smallint not null,
  title text not null, why text not null default '', primary key (room_id, position)
);
create table room_item (
  room_id bigint not null references room on delete cascade, item_key text not null references item on delete cascade,
  part smallint not null, position smallint not null, why text not null default '', facts jsonb not null default '{}',
  primary key (room_id, item_key), foreign key (room_id, part) references room_part on delete cascade
);
create index room_item_item on room_item (item_key);
alter table source drop constraint source_kind_check;
alter table source add constraint source_kind_check check (kind in ('article','substack','newsletter','video','hf','arxiv','model','hn','paper'));
