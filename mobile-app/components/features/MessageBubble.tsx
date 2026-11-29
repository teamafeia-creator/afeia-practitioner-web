import React from 'react';
import { View, Text, StyleSheet, Linking } from 'react-native';
import { formatTime } from '../../utils/dates';
import { colors, spacing, fontSize, borderRadius } from '../../constants/theme';

interface MessageBubbleProps {
  content: string;
  senderType: 'consultant' | 'praticien';
  timestamp: string;
  read?: boolean;
}

export function MessageBubble({
  content,
  senderType,
  timestamp,
  read,
}: MessageBubbleProps) {
  const isConsultant = senderType === 'consultant';

  return (
    <View
      style={[
        styles.container,
        isConsultant ? styles.containerRight : styles.containerLeft,
      ]}
    >
      <View
        style={[
          styles.bubble,
          isConsultant ? styles.bubbleConsultant : styles.bubblePraticien,
        ]}
      >
        <Text
          style={[
            styles.text,
            isConsultant ? styles.textConsultant : styles.textPraticien,
          ]}
        >
          <Linkified text={content} />
        </Text>
      </View>
      <View
        style={[
          styles.meta,
          isConsultant ? styles.metaRight : styles.metaLeft,
        ]}
      >
        <Text style={styles.time}>{formatTime(timestamp)}</Text>
        {isConsultant && read !== undefined && (
          <Text style={styles.readStatus}>{read ? '\u2713\u2713' : '\u2713'}</Text>
        )}
      </View>
    </View>
  );
}

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"»])/g;

/** Rend cliquables les liens du message (ex. PDF d'une fiche envoyée par le praticien). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={styles.link} onPress={() => void Linking.openURL(part)} accessibilityRole="link">
            {part.includes('/api/fiches/partage/') ? 'Ouvrir le PDF de la fiche' : part}
          </Text>
        ) : (
          part
        )
      )}
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  container: {
    marginVertical: spacing.xs,
    maxWidth: '80%',
  },
  containerRight: {
    alignSelf: 'flex-end',
  },
  containerLeft: {
    alignSelf: 'flex-start',
  },
  bubble: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
  },
  bubbleConsultant: {
    backgroundColor: colors.primary[500],
    borderBottomRightRadius: spacing.xs,
  },
  bubblePraticien: {
    backgroundColor: colors.white,
    borderBottomLeftRadius: spacing.xs,
    borderWidth: 1,
    borderColor: colors.neutral[200],
  },
  text: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  textConsultant: {
    color: colors.white,
  },
  textPraticien: {
    color: colors.neutral[900],
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
  },
  metaRight: {
    justifyContent: 'flex-end',
  },
  metaLeft: {
    justifyContent: 'flex-start',
  },
  time: {
    fontSize: fontSize.xs,
    color: colors.neutral[500],
  },
  readStatus: {
    fontSize: fontSize.xs,
    color: colors.primary[500],
  },
});
