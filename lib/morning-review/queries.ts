// Requetes Supabase pour la Revue Matinale
// Recupere toutes les donnees necessaires au calcul du scoring

import { supabase } from '../supabase';
import type { ConsultantForReview, ConsultantSummary, MorningReviewData } from './types';
import { calculateAttentionScore, getAttentionCategory } from './scoring';
import { calculateLastWeekStats, calculateBagueConnecteeStats } from './trends';
import { identifyPrimarySignal, generateSuggestedActions } from './signals';
import { listReasons } from './reasons';
import { PENDING_STATUSES, type RecapRow } from '../wearables/insights/queries';
import { parisDay } from '../wearables/insights/series';

export async function fetchMorningReviewData(): Promise<MorningReviewData> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error('Non authentifie');
  }

  // Nom du praticien
  const { data: practitioner } = await supabase
    .from('practitioners')
    .select('full_name, name')
    .eq('id', user.id)
    .single();

  const practitionerName = practitioner?.name
    ?? practitioner?.full_name
    ?? '';

  // Tous les consultants actifs du praticien
  const { data: consultants, error: consultantsError } = await supabase
    .from('consultants')
    .select('*')
    .eq('practitioner_id', user.id)
    .is('deleted_at', null);

  if (consultantsError) {
    throw new Error('Erreur lors du chargement des consultants');
  }

  const consultantList = consultants ?? [];
  if (consultantList.length === 0) {
    return {
      consultantsSummary: [],
      practitionerName,
      generatedAt: new Date().toISOString(),
    };
  }

  const consultantIds = consultantList.map(c => c.id);

  // Charger toutes les donnees en parallele (30 derniers jours)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString();

  const [
    journalResult,
    messagesResult,
    wearableSummariesResult,
    wearableInsightsResult,
    consultantPlansResult,
    consultationsResult,
    appointmentsResult,
    practitionerNotesResult,
    pendingRecapsResult,
  ] = await Promise.all([
    // Journal entries (30 derniers jours)
    supabase
      .from('journal_entries')
      .select('*')
      .in('consultant_id', consultantIds)
      .gte('date', thirtyDaysAgoStr.split('T')[0])
      .order('date', { ascending: false }),

    // Messages (tous les non-lus + les 30 derniers jours pour contexte)
    supabase
      .from('messages')
      .select('*')
      .in('consultant_id', consultantIds)
      .gte('sent_at', thirtyDaysAgoStr)
      .order('sent_at', { ascending: false }),

    // Wearable summaries (30 derniers jours)
    supabase
      .from('wearable_summaries')
      .select('*')
      .in('consultant_id', consultantIds)
      .gte('date', thirtyDaysAgoStr.split('T')[0])
      .order('date', { ascending: false }),

    // Wearable insights (30 derniers jours)
    supabase
      .from('wearable_insights')
      .select('*')
      .in('consultant_id', consultantIds)
      .gte('created_at', thirtyDaysAgoStr)
      .order('created_at', { ascending: false }),

    // Consultant plans
    supabase
      .from('consultant_plans')
      .select('*')
      .in('consultant_id', consultantIds)
      .order('version', { ascending: false }),

    // Consultations (pour trouver la derniere et la prochaine)
    supabase
      .from('consultations')
      .select('*')
      .in('consultant_id', consultantIds)
      .order('date', { ascending: false }),

    // Appointments (a venir)
    supabase
      .from('appointments')
      .select('*')
      .in('consultant_id', consultantIds)
      .eq('status', 'scheduled')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true }),

    // Notes de seance
    supabase
      .from('practitioner_notes')
      .select('*')
      .in('consultant_id', consultantIds)
      .order('created_at', { ascending: false }),

    // Récaps objet connecté préparés les jours prévus par le praticien, encore valides
    supabase
      .from('wearable_recaps')
      .select('*')
      .in('consultant_id', consultantIds)
      .in('status', [...PENDING_STATUSES])
      .gte('valid_until', parisDay(new Date()))
      .order('prepared_for', { ascending: false }),
  ]);

  // Regrouper les donnees par consultant
  const journalByConsultant = groupBy(journalResult.data ?? [], 'consultant_id');
  const messagesByConsultant = groupBy(messagesResult.data ?? [], 'consultant_id');
  const wearableByConsultant = groupBy(wearableSummariesResult.data ?? [], 'consultant_id');
  const insightsByConsultant = groupBy(wearableInsightsResult.data ?? [], 'consultant_id');
  const recapsByConsultant = groupBy((pendingRecapsResult.data ?? []) as RecapRow[], 'consultant_id');
  const plansByConsultant = groupBy(consultantPlansResult.data ?? [], 'consultant_id');
  const consultationsByConsultant = groupBy(consultationsResult.data ?? [], 'consultant_id');
  const appointmentsByConsultant = groupBy(appointmentsResult.data ?? [], 'consultant_id');
  const notesByConsultant = groupBy(practitionerNotesResult.data ?? [], 'consultant_id');

  // Construire les ConsultantForReview
  const consultantsForReview: ConsultantForReview[] = consultantList.map(c => {
    const messages = messagesByConsultant[c.id] ?? [];
    const unreadMessages = messages.filter(
      m => m.sender === 'consultant' && !m.read_at
    );

    // Trouver le dernier message du praticien
    const lastPractMsg = messages.find(m => m.sender === 'praticien');

    // Derniere consultation
    const consultations = consultationsByConsultant[c.id] ?? [];
    const lastConsultation = consultations[0] ?? null;

    // Prochain RDV
    const appointments = appointmentsByConsultant[c.id] ?? [];
    const nextAppointment = appointments[0] ?? null;

    // Derniere note de seance
    const notes = notesByConsultant[c.id] ?? [];
    const lastNote = notes[0] ?? null;

    // Detecter si le consultant a des donnees bague connectee
    const wearables = wearableByConsultant[c.id] ?? [];
    const hasBagueConnecteeData = wearables.length > 0 || (c.has_bague_connectee ?? false);

    return {
      ...c,
      journalEntries: journalByConsultant[c.id] ?? [],
      wearableSummaries: wearables,
      wearableInsights: insightsByConsultant[c.id] ?? [],
      pendingRecap: recapsByConsultant[c.id]?.[0] ?? null,
      consultantPlans: plansByConsultant[c.id] ?? [],
      messages,
      unreadMessagesCount: unreadMessages.length,
      lastConsultationDate: lastConsultation?.date ?? null,
      nextConsultationDate: nextAppointment?.starts_at ?? null,
      lastMessageFromPractitioner: lastPractMsg?.sent_at ?? null,
      lastSessionNoteDate: lastNote?.updated_at ?? null,
      isSnoozed: c.is_snoozed ?? false,
      snoozeUntil: c.snooze_until ?? null,
      snoozeReason: c.snooze_reason ?? null,
      hasBagueConnectee: hasBagueConnecteeData,
    };
  });

  // Calculer les scores et resumes
  const consultantsSummary: ConsultantSummary[] = consultantsForReview.map(consultant => {
    // Exclure les consultants en snooze actif
    if (consultant.isSnoozed && consultant.snoozeUntil && new Date(consultant.snoozeUntil) > new Date()) {
      return createSnoozedSummary(consultant);
    }

    const attentionScore = calculateAttentionScore(consultant);
    const attentionLevel = consultant.journalEntries.length === 0 && !consultant.lastConsultationDate
      ? 'insufficient'
      : getAttentionCategory(attentionScore);

    const lastWeekStats = calculateLastWeekStats(consultant.journalEntries);
    const bagueConnecteeStats = consultant.hasBagueConnectee
      ? calculateBagueConnecteeStats(consultant.wearableSummaries, consultant.wearableInsights)
      : undefined;

    const primarySignal = identifyPrimarySignal(consultant, lastWeekStats, bagueConnecteeStats);
    const reasons = listReasons(consultant).map(({ category, severity, message, iconName }) => ({ category, severity, message, iconName }));
    const suggestedActions = generateSuggestedActions(consultant, primarySignal);

    return {
      consultant,
      attentionScore,
      attentionLevel,
      lastWeekStats,
      bagueConnecteeStats,
      primarySignal,
      reasons,
      suggestedActions,
    };
  });

  // Trier par score decroissant
  consultantsSummary.sort((a, b) => b.attentionScore - a.attentionScore);

  return {
    consultantsSummary,
    practitionerName,
    generatedAt: new Date().toISOString(),
  };
}

function createSnoozedSummary(consultant: ConsultantForReview): ConsultantSummary {
  return {
    consultant,
    attentionScore: 0,
    attentionLevel: 'stable',
    lastWeekStats: {
      journalEntriesCount: 0,
      averageAdherence: 0,
      moodTrend: 'stable',
      energyTrend: 'stable',
      adherenceTrend: 'stable',
    },
    primarySignal: undefined,
    suggestedActions: [],
  };
}

function groupBy<T extends Record<string, unknown>>(items: T[], key: string): Record<string, T[]> {
  return items.reduce((acc, item) => {
    const groupKey = String(item[key] ?? '');
    if (!acc[groupKey]) acc[groupKey] = [];
    acc[groupKey].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}

// === Actions ===

export async function snoozeConsultant(
  consultantId: string,
  reason: string,
  until: string
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');

  const { error } = await supabase
    .from('consultants')
    .update({
      is_snoozed: true,
      snooze_until: until,
      snooze_reason: reason,
      updated_at: new Date().toISOString(),
    })
    .eq('id', consultantId)
    .eq('practitioner_id', user.id);

  if (error) {
    throw new Error('Erreur lors de la mise en pause');
  }

  // Log action
  await supabase.from('practitioner_actions').insert({
    practitioner_id: user.id,
    consultant_id: consultantId,
    type: 'snooze',
    metadata: { reason, until },
  });
}

export async function unsnoozeConsultant(consultantId: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');

  const { error } = await supabase
    .from('consultants')
    .update({
      is_snoozed: false,
      snooze_until: null,
      snooze_reason: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', consultantId)
    .eq('practitioner_id', user.id);

  if (error) {
    throw new Error('Erreur lors de la reprise du suivi');
  }
}

export async function sendMessageFromReview(
  consultantId: string,
  message: string
): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('messages')
    .insert({
      consultant_id: consultantId,
      sender: 'praticien',
      sender_role: 'practitioner',
      text: message,
      body: message,
      sent_at: now,
      created_at: now,
    });

  if (error) {
    throw new Error('Erreur lors de l\'envoi du message');
  }

  try {
    return await logReviewAction(user.id, consultantId, 'send_message', { source: 'morning_review' });
  } catch {
    throw new Error('Le message est envoyé, mais le consultant n’a pas pu être marqué comme traité. Rechargez la page.');
  }
}

/**
 * Ajoute une nouvelle note privée datée (revue du matin).
 */
export async function saveObservationNote(
  consultantId: string,
  content: string
): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');

  const text = content.trim();
  if (!text) throw new Error('La note est vide.');

  // Notes datées : chaque observation est une nouvelle note.
  const { data: note, error } = await supabase
    .from('practitioner_notes')
    .insert({ consultant_id: consultantId, practitioner_id: user.id, content: text })
    .select('id')
    .single();

  if (error || !note) {
    console.error('[revue du matin] note privée', error);
    throw new Error(`La note n’a pas été enregistrée (${error?.message ?? 'erreur inconnue'}).`);
  }

  try {
    return await logReviewAction(user.id, consultantId, 'note_observation', { source: 'morning_review', appended: text, note_id: note.id });
  } catch {
    throw new Error('La note est enregistrée, mais le consultant n’a pas pu être marqué comme traité. Rechargez la page.');
  }
}

// === Revue du matin : actions consignées ===

export type ReviewActionType = 'send_message' | 'note_observation' | 'remind_tomorrow' | 'review_seen';

export interface ReviewAction {
  id: string;
  consultant_id: string;
  type: ReviewActionType;
  created_at: string;
  /** Texte ajouté aux notes privées (pour pouvoir l'annuler). */
  appended?: string | null;
  /** Note privée créée par l'action (pour pouvoir l'annuler). */
  note_id?: string | null;
}

async function logReviewAction(
  practitionerId: string,
  consultantId: string,
  type: ReviewActionType | 'review_completed',
  metadata: Record<string, unknown> = {}
): Promise<string | null> {
  const { data, error } = await supabase
    .from('practitioner_actions')
    .insert({ practitioner_id: practitionerId, consultant_id: consultantId, type, metadata })
    .select('id')
    .single();
  if (error) {
    console.error('[revue du matin] action non consignée', type, error);
    throw new Error('L’action n’a pas pu être consignée.');
  }
  return (data?.id as string | undefined) ?? null;
}

/** « Me le rappeler demain » : sort de la file jusqu'à demain matin. */
export async function remindTomorrow(consultantId: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');
  const until = new Date();
  until.setDate(until.getDate() + 1);
  until.setHours(5, 0, 0, 0);
  const { error } = await supabase
    .from('consultants')
    .update({ is_snoozed: true, snooze_until: until.toISOString(), snooze_reason: 'remind_tomorrow', updated_at: new Date().toISOString() })
    .eq('id', consultantId)
    .eq('practitioner_id', user.id);
  if (error) throw new Error('Erreur lors du report');
  return logReviewAction(user.id, consultantId, 'remind_tomorrow');
}

/** « Vu, rien à faire ». */
export async function markReviewSeen(consultantId: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');
  return logReviewAction(user.id, consultantId, 'review_seen');
}

export async function markReviewCompleted(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await supabase.from('practitioner_actions').insert({ practitioner_id: user.id, type: 'review_completed', metadata: {} });
}

/**
 * « Annuler » dans « Traités ce matin » : retire l'action et remet le consultant dans la file.
 * Un message envoyé reste envoyé.
 */
export async function undoReviewAction(action: ReviewAction): Promise<void> {
  if (action.type === 'remind_tomorrow') {
    await unsnoozeConsultant(action.consultant_id);
  }
  // Annuler une note : on retire le texte ajouté s'il est toujours en fin de note.
  // Annuler une note : on supprime la note créée par l'action.
  if (action.type === 'note_observation' && action.note_id) {
    await supabase.from('practitioner_notes').delete().eq('id', action.note_id);
  }
  const { error } = await supabase.from('practitioner_actions').delete().eq('id', action.id);
  if (error) throw new Error('Erreur lors de l\'annulation');
}

/** Actions de revue consignées aujourd'hui, et nombre de reports sur 30 jours par consultant. */
export async function fetchReviewActivity(): Promise<{
  today: ReviewAction[];
  remindCounts: Record<string, number>;
  firstRemind: Record<string, string>;
}> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Non authentifie');
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const { data, error } = await supabase
    .from('practitioner_actions')
    .select('id, consultant_id, type, metadata, created_at')
    .eq('practitioner_id', user.id)
    .in('type', ['send_message', 'note_observation', 'remind_tomorrow', 'review_seen'])
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: true });
  if (error) throw new Error('Erreur lors du chargement de la revue');

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today: ReviewAction[] = [];
  const remindCounts: Record<string, number> = {};
  const firstRemind: Record<string, string> = {};
  for (const row of data ?? []) {
    const r = row as ReviewAction & { metadata?: { source?: string; appended?: string; note_id?: string } | null };
    if (!r.consultant_id) continue;
    if (r.type === 'remind_tomorrow') {
      remindCounts[r.consultant_id] = (remindCounts[r.consultant_id] ?? 0) + 1;
      if (!firstRemind[r.consultant_id]) firstRemind[r.consultant_id] = r.created_at;
    }
    const fromReview = r.type !== 'send_message' && r.type !== 'note_observation' ? true : r.metadata?.source === 'morning_review';
    if (fromReview && new Date(r.created_at) >= startOfDay) {
      today.push({ id: r.id, consultant_id: r.consultant_id, type: r.type, created_at: r.created_at, appended: r.metadata?.appended ?? null, note_id: r.metadata?.note_id ?? null });
    }
  }
  return { today, remindCounts, firstRemind };
}
