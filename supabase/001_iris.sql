-- I.R.I.S no Supabase: o banco principal na nuvem (MELHORIAS, Supabase + cópia no PC).
--
-- Sobem contas, grupos, eventos em texto e aprovações. Rostos (descritores
-- faciais) e imagens NUNCA sobem: ficam no painel, onde o reconhecimento roda.
--
-- Quem escreve é a central (o PC), com a chave secreta (papel service_role).
-- As chaves públicas (anon, authenticated) não têm permissão em nenhuma tabela,
-- e o RLS sem políticas fecha a porta de novo caso alguém conceda por engano.

create table if not exists public.usuarios (
  id text primary key,
  nome text not null,
  login text not null unique,
  -- scrypt (ver src/main/acesso.ts): nunca senha ou PIN em texto puro.
  senha_hash text not null,
  pin_hash text not null,
  papel text not null check (papel in ('admin', 'morador', 'convidado')),
  ativo integer not null default 1,
  criado_em bigint not null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.grupos_camera (
  id text primary key,
  nome text not null,
  cor text not null,
  criado_em bigint not null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.camera_grupo (
  camera_id text not null,
  grupo_id text not null references public.grupos_camera (id) on delete cascade,
  primary key (camera_id, grupo_id)
);

create table if not exists public.acesso_convidado (
  usuario_id text not null references public.usuarios (id) on delete cascade,
  grupo_id text not null references public.grupos_camera (id) on delete cascade,
  primary key (usuario_id, grupo_id)
);

create table if not exists public.aprovacoes_assistente (
  id text primary key,
  acao text not null,
  nivel integer not null,
  solicitado_por text,
  aprovado_por text,
  status text not null check (status in ('aprovada', 'recusada', 'expirada')),
  criado_em bigint not null
);

-- Eventos de segurança em TEXTO (sem a imagem do momento, que fica no painel).
create table if not exists public.eventos (
  id text primary key,
  momento bigint not null,
  camera_id text,
  camera text,
  tipo text not null,
  texto text not null,
  entrega text
);
create index if not exists eventos_momento on public.eventos (momento desc);

do $$
declare t text;
begin
  foreach t in array array['usuarios', 'grupos_camera', 'camera_grupo', 'acesso_convidado', 'aprovacoes_assistente', 'eventos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
