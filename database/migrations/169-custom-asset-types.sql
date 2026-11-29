create table if not exists public.asset_custom_types (
  user_id text not null,
  name_key text not null,
  name text not null,
  primary key (user_id, name_key)
);
