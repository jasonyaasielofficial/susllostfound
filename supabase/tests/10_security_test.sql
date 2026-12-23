\set ON_ERROR_STOP on
\set QUIET on
set client_min_messages = notice;

create schema t; grant usage on schema t to anon, authenticated;
create function t.ok(cond boolean, label text) returns void language plpgsql as
$$ begin if cond is not true then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;
create function t.denied(q text, label text) returns void language plpgsql as
$$ declare n bigint; begin
  begin execute q; get diagnostics n = row_count;
  exception when others then raise notice 'PASS: % (%)', label, sqlerrm; return; end;
  if n = 0 then raise notice 'PASS: % (0 rows)', label; return; end if;
  raise exception 'FAIL: % was allowed', label; end $$;
grant execute on all functions in schema t to anon, authenticated;

select t.denied($$insert into auth.users(email) values ('x@gmail.com')$$, 'outside email cannot register');
select t.denied($$insert into auth.users(email) values ('x@evilsab.ac.lk')$$, 'look-alike domain cannot register');
insert into protected_owner_emails(email) values ('owner1@gmail.com'), ('owner2@ms.sab.ac.lk');
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','owner@std.foc.sab.ac.lk','{"full_name":"Owner","role":"admin"}'),
 ('00000000-0000-0000-0000-00000000000b','finder@sab.ac.lk','{"full_name":"Finder"}'),
 ('00000000-0000-0000-0000-00000000000c','other@sab.ac.lk','{"full_name":"Other"}'),
 ('00000000-0000-0000-0000-00000000000d','admin@sab.ac.lk','{"full_name":"Admin"}'),
 ('00000000-0000-0000-0000-00000000000e','owner1@gmail.com','{"full_name":"Protected Owner One"}'),
 ('00000000-0000-0000-0000-00000000000f','owner2@ms.sab.ac.lk','{"full_name":"Protected Owner Two"}');
select t.ok((select count(*) = 2 from profiles where is_owner and role = 'admin' and not is_suspended), 'designated accounts are protected admins');
select t.ok((select role='student' from profiles where full_name='Owner'), 'role in sign-up metadata is ignored');
update profiles set role='admin' where full_name='Admin';
update profiles set phone='0771234567' where full_name in ('Owner','Finder');

set role authenticated;
-- owner reports a lost item
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into items(type,title,description,category_id,location_id,event_date) values ('lost','Black Casio calculator','Black scientific calculator with a sticker',1,9,current_date-1);
select t.denied($$update profiles set role='admin' where id=auth.uid()$$, 'student cannot make themselves admin');
select t.denied($$insert into items(type,title,description,category_id,location_id,event_date,reporter_id) values ('lost','Spoofed','Spoofed reporter id here',1,9,current_date,'00000000-0000-0000-0000-00000000000b')$$, 'cannot report as someone else');
select t.denied($$insert into items(type,title,description,category_id,location_id,event_date) values ('lost','Future','Date is in the future',1,9,current_date+5)$$, 'future date rejected');
select t.denied($$select admin_analytics()$$, 'student cannot read analytics');
select t.denied($$select notify(auth.uid(),'claim','x','y','/')$$, 'student cannot forge notifications');

-- finder reports the matching item with a secret
set test.uid = '00000000-0000-0000-0000-00000000000b';
insert into items(type,title,description,category_id,location_id,event_date,custody_status,contact_preference,verification_questions)
 values ('found','Casio calculator','Black scientific calculator found on a desk',1,9,current_date,'with_finder','email','{"What is on the sticker?"}');
insert into item_private select id,'Sticker shows a red owl' from items where type='found';
select t.ok((select count(*)=1 from profiles), 'users see only their own profile');

set test.uid = '00000000-0000-0000-0000-00000000000a';
select t.ok((select count(*)=1 from notifications where kind='match'), 'owner notified of a match');
select t.ok((select count(*)=0 from item_private), 'finder secrets hidden from others');
select t.ok((select count(*)=1 from items i, lateral find_matches(i.id) where i.type='lost'), 'owner gets suggested matches');
select t.denied($$insert into claims(item_id,claimant_id,proof,status) select id,auth.uid(),'trust me it is mine','approved' from items where type='found'$$, 'cannot insert a claim directly');
select t.denied($$select submit_claim(id,'[]','It is definitely mine',false) from items where type='found'$$, 'questions must be answered');
select submit_claim(f.id,'["A red owl"]','I bought it in 2025 and have the box',false,l.id) is not null from items f, items l where f.type='found' and l.type='lost' \g /dev/null
select t.ok((select answers->0->>'q'='What is on the sticker?' and answers->0->>'a'='A red owl' from claims), 'question stored with its answer');
select t.denied($$select review_claim(id,'approved') from claims$$, 'claimant cannot approve own claim');
select t.denied($$update claims set status='approved'$$, 'claimant cannot edit claim status');
select t.ok((select count(*)=0 from claim_contacts((select id from claims))), 'no contacts before approval');

set test.uid = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*)=0 from claims), 'third party cannot read claims');
select t.denied($$update items set title='Hacked title'$$, 'third party cannot edit reports');
select t.denied($$delete from items$$, 'third party cannot delete reports');
select t.denied($$select confirm_return('00000000-0000-0000-0000-000000000000')$$, 'third party cannot confirm returns');
select t.denied($$insert into categories(name) values ('Hack')$$, 'student cannot manage categories');
select t.denied($$insert into storage.objects(bucket_id,name) select 'item-images','00000000-0000-0000-0000-00000000000c/'||id||'/x.jpg' from items limit 1$$, 'cannot upload to another user''s report');

set test.uid = '00000000-0000-0000-0000-00000000000b';
select review_claim(id,'approved','Answers match') from claims \g /dev/null
select schedule_collection(id,'Library front desk',now()+interval '1 day') from claims \g /dev/null
select t.ok((select phone is null and email is not null from claim_contacts((select id from claims)) where party='claimant'), 'phone hidden unless shared');
select confirm_return(id) from claims \g /dev/null
select t.ok((select status='approved' from claims), 'one confirmation is not enough');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select confirm_return(id) from claims \g /dev/null
select t.ok((select status='returned' from claims), 'two confirmations complete the return');
select t.ok((select count(*)=2 from items where status='returned'), 'found and linked lost report both closed');
select t.ok((select (public_stats()->>'returned')::int = 1), 'a linked return is counted once');

set role anon; set test.uid = '';
select t.denied($$select reporter_id from items$$, 'visitors cannot see reporter ids');
select t.denied($$select verification_questions from items$$, 'visitors cannot see verification questions');
select t.denied($$select * from profiles$$, 'visitors cannot read profiles');
select t.denied($$select * from claims$$, 'visitors cannot read claims');
select t.denied($$select expire_old_listings()$$, 'visitors cannot run maintenance');
select t.ok((select count(id)=2 from items), 'visitors can browse public listings');

reset role;
insert into item_images(item_id,path) select id,'00000000-0000-0000-0000-00000000000b/'||id||'/a.jpg' from items where type='found';
insert into storage.objects(bucket_id,name) select 'item-images',path from item_images;
set role anon; set test.uid = '';
select t.ok((select count(*)=1 from item_images) and (select count(*)=1 from storage.objects), 'visitors can view photos of public listings');
reset role; update items set status='removed' where type='found';
set role anon;
select t.ok((select count(*)=0 from item_images) and (select count(*)=0 from storage.objects), 'photos of removed listings are hidden');
reset role; update items set status='returned' where type='found';
set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000d';
insert into announcements(title,body) values ('Welcome','The platform is open.');
select t.ok((admin_analytics()->>'recovery_pct')::numeric = 100, 'analytics recovery percentage');
select t.ok((select sum((m->>'recovered')::int)=1 from json_array_elements(admin_analytics()->'monthly') m), 'monthly recoveries');
select admin_set_user('00000000-0000-0000-0000-00000000000c','student',true) \g /dev/null
select t.denied($$select admin_set_user('00000000-0000-0000-0000-00000000000e','student',true)$$, 'admin cannot demote or suspend a protected owner');
set test.uid = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*)=0 from notifications where kind='announcement' and user_id<>auth.uid()), 'notifications are private');
select t.denied($$insert into items(type,title,description,category_id,location_id,event_date) values ('lost','Blocked','Suspended user report',1,9,current_date)$$, 'suspended user cannot post');
reset role;

delete from auth.users where id in (
  '00000000-0000-0000-0000-00000000000a',
  '00000000-0000-0000-0000-00000000000b'
);
select t.ok(
  not exists (select 1 from profiles where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b'))
  and not exists (select 1 from items where reporter_id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b'))
  and not exists (select 1 from item_images)
  and not exists (select 1 from item_private)
  and not exists (select 1 from claims)
  and not exists (select 1 from notifications where user_id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b')),
  'account deletion cascades profiles, reports, photos, claims and notifications'
);
