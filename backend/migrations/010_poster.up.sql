-- A poster that teaches the topic of an item (R-POST). One for each item. html runs only in the closed frame of the stage.
create table poster (
  item_key text primary key references item(key) on delete cascade,
  state text not null default 'working' check (state in ('working','ready','failed')),
  step text not null default '', error text not null default '', title text not null default '', html text not null default '',
  model text not null default '', cost numeric not null default 0, made_at timestamptz, asked_at timestamptz not null default now()
);
