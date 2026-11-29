/**
 * Lien partageable vers le PDF d'une fiche envoyée à un consultant.
 *
 * Le lien repose sur l'identifiant (UUID aléatoire) de l'envoi `resource_assignments` :
 * il reste valable tant que l'envoi existe (pas d'expiration comme une URL signée Supabase)
 * et s'ouvre sans connexion, depuis un message, un e-mail ou le PDF du conseillancier.
 */

export function ficheSharePath(assignmentId: string) {
  return `/api/fiches/partage/${assignmentId}/pdf`;
}

export function ficheShareUrl(assignmentId: string) {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'https://afeia.fr';
  return `${origin.replace(/\/$/, '')}${ficheSharePath(assignmentId)}`;
}

/** Texte inséré dans un message ou un conseillancier quand on joint une fiche. */
export function ficheAttachmentText(title: string, assignmentId: string) {
  return `📚 Fiche : ${title}\n${ficheShareUrl(assignmentId)}`;
}
