import React from 'react';
import { Document, Image, Link, Page, Text, View } from '@react-pdf/renderer';
import { styles, COLORS } from './plan-pdf-styles';

export type FichePdfData = {
  title: string;
  summary: string | null;
  practitionerName: string | null;
  contentType: 'article' | 'image' | 'video_link';
  markdown?: string | null;
  image?: { data: Buffer; format: 'png' | 'jpg' } | null;
  videoUrl?: string | null;
};

type MdBlock =
  | { kind: 'h'; level: number; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'li'; text: string; marker: string }
  | { kind: 'quote'; text: string };

/** Retire la syntaxe markdown en ligne (gras, italique, liens, code). */
function inline(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1');
}

function parseMarkdown(md: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', text: inline(para.join(' ')) });
    para = [];
  };
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const ul = line.match(/^[-*+•]\s+(.*)$/);
    const ol = line.match(/^(\d+)[.)]\s+(.*)$/);
    const q = line.match(/^>\s?(.*)$/);
    if (h) { flush(); blocks.push({ kind: 'h', level: h[1].length, text: inline(h[2]) }); }
    else if (ul) { flush(); blocks.push({ kind: 'li', marker: '•', text: inline(ul[1]) }); }
    else if (ol) { flush(); blocks.push({ kind: 'li', marker: `${ol[1]}.`, text: inline(ol[2]) }); }
    else if (q) { flush(); blocks.push({ kind: 'quote', text: inline(q[1]) }); }
    else if (/^(-{3,}|\*{3,})$/.test(line)) flush();
    else para.push(line);
  }
  flush();
  return blocks;
}

function Markdown({ md }: { md: string }) {
  return (
    <View>
      {parseMarkdown(md).map((b, i) => {
        if (b.kind === 'h') {
          return (
            <Text
              key={i}
              style={{
                fontFamily: 'Helvetica-Bold',
                fontSize: b.level <= 1 ? 15 : b.level === 2 ? 13 : 11.5,
                color: COLORS.teal,
                marginTop: 12,
                marginBottom: 5,
              }}
            >
              {b.text}
            </Text>
          );
        }
        if (b.kind === 'li') {
          return (
            <View key={i} style={{ flexDirection: 'row', marginBottom: 3, paddingLeft: 6 }}>
              <Text style={{ width: 16, fontSize: 11 }}>{b.marker}</Text>
              <Text style={{ flex: 1, fontSize: 11, lineHeight: 1.5 }}>{b.text}</Text>
            </View>
          );
        }
        if (b.kind === 'quote') {
          return (
            <Text
              key={i}
              style={{ fontSize: 11, lineHeight: 1.5, color: COLORS.warmgray, borderLeft: `2pt solid ${COLORS.sage}`, paddingLeft: 8, marginBottom: 6 }}
            >
              {b.text}
            </Text>
          );
        }
        return (
          <Text key={i} style={{ fontSize: 11, lineHeight: 1.55, marginBottom: 7 }}>
            {b.text}
          </Text>
        );
      })}
    </View>
  );
}

/** PDF d'une fiche éducative (article, image ou lien vidéo). */
export function FichePdfDocument({ data }: { data: FichePdfData }) {
  return (
    <Document title={data.title} author={data.practitionerName ?? 'AFEIA'}>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerBand}>
          <Text style={styles.headerTitle}>{data.title}</Text>
          {data.practitionerName ? (
            <Text style={styles.headerSubtitle}>Fiche transmise par {data.practitionerName}</Text>
          ) : null}
        </View>

        {data.summary ? (
          <Text style={{ fontSize: 11.5, lineHeight: 1.5, color: COLORS.charcoal, fontFamily: 'Helvetica-Oblique', marginBottom: 12 }}>
            {data.summary}
          </Text>
        ) : null}

        {data.contentType === 'article' && data.markdown ? <Markdown md={data.markdown} /> : null}

        {data.contentType === 'image' && data.image ? (
          <View style={{ alignItems: 'center', marginTop: 10 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- Image @react-pdf, pas de prop alt */}
            <Image src={data.image} style={{ maxWidth: 515, maxHeight: 640, objectFit: 'contain' }} />
          </View>
        ) : null}

        {data.contentType === 'video_link' && data.videoUrl ? (
          <View style={{ marginTop: 10 }}>
            <Text style={{ fontSize: 11, marginBottom: 4 }}>Vidéo à regarder :</Text>
            <Link src={data.videoUrl} style={{ fontSize: 11, color: COLORS.teal }}>
              {data.videoUrl}
            </Link>
          </View>
        ) : null}

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>{data.title}</Text>
          <Text style={styles.footerText} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
