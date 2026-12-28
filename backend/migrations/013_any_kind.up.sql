-- The adapters say which kinds of source there are (R-ARC-6), not the database.
alter table source drop constraint source_kind_check;
