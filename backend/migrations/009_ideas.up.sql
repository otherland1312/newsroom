-- Ideas for projects that came out of a conversation (R-IDEA). body: the handover, as Markdown. The work itself is done elsewhere, which reports back in note and link.
create table idea (
  id bigint generated always as identity primary key,
  title text not null check (title <> ''), body text not null default '',
  state text not null default 'draft' check (state in ('draft','approved','running','done','dropped')),
  goes_to text not null default 'later' check (goes_to in ('new','existing','factory','later')), target text not null default '',
  from_key text not null default '', from_title text not null default '', from_url text not null default '',
  note text not null default '', link text not null default '',
  created_at timestamptz not null default now(), changed_at timestamptz not null default now(),
  check (state <> 'approved' or goes_to <> 'later')
);
create trigger announce_idea after insert or update or delete on idea for each row execute function announce();
