-- What to take away from an item, ready long before its poster (R-POST-7). unwanted: the reader deleted the poster, so it does not start by itself again.
alter table poster add column digest text not null default '', add column unwanted boolean not null default false,
  add column quick boolean not null default false;      -- the first version, made in about a minute. The full one follows (R-POST-8)
