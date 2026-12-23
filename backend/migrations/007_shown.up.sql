-- pictures that the reader shows to Claude
create table shown (
  id bigint generated always as identity primary key,
  item_key text not null references item (key) on delete cascade,
  picture bytea not null,
  created_at timestamptz not null default now());
create index on shown (item_key);
