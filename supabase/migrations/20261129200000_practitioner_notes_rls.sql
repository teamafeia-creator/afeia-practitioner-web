-- Notes privées du praticien : la table avait la sécurité par ligne (RLS) activée
-- mais aucune règle d'accès → toute lecture renvoyait vide et tout enregistrement
-- échouait (« new row violates row-level security policy for table practitioner_notes »).
-- Règle : un praticien lit et écrit uniquement ses propres notes, sur ses propres consultants.

DROP POLICY IF EXISTS "own_practitioner_notes" ON public.practitioner_notes;

CREATE POLICY "own_practitioner_notes" ON public.practitioner_notes
  TO authenticated
  USING (practitioner_id = auth.uid())
  WITH CHECK (
    practitioner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.consultants c
      WHERE c.id = practitioner_notes.consultant_id
        AND c.practitioner_id = auth.uid()
    )
  );

-- L'accès anonyme n'a rien à faire sur des notes privées.
REVOKE ALL ON TABLE public.practitioner_notes FROM anon;
