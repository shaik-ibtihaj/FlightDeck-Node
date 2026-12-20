import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const schema=readFileSync('supabase/migrations/001_schema.sql','utf8'),operations=readFileSync('supabase/migrations/002_operations.sql','utf8');
test('Migration contracts: all private tables have RLS and public RPC grants exclude helpers',()=>{
 for(const table of ['profiles','question_papers','questions','exam_attempts','attempt_answers','imported_records','rate_windows'])assert.ok(schema.includes(`alter table public.${table} enable row level security;`),table);
 assert.match(schema,/with check\(user_id=\(select auth.uid\(\)\)\)/);
 assert.match(schema,/where p.id=paper_id and p.user_id=\(select auth.uid\(\)\)/);
 assert.match(schema,/where a.id=attempt_id and a.user_id=\(select auth.uid\(\)\)/);
 assert.ok(!/grant (?:all|insert|update|delete) on/i.test(schema));
 const grants=operations.slice(operations.lastIndexOf('grant execute'));
 for(const helper of ['fd_finalize','fd_limit','fd_validate','fd_require_user'])assert.ok(!grants.includes(helper));
 assert.match(operations,/clock_timestamp\(\)>=a.expires_at then return public.fd_finalize/);
 assert.match(operations,/if a.status='completed' then return to_jsonb\(a\)/);
 assert.match(operations,/set search_path=''/);
});
test('Real PostgreSQL RLS/scoring execution requires a configured disposable Supabase project',{skip:'Run supabase/tests/security.sql in a disposable Supabase project; local SQL engine and external project credentials are unavailable.'},()=>{});
