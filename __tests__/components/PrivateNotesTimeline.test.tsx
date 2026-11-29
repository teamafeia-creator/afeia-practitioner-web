// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { PrivateNotesTimeline } from '@/components/consultants/record/PrivateNotesTimeline';

const notes = [
  { id: 'n2', consultant_id: 'c', practitioner_id: 'p', content: 'Deuxième note', created_at: '2026-11-29T19:00:00Z', updated_at: '2026-11-29T19:00:00Z' },
  { id: 'n1', consultant_id: 'c', practitioner_id: 'p', content: 'Première note', created_at: '2026-11-20T09:00:00Z', updated_at: '2026-11-20T09:00:00Z' },
];
const added = { id: 'n3', consultant_id: 'c', practitioner_id: 'p', content: 'Nouvelle', created_at: '2026-11-30T08:00:00Z', updated_at: '2026-11-30T08:00:00Z' };

vi.mock('@/lib/queries/private-notes', () => ({
  getPractitionerNotes: vi.fn(async () => [...notes].sort((a, b) => a.created_at.localeCompare(b.created_at))),
  addPractitionerNote: vi.fn(async () => added),
  updatePractitionerNote: vi.fn(),
  deletePractitionerNote: vi.fn(),
}));
vi.mock('@/lib/queries/dossier', () => ({
  FIRST_NOTE_SECTION: 'first_note',
  getAnamnesisNotes: vi.fn(async () => [
    { id: 'a1', consultant_id: 'c', practitioner_id: 'p', section_id: 'first_note', content: 'Hello anamnèse', created_at: '2026-11-25T10:00:00Z', updated_at: '2026-11-25T10:00:00Z' },
  ]),
}));
vi.mock('@/components/ui/Toaster', () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));

describe('PrivateNotesTimeline', () => {
  it('affiche les notes datées dans l’ordre chronologique, notes d’anamnèse comprises, et ajoute une note', async () => {
    const onLatest = vi.fn();
    render(<PrivateNotesTimeline consultantId="c" firstName="Amina" onOpenAnamnesis={() => {}} onLatestChange={onLatest} />);
    await waitFor(() => expect(screen.getByText('Première note')).toBeTruthy());
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Première note')).toBeLessThan(text.indexOf('Hello anamnèse'));
    expect(text.indexOf('Hello anamnèse')).toBeLessThan(text.indexOf('Deuxième note'));
    expect(text).toContain('Anamnèse — Ma première note');
    expect(text.toLowerCase()).toContain('20 novembre 2026');
    expect(onLatest).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'n2' }));

    fireEvent.change(screen.getByLabelText('Nouvelle note'), { target: { value: 'Nouvelle' } });
    fireEvent.click(screen.getByText('Ajouter la note'));
    await waitFor(() => expect(screen.getByText('Nouvelle')).toBeTruthy());
    expect(onLatest).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'n3' }));
  });
});
