-- Figures found at the source of an item. Position 0 is the most telling one.
create table figure (
  item_key text not null references item on delete cascade,
  position smallint not null, url text not null, caption text not null default '',
  width integer, height integer,
  primary key (item_key, position)
);
alter table item add column figures_at timestamptz, add column figures_tries smallint not null default 0;
