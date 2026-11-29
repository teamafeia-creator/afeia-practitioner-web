'use client';

import { useEffect, useState } from 'react';
import { FIRST_NOTE_SECTION, getAnamnesisNotes } from '@/lib/queries/dossier';
import { ANAMNESIS_SECTIONS } from '@/lib/anamnesis';
import type { AnamnesisNote } from '@/lib/types';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function sectionTitle(id: string) {
  if (id === FIRST_NOTE_SECTION) return 'Ma première note';
  return ANAMNESIS_SECTIONS.find((s) => s.id === id)?.title ?? 'Anamnèse';
}

/**
 * Notes écrites par le praticien dans l'anamnèse (première note + notes par rubrique),
 * affichées dans l'onglet Notes privées. Lecture seule : on les modifie dans l'anamnèse.
 */
export function AnamnesisNotesList({ consultantId, onOpenAnamnesis }: { consultantId: string; onOpenAnamnesis: () => void }) {
  const [notes, setNotes] = useState<AnamnesisNote[] | null>(null);

  useEffect(() => {
    let alive = true;
    getAnamnesisNotes(consultantId)
      .then((n) => alive && setNotes(n))
      .catch(() => alive && setNotes([]));
    return () => {
      alive = false;
    };
  }, [consultantId]);

  if (!notes || notes.length === 0) return null;

  // Première note d'abord, puis l'ordre des rubriques de l'anamnèse.
  const order = [FIRST_NOTE_SECTION, ...ANAMNESIS_SECTIONS.map((s) => s.id)];
  const groups = Array.from(new Set(notes.map((n) => n.section_id))).sort(
    (a, b) => (order.indexOf(a) === -1 ? 999 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 999 : order.indexOf(b))
  );

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-divider bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Mes notes sur l’anamnèse</h3>
        <button type="button" onClick={onOpenAnamnesis} className="text-sm text-sage hover:text-[#A8E6CF]">
          Modifier dans l’anamnèse
        </button>
      </div>
      {groups.map((sectionId) => (
        <div key={sectionId} className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-stone">{sectionTitle(sectionId)}</span>
          {notes
            .filter((n) => n.section_id === sectionId)
            .map((n) => (
              <div key={n.id} className="border-l-[3px] border-sage pl-3.5">
                <p className="whitespace-pre-line text-sm leading-relaxed">{n.content}</p>
                <span className="text-xs text-stone">{dateFmt.format(new Date(n.updated_at || n.created_at))}</span>
              </div>
            ))}
        </div>
      ))}
    </section>
  );
}
