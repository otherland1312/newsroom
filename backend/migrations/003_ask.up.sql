-- What the model has read, and the conversation about an item.
create table reading (
  item_key text not null references item on delete cascade,
  position smallint not null, kind text not null check (kind in ('pdf','text')),
  title text not null, url text not null default '', body text not null default '', note text not null default '',
  fetched_at timestamptz not null default now(),
  primary key (item_key, position)
);
create table message (
  id bigint generated always as identity primary key,
  item_key text not null references item on delete cascade,
  role text not null check (role in ('reader','model')),
  parts jsonb not null,                    -- [{text, quotes: [{text, page, source}]}]
  model text not null default '', cost numeric(10,5) not null default 0, stopped text not null default '',
  created_at timestamptz not null default now()
);
create index message_item on message (item_key, id);
create index message_month on message (created_at);
-- The money that was spent stays known when a conversation is deleted.
create table spent (month date primary key, dollars numeric(10,5) not null default 0);
