-- The number of picks a day, and words that keep a paper or a discussion out of the list. One row.
create table preference (
  only_row boolean primary key default true check (only_row),
  picks smallint not null default 15 check (picks between 5 and 40), avoid text[] not null default '{}'
);
