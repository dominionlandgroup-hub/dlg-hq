-- Run in Supabase SQL Editor (read only). Returns the LIVE definitions for the land data:
-- tables, columns, indexes, RLS on/off, policies, and every function in the public schema.
-- Copy each result as CSV. Contains no keys or passwords.

-- 1. Columns of the land data tables
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name in ('land_parcels','hub_targets','campaigns','campaign_records','properties','property_owners','leads','suppression')
order by table_name, ordinal_position;

-- 2. Indexes
select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in ('land_parcels','hub_targets','campaigns','campaign_records','properties','property_owners','leads','suppression')
order by tablename, indexname;

-- 3. RLS on/off and policies
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' order by 1;

select tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname = 'public' order by tablename, policyname;

-- 4. RPC functions (full source)
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
order by 1;

-- 5. Grants on the land tables
select table_name, grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name in ('land_parcels','hub_targets')
order by table_name, grantee, privilege_type;
