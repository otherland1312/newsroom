delete from item where key like 'room:%';
drop table room_item; drop table room_part; drop table room;
delete from source where id like 'room-%';
delete from item i where not exists (select 1 from place p where p.item_key = i.key) and key not like 'topics:%' and key not like 'news:%';
alter table source drop constraint source_kind_check;
alter table source add constraint source_kind_check check (kind in ('article','substack','newsletter','video','hf','arxiv','model','hn'));
