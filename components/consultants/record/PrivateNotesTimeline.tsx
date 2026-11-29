'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { Modal, ModalFooter } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toaster';
import {
  addPractitionerNote,
  deletePractitionerNote,
  getPractitionerNotes,
  updatePractitionerNote,
} from '@/lib/queries/private-notes';
import { FIRST_NOTE_SECTION, getAnamnesisNotes } from '@/lib/queries/dossier';
import { ANAMNESIS_SECTIONS } from '@/lib/anamnesis';
import type { AnamnesisNote, PractitionerNote } from '@/lib/types';

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const shortFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

type Entry =
  | { kind: 'note'; id: string; at: string; updatedAt: string; content: string }
  | { kind: 'anamnese'; id: string; at: string; updatedAt: string; content: string; section: string };

function anamneseLabel(sectionId: string) {
  if (sectionId === FIRST_NOTE_SECTION) return 'Ma première note';
  return ANAMNESIS_SECTIONS.find((s) => s.id === sectionId)?.title ?? 'Anamnèse';
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Modifiée nettement après sa création (plus d'une minute). */
function wasEdited(at: string, updatedAt: string) {
  return new Date(updatedAt).getTime() - new Date(at).getTime() > 60_000;
}

type Props = {
  consultantId: string;
  firstName: string;
  onOpenAnamnesis: () => void;
  /** Dernière note privée, pour la carte de la Synthèse. */
  onLatestChange?: (note: PractitionerNote | null) => void;
  /** Texte proposé dans « Nouvelle note » (ex. conclusion du questionnaire préliminaire). */
  prefill?: { text: string; key: string } | null;
};

/**
 * Notes privées datées, en ordre chronologique : notes du praticien + notes écrites dans l'anamnèse.
 * Invisibles pour le consultant.
 */
export function PrivateNotesTimeline({ consultantId, firstName, onOpenAnamnesis, onLatestChange, prefill }: Props) {
  const [notes, setNotes] = useState<PractitionerNote[] | null>(null);
  const [anamNotes, setAnamNotes] = useState<AnamnesisNote[]>([]);
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [toDelete, setToDelete] = useState<PractitionerNote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const appliedPrefill = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([getPractitionerNotes(consultantId), getAnamnesisNotes(consultantId)]).then(([n, a]) => {
      if (!alive) return;
      setNotes(n);
      setAnamNotes(a);
    });
    return () => {
      alive = false;
    };
  }, [consultantId]);

  // Dernière note → carte de la Synthèse
  useEffect(() => {
    if (!notes || !onLatestChange) return;
    onLatestChange(notes.length ? notes[notes.length - 1] : null);
  }, [notes, onLatestChange]);

  // Texte proposé (conclusion du questionnaire) : ajouté au brouillon, curseur à la fin
  useEffect(() => {
    if (!prefill || appliedPrefill.current === prefill.key) return;
    appliedPrefill.current = prefill.key;
    setDraft((prev) => (prev.includes(prefill.text.trim()) ? prev : prev.trim() ? `${prev.trimEnd()}\n\n${prefill.text}` : prefill.text));
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [prefill]);

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [
      ...(notes ?? [])
        .filter((n) => (n.content ?? '').trim())
        .map((n) => ({ kind: 'note' as const, id: n.id, at: n.created_at, updatedAt: n.updated_at, content: n.content ?? '' })),
      ...anamNotes.map((n) => ({
        kind: 'anamnese' as const,
        id: n.id,
        at: n.created_at,
        updatedAt: n.updated_at,
        content: n.content,
        section: n.section_id,
      })),
    ];
    return list.sort((a, b) => a.at.localeCompare(b.at));
  }, [notes, anamNotes]);

  async function handleAdd() {
    if (!draft.trim()) return;
    setAdding(true);
    try {
      const saved = await addPractitionerNote(consultantId, draft);
      setNotes((prev) => [...(prev ?? []), saved]);
      setDraft('');
      showToast.success('Note enregistrée.');
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : 'Impossible d’enregistrer la note.');
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveEdit() {
    if (!editId || !editText.trim()) return;
    setSavingEdit(true);
    try {
      const saved = await updatePractitionerNote(editId, editText);
      setNotes((prev) => (prev ?? []).map((n) => (n.id === saved.id ? saved : n)));
      setEditId(null);
      showToast.success('Note modifiée.');
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : 'Impossible d’enregistrer la note.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deletePractitionerNote(toDelete.id);
      setNotes((prev) => (prev ?? []).filter((n) => n.id !== toDelete.id));
      setToDelete(null);
      showToast.success('Note supprimée.');
    } catch (e) {
      showToast.error(e instanceof Error ? e.message : 'Impossible de supprimer la note.');
    } finally {
      setDeleting(false);
    }
  }

  let lastDay = '';

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-divider bg-surface p-5 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">Notes privées</h3>
        <span className="inline-flex items-center gap-1.5 text-xs text-stone">
          <Lock className="h-3 w-3" aria-hidden="true" />
          Invisibles pour {firstName}
        </span>
      </header>

      {notes === null ? (
        <p className="text-sm text-stone">Chargement…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-stone">Aucune note pour l’instant. Écrivez la première ci-dessous.</p>
      ) : (
        <ol className="flex flex-col gap-4" aria-label="Notes privées, de la plus ancienne à la plus récente">
          {entries.map((e) => {
            const k = dayKey(e.at);
            const showDay = k !== lastDay;
            lastDay = k;
            const note = e.kind === 'note' ? notes.find((n) => n.id === e.id) ?? null : null;
            const isEditing = e.kind === 'note' && editId === e.id;
            return (
              <li key={`${e.kind}-${e.id}`} className="flex flex-col gap-2">
                {showDay ? (
                  <h4 className="mt-1 text-xs font-semibold uppercase tracking-wide text-stone first-letter:uppercase">
                    {dayFmt.format(new Date(e.at))}
                  </h4>
                ) : null}
                <div className="flex flex-col gap-1.5 border-l-[3px] border-sage pl-3.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone">
                    <time dateTime={e.at} className="font-semibold text-charcoal">{timeFmt.format(new Date(e.at))}</time>
                    {e.kind === 'anamnese' ? <span>· Anamnèse — {anamneseLabel(e.section)}</span> : null}
                    {wasEdited(e.at, e.updatedAt) ? <span>· modifiée le {shortFmt.format(new Date(e.updatedAt))}</span> : null}
                    <span className="flex-1" />
                    {e.kind === 'anamnese' ? (
                      <button type="button" onClick={onOpenAnamnesis} className="text-sage hover:text-[#A8E6CF]">
                        Modifier dans l’anamnèse
                      </button>
                    ) : !isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditId(e.id);
                            setEditText(e.content);
                          }}
                          className="text-sage hover:text-[#A8E6CF]"
                        >
                          Modifier
                        </button>
                        <button type="button" onClick={() => note && setToDelete(note)} className="text-stone hover:text-rose">
                          Supprimer
                        </button>
                      </>
                    ) : null}
                  </div>
                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <Textarea aria-label="Modifier la note" value={editText} onChange={(ev) => setEditText(ev.target.value)} rows={4} />
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary" onClick={handleSaveEdit} loading={savingEdit} disabled={!editText.trim() || savingEdit}>
                          Enregistrer
                        </Button>
                        <Button variant="secondary" onClick={() => setEditId(null)} disabled={savingEdit}>
                          Annuler
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-line text-sm leading-relaxed">{e.content}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-col gap-2 border-t border-divider pt-4">
        <label htmlFor="practitioner-note-field" className="text-sm font-semibold">
          Nouvelle note
        </label>
        <textarea
          id="practitioner-note-field"
          ref={composerRef}
          className="w-full min-h-[120px] rounded-sm border border-sage/20 bg-surface/50 px-3.5 py-2.5 text-sm text-charcoal placeholder:text-stone/80 transition duration-200 focus:border-sage focus:outline-none focus:ring-[3px] focus:ring-sage/10"
          value={draft}
          onChange={(ev) => setDraft(ev.target.value)}
          placeholder="Vos observations confidentielles… La note sera datée automatiquement."
          rows={4}
        />
        <div>
          <Button variant="primary" onClick={handleAdd} loading={adding} disabled={!draft.trim() || adding}>
            Ajouter la note
          </Button>
        </div>
      </div>

      <Modal isOpen={!!toDelete} onClose={() => setToDelete(null)} title="Supprimer cette note ?">
        <p className="text-sm text-stone">
          Note du {toDelete ? shortFmt.format(new Date(toDelete.created_at)) : ''}. Cette action est définitive.
        </p>
        <ModalFooter>
          <Button variant="secondary" onClick={() => setToDelete(null)} disabled={deleting}>
            Annuler
          </Button>
          <Button variant="primary" onClick={handleDelete} loading={deleting}>
            Supprimer
          </Button>
        </ModalFooter>
      </Modal>
    </section>
  );
}
