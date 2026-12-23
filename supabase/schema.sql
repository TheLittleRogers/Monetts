-- Monetts: armazenamento compartilhado de usuário único.
-- Rode este arquivo inteiro no SQL Editor do Supabase (uma única vez).
--
-- A tabela guarda UM documento JSON (o mesmo formato que o app usava no
-- localStorage). Ninguém acessa direto do navegador: só as funções
-- serverless da Vercel, usando a service role key guardada nas variáveis
-- de ambiente. Por isso o RLS fica ligado e SEM nenhuma policy pública:
-- anon/authenticated não leem nem escrevem nada; a service role ignora RLS.

create table if not exists public.monetts_store (
  id integer primary key check (id = 1),
  data jsonb not null default '{"balance":0,"theme":"dark","cards":[],"transactions":[],"payments":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.monetts_store enable row level security;

-- Linha única inicial (documento vazio). Se já existir, não mexe nos dados.
insert into public.monetts_store (id, data)
values (1, '{"balance":0,"theme":"dark","cards":[],"transactions":[],"payments":[]}'::jsonb)
on conflict (id) do nothing;

-- A API (PostgREST) só acessa a tabela com privilégios explícitos para a
-- role service_role (usada só no servidor, com a chave secreta). Sem grant,
-- leitura volta vazia e escrita responde 405/403 mesmo com a chave certa.
grant select, insert, update, delete on public.monetts_store to service_role;
