// Mesa online: arma de una sola vez todo lo que hace falta para jugar con la gente en
// distintos aparatos (campaña, héroes, capítulo instalado y partida).

import type { Story } from '../content/saga';
import type { AdventureModule } from '../content/modules/types';
import type { PremadeHero } from '../content/premade-heroes';
import { installModule } from '../lib/module-installer';
import { supabase } from '../lib/supabase';
import { hasSpellSlots, slotsFor } from '../lib/spell-catalog';

async function openPlaythrough(campaignId: string, adventureId: string, userId: string, flags: Record<string, boolean>) {
  const { data: first } = await supabase.from('scenes').select('id').eq('adventure_id', adventureId).order('scene_order', { ascending: true }).limit(1).single();
  if (!first) throw new Error('El capítulo no tiene escenas.');
  const { data, error } = await supabase.from('playthroughs').insert({ campaign_id: campaignId, adventure_id: adventureId, current_scene_id: first.id, status: 'active', flags, user_id: userId }).select('id').single();
  if (error || !data) throw new Error(`No se pudo crear la partida: ${error?.message ?? 'sin datos'}`);
  return data.id as string;
}

export async function createTable(story: Story, heroes: PremadeHero[], userId: string): Promise<{ campaignId: string; playthroughId: string }> {
  const { adventureId } = await installModule(story.chapters[0], userId);
  const { data: campaign, error } = await supabase.from('campaigns').insert({ user_id: userId, name: story.title, system: 'dnd5e', playstyle: 'balanced', tone: 'heroic', status: 'active' }).select('id').single();
  if (error || !campaign) throw new Error(`No se pudo crear la aventura: ${error?.message ?? 'sin datos'}`);
  try {
    const { error: charError } = await supabase.from('characters').insert(heroes.map((h) => ({
      campaign_id: campaign.id, system: 'dnd5e', character_name: h.name, race: h.race, character_class: h.class, background: h.background, level: 1,
      str: h.str, dex: h.dex, con: h.con, int: h.int, wis: h.wis, cha: h.cha, armor_class: h.armor_class, hp_max: h.hp, hp_current: h.hp, speed: h.speed, portrait_url: h.portrait,
    })));
    if (charError) throw new Error(`No se pudieron crear los personajes: ${charError.message}`);
    const playthroughId = await openPlaythrough(campaign.id, adventureId, userId, {});
    const { error: dmError } = await supabase.from('playthrough_participants').insert({ playthrough_id: playthroughId, user_id: userId, role: 'dm', confirmed: true });
    if (dmError) throw new Error(`No se pudo asignar el director: ${dmError.message}`);
    return { campaignId: campaign.id, playthroughId };
  } catch (e) {
    // La campaña es recién creada y solo tiene lo de este intento.
    await supabase.from('campaigns').delete().eq('id', campaign.id);
    throw e;
  }
}

/** Abre el capítulo siguiente con la misma gente y arrastra lo que decidieron. */
export async function openNextChapter(from: { id: string; campaign_id: string; flags: Record<string, unknown> }, current: AdventureModule, next: AdventureModule, ending: string, userId: string): Promise<string> {
  const { adventureId } = await installModule(next, userId);
  // Si alguien ya lo abrió, se retoma ese.
  const { data: open } = await supabase.from('playthroughs').select('id').eq('campaign_id', from.campaign_id).eq('adventure_id', adventureId).neq('status', 'abandoned').order('started_at', { ascending: false }).limit(1);
  if (open?.length) return open[0].id;
  const flags: Record<string, boolean> = { [`prev:${current.slug}:ending:${ending}`]: true };
  for (const [k, v] of Object.entries(from.flags ?? {})) if (v === true) flags[k.startsWith('prev:') ? k : `prev:${current.slug}:${k}`] = true;
  const id = await openPlaythrough(from.campaign_id, adventureId, userId, flags);
  const { data: people, error } = await supabase.from('playthrough_participants').select('user_id, character_id, role, confirmed').eq('playthrough_id', from.id);
  if (error || !people?.length) throw new Error('No se pudo leer quién juega.');
  // Primero el director: es quien tiene permiso para sumar al resto.
  for (const p of [...people].sort((a, b) => Number(b.role === 'dm') - Number(a.role === 'dm'))) {
    const { error: e } = await supabase.from('playthrough_participants').insert({ playthrough_id: id, ...p });
    if (e) throw new Error(`No se pudo pasar a todos al capítulo nuevo: ${e.message}`);
  }
  // Entre capítulos pasa el tiempo: el grupo llega descansado (vida, dados de golpe y conjuros completos).
  // Si esto falla, el capítulo ya está abierto y pueden descansar desde la escena.
  const { data: chars } = await supabase.from('characters').select('id, level, hp_max, character_class, subclass').eq('campaign_id', from.campaign_id);
  await Promise.all((chars ?? []).map((c) => {
    const level = Math.max(1, c.level ?? 1), slots = slotsFor(c.character_class ?? '', level, c.subclass);
    return supabase.from('characters').update({ hp_current: c.hp_max, hit_dice_left: level, ...(hasSpellSlots(c.character_class, c.subclass) ? { spell_slots: { ...slots, max1: slots['1'] } } : {}) }).eq('id', c.id);
  }));
  return id;
}
