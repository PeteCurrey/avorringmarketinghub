-- Lets the Marketing app's server read and save its own tables.
-- The first migration made the tables but gave the server no permission to use them.
-- Changes no records, and gives visitors and signed-in customers nothing. Safe to run twice.
begin;

grant usage on schema public to service_role;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'marketing_settings') then
    raise exception 'The marketing tables are not in this project. Check you have the right Supabase project open.';
  end if;
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'marketing\_%' loop
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Makes the API notice straight away.
notify pgrst, 'reload schema';

commit;

select count(*) as tables_the_app_can_now_use
from pg_tables
where schemaname = 'public'
  and tablename like 'marketing\_%'
  and has_table_privilege('service_role', format('public.%I', tablename), 'select, insert, update, delete');
