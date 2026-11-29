import { Fragment } from 'react';

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"»])/g;

/** Affiche un texte en rendant cliquables les liens (ex. lien du PDF d'une fiche jointe). */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-1 underline-offset-2 break-all"
          >
            {part.includes('/api/fiches/partage/') ? 'Ouvrir le PDF de la fiche' : part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}
