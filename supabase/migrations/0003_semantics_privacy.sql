-- Phase 3.

-- How a saved privacy experiment sent its reports: fresh noise for every point, or one answer for each place someone stays at.
-- The seed says exactly which noise was drawn.
alter table chronomove.privacy_experiments
  add column reporting text not null default 'EACH_POINT' check (reporting in ('EACH_POINT', 'ONE_PER_PLACE')),
  add column seed text not null default '' check (length(seed) <= 80);
grant insert (reporting, seed) on chronomove.privacy_experiments to chronomove_member;

-- Texts that the AI wrote about a way, kept so that the same question is asked once. The key is a hash of the facts and of the
-- version of the instructions. Nothing in it says who asked.
create table chronomove_private.ai_answers (
  key        text primary key check (length(key) = 43),
  answer     jsonb not null check (octet_length(answer::text) <= 20000),
  created_at timestamptz not null default now()
);
alter table chronomove_private.ai_answers enable row level security;

create function chronomove_private.ai_answer(p_key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select answer from chronomove_private.ai_answers where key = p_key and created_at > now() - interval '90 days'
$$;
create function chronomove_private.keep_ai_answer(p_key text, p_answer jsonb) returns void language sql security definer set search_path = '' as $$
  delete from chronomove_private.ai_answers where created_at < now() - interval '90 days';
  insert into chronomove_private.ai_answers (key, answer) values (p_key, p_answer)
  on conflict (key) do update set answer = excluded.answer, created_at = now();
$$;
revoke execute on function chronomove_private.ai_answer(text), chronomove_private.keep_ai_answer(text, jsonb) from public;
grant execute on function chronomove_private.ai_answer(text), chronomove_private.keep_ai_answer(text, jsonb) to chronomove_app;
