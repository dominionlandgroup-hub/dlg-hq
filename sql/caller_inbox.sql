-- Olivia's caller line gets its own inbox (Dec 3, 2026). Run once in the Supabase SQL editor.
-- Her Quo calls/texts on (704) 275-5457 stop landing in Damien's Seller inbox. They are still logged
-- (the caller screen counts her dials and texts from the messages table), just under inbox 'caller'.
alter table leads drop constraint if exists leads_inbox_check;
alter table leads add constraint leads_inbox_check check (inbox = any (array['seller','buyer','caller']));
alter table messages drop constraint if exists messages_inbox_check;
alter table messages add constraint messages_inbox_check check (inbox = any (array['seller','buyer','caller']));
alter table phone_numbers drop constraint if exists phone_numbers_inbox_check;
alter table phone_numbers add constraint phone_numbers_inbox_check check (inbox = any (array['seller','buyer','caller']));

update phone_numbers set inbox = 'caller', label = 'Olivia (caller line)' where number = '7042755457';
-- Conversations that only ever used her line move with it (threads already moved); their messages follow.
update messages m set inbox = 'caller' from threads t where t.id = m.thread_id and t.inbox = 'caller' and m.inbox <> 'caller';
