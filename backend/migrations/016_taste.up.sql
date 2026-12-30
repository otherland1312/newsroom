-- "More like this" is an answer of its own (R-INT-7). To save an item says nothing about taste any more.
alter table item_state add column more boolean not null default false;
