-- 023: lo que un jugador descubre queda anotado para toda la mesa (aditivo).
-- Un jugador puede leer la partida pero no modificarla. Esta función solo le deja marcar
-- descubrimientos (pruebas hechas y documentos encontrados): no puede cambiar de escena ni otras marcas.
-- Ejecutar en el SQL editor de Supabase, después de 022.

create or replace function public.discover_in_playthrough(p_playthrough_id uuid, p_flag text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_flags jsonb;
begin
  if not exists (
    select 1 from public.playthrough_participants
    where playthrough_id = p_playthrough_id and user_id = auth.uid()
  ) then
    raise exception 'No participás de esta partida';
  end if;

  if p_flag is null or length(p_flag) > 120 or p_flag !~ '^vis:(check|handout):' then
    raise exception 'Marca no permitida';
  end if;

  update public.playthroughs
  set flags = coalesce(flags, '{}'::jsonb) || jsonb_build_object(p_flag, true),
      updated_at = now()
  where id = p_playthrough_id and status = 'active'
  returning flags into v_flags;

  return v_flags;
end;
$$;

revoke all on function public.discover_in_playthrough(uuid, text) from public;
revoke all on function public.discover_in_playthrough(uuid, text) from anon;
grant execute on function public.discover_in_playthrough(uuid, text) to authenticated;
