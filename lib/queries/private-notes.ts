import { supabase } from '../supabase';
import type { PractitionerNote } from '../types';

/** Notes privées datées du praticien sur un consultant (plusieurs notes, ordre chronologique). */

async function uid(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Veuillez vous reconnecter pour enregistrer la note.');
  return data.user.id;
}

export async function getPractitionerNotes(consultantId: string): Promise<PractitionerNote[]> {
  const { data, error } = await supabase
    .from('practitioner_notes')
    .select('*')
    .eq('consultant_id', consultantId)
    .order('created_at', { ascending: true });
  if (error) {
    console.error('Error fetching practitioner notes:', error);
    return [];
  }
  return (data ?? []) as PractitionerNote[];
}

export async function addPractitionerNote(consultantId: string, content: string): Promise<PractitionerNote> {
  const text = content.trim();
  if (!text) throw new Error('La note est vide.');
  const { data, error } = await supabase
    .from('practitioner_notes')
    .insert({ consultant_id: consultantId, practitioner_id: await uid(), content: text })
    .select()
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Impossible d’enregistrer la note.');
  return data as PractitionerNote;
}

export async function updatePractitionerNote(id: string, content: string): Promise<PractitionerNote> {
  const text = content.trim();
  if (!text) throw new Error('La note est vide.');
  const { data, error } = await supabase
    .from('practitioner_notes')
    .update({ content: text, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Impossible d’enregistrer la note.');
  return data as PractitionerNote;
}

export async function deletePractitionerNote(id: string): Promise<void> {
  const { error } = await supabase.from('practitioner_notes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
