-- Notes privées datées : plusieurs notes par consultant au lieu d'un seul texte.
-- On retire l'unicité (consultant, praticien). La note existante devient la première note
-- de la liste, avec sa date de création d'origine.

ALTER TABLE public.practitioner_notes
  DROP CONSTRAINT IF EXISTS practitioner_notes_patient_id_practitioner_id_key;

-- Notes vides laissées par l'ancien champ unique : inutiles dans une liste.
DELETE FROM public.practitioner_notes WHERE content IS NULL OR btrim(content) = '';

CREATE INDEX IF NOT EXISTS idx_practitioner_notes_consultant_created
  ON public.practitioner_notes (consultant_id, created_at);
