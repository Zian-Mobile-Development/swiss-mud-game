alter table game.characters
  add column combat_exp integer not null default 0 check (combat_exp >= 0),
  add column faction text not null default '',
  add column gender text not null default '';

create table game.sparring_rewards (
  encounter uuid not null,
  character_id uuid not null references game.characters(id) on delete cascade,
  primary key (encounter, character_id)
);
grant select, insert on game.sparring_rewards to fengyun_runtime;
