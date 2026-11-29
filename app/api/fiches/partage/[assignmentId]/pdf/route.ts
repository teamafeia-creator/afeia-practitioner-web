import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { createSupabaseAdminClient } from '@/lib/server/supabaseAdmin';
import { FichePdfDocument, type FichePdfData } from '@/lib/pdf/fiche-pdf-template';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'educational-resources';

function safeFilename(title: string) {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return `${base || 'fiche'}.pdf`;
}

function pdfResponse(bytes: Uint8Array, title: string) {
  return new NextResponse(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safeFilename(title)}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

/**
 * GET /api/fiches/partage/[assignmentId]/pdf
 *
 * Renvoie le PDF d'une fiche envoyée à un consultant. C'est ce lien qui est joint
 * dans les messages et le conseillancier.
 * - fiche PDF importée : le fichier d'origine ;
 * - article, image, lien vidéo : un PDF généré à la volée.
 * Accès par l'identifiant (UUID aléatoire) de l'envoi : le lien ne marche plus si l'envoi est supprimé.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const { assignmentId } = await params;
  if (!UUID_RE.test(assignmentId)) {
    return NextResponse.json({ error: 'Fiche introuvable.' }, { status: 404 });
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: assignment } = await supabase
      .from('resource_assignments')
      .select('id, resource_id, practitioner_id')
      .eq('id', assignmentId)
      .maybeSingle();
    if (!assignment) return NextResponse.json({ error: 'Fiche introuvable.' }, { status: 404 });

    const { data: resource } = await supabase
      .from('educational_resources')
      .select('id, title, summary, content_type, content_markdown, file_path, file_name, video_url')
      .eq('id', assignment.resource_id)
      .maybeSingle();
    if (!resource) return NextResponse.json({ error: 'Fiche introuvable.' }, { status: 404 });

    // Fiche PDF : on sert le vrai fichier.
    if (resource.content_type === 'pdf') {
      if (!resource.file_path) return NextResponse.json({ error: 'Le PDF de cette fiche est manquant.' }, { status: 404 });
      const { data: file, error } = await supabase.storage.from(BUCKET).download(resource.file_path);
      if (error || !file) return NextResponse.json({ error: 'Le PDF de cette fiche est indisponible.' }, { status: 404 });
      return pdfResponse(new Uint8Array(await file.arrayBuffer()), resource.title);
    }

    const { data: practitioner } = await supabase
      .from('practitioners')
      .select('full_name')
      .eq('id', assignment.practitioner_id)
      .maybeSingle();

    const data: FichePdfData = {
      title: resource.title,
      summary: resource.summary,
      practitionerName: practitioner?.full_name ?? null,
      contentType: resource.content_type === 'image' ? 'image' : resource.content_type === 'video_link' ? 'video_link' : 'article',
      markdown: resource.content_markdown,
      videoUrl: resource.video_url,
    };

    if (resource.content_type === 'image' && resource.file_path) {
      const { data: file } = await supabase.storage.from(BUCKET).download(resource.file_path);
      if (file) {
        const ext = (resource.file_name || resource.file_path).split('.').pop()?.toLowerCase();
        const format = ext === 'png' ? 'png' : ext === 'jpg' || ext === 'jpeg' ? 'jpg' : null;
        if (format) {
          data.image = { data: Buffer.from(await file.arrayBuffer()), format };
        } else {
          // Format non pris en charge dans un PDF (webp, gif…) : on renvoie le fichier d'origine.
          return new NextResponse(file as unknown as BodyInit, {
            status: 200,
            headers: { 'Content-Type': file.type || 'application/octet-stream', 'Cache-Control': 'private, no-store' },
          });
        }
      }
    }

    const element = React.createElement(FichePdfDocument, { data });
    const buffer = await renderToBuffer(element as Parameters<typeof renderToBuffer>[0]);
    return pdfResponse(new Uint8Array(buffer), resource.title);
  } catch (err) {
    console.error('Exception PDF fiche partagée:', err);
    return NextResponse.json({ error: 'Le PDF de la fiche n’a pas pu être généré.' }, { status: 500 });
  }
}
