-- Headlines of many outlets, to count what they write about, and the lists of popular topics on social media.
create table headline (
  url text primary key, outlet text not null, country text not null, grp text not null,
  title text not null, body text not null default '', published date not null
);
create index headline_day on headline (published);
create table trend (
  source text not null, position smallint not null, name text not null, note text not null default '', url text not null default '', volume integer,
  primary key (source, position)
);
create table topic_source (id text primary key, last_ok timestamptz, last_try timestamptz, last_error text);
