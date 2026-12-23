-- What the reader is interested in, in plain words. weight: 0 off, 1 normal, 2 strong. own: added by the reader.
create table interest (
  id bigint generated always as identity primary key, name text not null unique check (name <> ''), words text[] not null,
  weight smallint not null default 1 check (weight between 0 and 2), own boolean not null default true
);
