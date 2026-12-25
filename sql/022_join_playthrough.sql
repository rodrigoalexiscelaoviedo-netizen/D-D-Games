-- 022: entrar a una partida con un enlace (aditivo).
-- Quien tiene el enlace /unirse/<id de la partida> entra como jugador. El id es largo y al azar,
-- así que funciona como llave: solo lo conoce quien recibe el enlace.
-- Ejecutar en el SQL editor de Supabase, después de 021.

create or replace function public.join_playthrough(p_playthrough_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign uuid;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una cuenta para entrar';
  end if;

  select campaign_id into v_campaign
  from public.playthroughs
  where id = p_playthrough_id and status = 'active';

  if v_campaign is null then
    raise exception 'La partida no existe o ya terminó';
  end if;

  if exists (
    select 1 from public.playthrough_participants
    where playthrough_id = p_playthrough_id and user_id = auth.uid()
  ) then
    return v_campaign;
  end if;

  if (select count(*) from public.playthrough_participants where playthrough_id = p_playthrough_id) >= 8 then
    raise exception 'La mesa está completa';
  end if;

  insert into public.playthrough_participants (playthrough_id, user_id, role, confirmed)
  values (p_playthrough_id, auth.uid(), 'player', false)
  on conflict (playthrough_id, user_id) do nothing;

  return v_campaign;
end;
$$;

revoke all on function public.join_playthrough(uuid) from public;
revoke all on function public.join_playthrough(uuid) from anon;
grant execute on function public.join_playthrough(uuid) to authenticated;
