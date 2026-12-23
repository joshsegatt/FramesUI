-- Banco da conta do FramesUI (Supabase). Rodar uma vez no SQL Editor do projeto; pode rodar de novo.
-- Guarda só o que a conta precisa: quem é e desde quando. Nenhuma imagem, texto ou ajuste do app vem para cá.
-- Toda tabela tem RLS: com a chave publicável, que vai dentro do app, cada pessoa só lê a própria linha, e ninguém escreve direto.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Muda só pelo servidor (service_role): o app lê, nunca escreve.
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;

drop policy if exists "cada um le a sua linha" on public.profiles;
create policy "cada um le a sua linha" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

-- Conta nova ganha a linha dela. search_path vazio: a função roda com mais poder e não pode ser enganada por outra tabela de mesmo nome.
create or replace function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke all on function public.new_profile() from public, anon, authenticated;
drop trigger if exists new_profile on auth.users;
create trigger new_profile after insert on auth.users for each row execute function public.new_profile();

-- Apagar a própria conta: some a pessoa, as sessões e a linha. Só quem entrou chama, e só para si.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
