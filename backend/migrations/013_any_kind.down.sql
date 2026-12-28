delete from source where not (kind in ('article','substack','newsletter','video','hf','arxiv','model','hn','paper'));
delete from item i where not exists (select 1 from place p where p.item_key = i.key) and key not like 'room:%';
alter table source add constraint source_kind_check check (kind in ('article','substack','newsletter','video','hf','arxiv','model','hn','paper'));
