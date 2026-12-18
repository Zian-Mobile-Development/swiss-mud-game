alter table game.characters
  add column dog_stage smallint not null default 0 check (dog_stage between 0 and 3),
  add column score integer not null default 0 check (score >= 0),
  add column coins integer not null default 30 check (coins >= 0);
