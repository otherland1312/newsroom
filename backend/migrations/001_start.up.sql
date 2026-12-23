create table source (
  id text primary key,
  name text not null check (name <> ''),
  kind text not null check (kind in ('article','substack','newsletter','video','hf','arxiv','model','hn')),
  tier smallint not null check (tier between 1 and 3),
  url text not null default '',
  site text not null default '',
  config jsonb not null default '{}',
  enabled boolean not null default true,
  last_try timestamptz, last_ok timestamptz, last_error text, last_count integer not null default 0
);

create table item (
  key text primary key check (length(key) <= 600),
  first_seen date not null default current_date
);

-- One row for each place where an item was found. The same paper can be on arXiv, Hugging Face and Hacker News.
create table place (
  item_key text not null references item on delete cascade,
  source_id text not null references source on delete cascade,
  title text not null, url text not null default '', published date not null, author text not null default '',
  body text not null default '', image_url text, data jsonb not null default '{}',
  search tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', left(body, 200000)), 'C')) stored,
  primary key (item_key, source_id)
);
create index place_search on place using gin (search);
create index place_published on place (published desc);

create table item_state (
  item_key text primary key references item on delete cascade,
  star boolean not null default false, done boolean not null default false, hidden boolean not null default false,
  queued boolean not null default false, sent boolean not null default false,
  changed_at timestamptz not null default now()
);
create index item_state_kept on item_state (item_key) where star or queued;

create table edition (
  day date not null, position smallint not null, item_key text not null references item on delete cascade,
  primary key (day, position), unique (day, item_key)
);
create table visit (only_row boolean primary key default true check (only_row), day date not null);

create table remark (
  id bigint generated always as identity primary key,
  kind text not null default 'improvement' check (kind in ('improvement','problem','bad pick','missing source')),
  state text not null default 'open' check (state in ('open','planned','done','declined')),
  text text not null check (length(trim(text)) between 1 and 5000),
  place jsonb not null default '{}',
  item_key text, item_title text not null default '',
  app_version text not null, done_version text, requirement text,
  created_at timestamptz not null default now(), changed_at timestamptz not null default now(),
  check (state <> 'done' or done_version is not null)
);

create table inbox_sender (
  address text primary key, name text not null default '', last_subject text not null default '',
  mails integer not null default 0, matches integer not null default 0, last_mail date,
  decision text not null default 'new' check (decision in ('new','follow','ignore'))
);

-- Every change is announced, so that all open pages stay in step.
create function announce() returns trigger language plpgsql as $$
declare r record; msg jsonb;
begin
  r := coalesce(new, old);
  msg := jsonb_build_object('table', tg_table_name, 'client', current_setting('newsroom.client', true));
  if tg_table_name = 'item_state' then
    msg := msg || jsonb_build_object('key', r.item_key, 'state',
      jsonb_build_object('star', r.star, 'done', r.done, 'hidden', r.hidden, 'queued', r.queued, 'sent', r.sent));
  end if;
  perform pg_notify('newsroom', msg::text);
  return null;
end $$;
create trigger announce_state after insert or update on item_state for each row execute function announce();
create trigger announce_remark after insert or update or delete on remark for each row execute function announce();
