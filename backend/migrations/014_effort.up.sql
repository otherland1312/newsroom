-- What the work of the model needs: tokens and time of each poster, room and so on. From this the page says beforehand what something will need (R-POST-10).
create table effort (
  id bigint generated always as identity primary key, what text not null, item_key text,
  read integer not null, written integer not null, worth numeric not null default 0, seconds real not null, model text not null default '', at timestamptz not null default now()
);
create index effort_what on effort (what, id desc);
create index effort_item on effort (item_key);
-- Which posters are prepared without a question.
alter table preference add column prepare text not null default 'today' check (prepare in ('none','today','new')),
  add column prepare_full boolean not null default false, add column prepare_until smallint not null default 60 check (prepare_until between 10 and 100);
