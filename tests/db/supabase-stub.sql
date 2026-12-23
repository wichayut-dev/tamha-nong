-- จำลองส่วนที่ Supabase มีให้ (roles, auth, storage, pg_net, pg_cron) เพื่อรัน SQL ของโปรเจกต์บน Postgres เปล่า
do $$ begin
  create role anon nologin; create role authenticated nologin;
  create role authenticator login noinherit; create role supabase_storage_admin login;
exception when duplicate_object then null; end $$;
grant anon, authenticated to authenticator; grant anon to supabase_storage_admin;
create schema auth; create schema extensions; create schema storage; create schema net; create schema cron;
grant usage on schema auth, extensions, storage, public to public;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,created_at timestamptz default now(),unique(bucket_id,name)); alter table storage.objects enable row level security; grant insert,select on storage.objects to anon,authenticated; grant delete on storage.objects to authenticated;
create table net.log(id serial,body jsonb); create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql security definer as $$insert into net.log(body) values(body) returning id::bigint$$;
create table cron.job(jobname text); create function cron.schedule(a text,b text,c text) returns bigint language sql as $$insert into cron.job values(a) returning 1::bigint$$; create function cron.unschedule(a text) returns bool language sql as $$delete from cron.job where jobname=a returning true$$;
create extension pgcrypto schema extensions; set search_path=public,extensions;
alter default privileges in schema public grant all on tables to anon,authenticated; alter default privileges in schema public grant execute on functions to anon,authenticated;
create publication supabase_realtime;
