create schema game;
revoke all on schema game from public;
create table game.characters (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null unique check (char_length(name) between 2 and 16),
  room text not null default '/d/welcome/newbie1',
  stats jsonb not null default '[10,10,10,10,10,10]',
  remaining smallint not null default 10 check (remaining between 0 and 10),
  skills jsonb not null default '{}',
  revision integer not null default 0
);

create table game.items (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  owner uuid references game.characters(id) on delete cascade,
  room text,
  wielded boolean not null default false,
  check (num_nonnulls(owner, room) = 1),
  check (not wielded or (owner is not null and kind = 'sword'))
);
create index items_owner on game.items(owner);
create index items_room on game.items(room);
create unique index single_weapon on game.items(owner) where wielded;

-- One shared pickup for the pilot. Never reseed on server restart.
insert into game.items(kind,room) values ('sword','/d/fy/fqkhotel');

do $$ begin
  if not exists (select from pg_roles where rolname = 'fengyun_runtime') then
    create role fengyun_runtime nologin;
  end if;
end $$;
grant usage on schema game to fengyun_runtime;
grant select, insert, update on game.characters, game.items to fengyun_runtime;
