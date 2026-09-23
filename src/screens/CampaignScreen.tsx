import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RootStackParamList } from '../app/navigation';
import { theme } from '../app/theme';
import { CAMPAIGN_PUZZLE_IDS } from '../content/campaign';
import { getPuzzleById } from '../content/puzzles';
import { useProgress } from '../state/ProgressProvider';

type Props = NativeStackScreenProps<RootStackParamList, 'Campaign'>;

function statusLabel(
  completed: boolean,
  inProgress: boolean,
): { label: string; color: string } {
  if (completed) {
    return { label: 'Terminé', color: theme.colors.success };
  }
  if (inProgress) {
    return { label: 'En cours', color: theme.colors.accent };
  }
  return { label: 'À commencer', color: theme.colors.muted };
}

export function CampaignScreen({ navigation }: Props) {
  const progress = useProgress();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Retour au menu"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>Retour</Text>
          </Pressable>
          <Text style={styles.eyebrow}>CAMPAGNE</Text>
          <Text style={styles.title}>Choisissez un niveau</Text>
          <Text style={styles.subtitle}>
            Tous les niveaux sont accessibles. Vous pouvez reprendre ou rejouer n’importe lequel.
          </Text>
        </View>

        <View style={styles.list}>
          {CAMPAIGN_PUZZLE_IDS.map((id, index) => {
            const puzzle = getPuzzleById(id);
            if (!puzzle) {
              return null;
            }
            const completed = progress.isCampaignCompleted(id);
            const inProgress = Boolean(progress.getCampaignDraft(id));
            const status = statusLabel(completed, inProgress);
            return (
              <Pressable
                accessibilityLabel={`Niveau ${index + 1}, grille ${puzzle.rows} par ${puzzle.columns}, ${status.label}`}
                accessibilityRole="button"
                key={id}
                onPress={() =>
                  navigation.navigate('Game', { mode: 'campaign', puzzleId: id })
                }
                style={({ pressed }) => [styles.levelCard, pressed ? styles.pressed : undefined]}
              >
                <View style={styles.numberCircle}>
                  <Text style={styles.number}>{index + 1}</Text>
                </View>
                <View style={styles.levelCopy}>
                  <Text style={styles.levelTitle}>Niveau {index + 1}</Text>
                  <Text style={styles.levelMeta}>
                    {puzzle.rows} x {puzzle.columns}
                    {puzzle.difficulty ? `  ·  ${puzzle.difficulty}` : ''}
                  </Text>
                </View>
                <Text style={[styles.status, { color: status.color }]}>{status.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {progress.storageError ? (
          <Text style={styles.storageWarning}>{progress.storageError}</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: theme.colors.paper,
    flex: 1,
  },
  content: {
    gap: theme.spacing.lg,
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
  },
  header: {
    gap: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
  },
  backText: {
    color: theme.colors.primary,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  eyebrow: {
    color: theme.colors.accent,
    fontSize: theme.text.small,
    fontWeight: '900',
    letterSpacing: 2,
  },
  title: {
    color: theme.colors.ink,
    fontSize: theme.text.heading,
    fontWeight: '900',
  },
  subtitle: {
    color: theme.colors.muted,
    fontSize: theme.text.body,
    lineHeight: 23,
  },
  list: {
    gap: theme.spacing.sm,
  },
  levelCard: {
    alignItems: 'center',
    backgroundColor: theme.colors.panel,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: theme.spacing.md,
    minHeight: 78,
    padding: theme.spacing.sm,
  },
  pressed: {
    backgroundColor: theme.colors.railHighlight,
  },
  numberCircle: {
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  number: {
    color: theme.colors.panel,
    fontSize: theme.text.body,
    fontWeight: '900',
  },
  levelCopy: {
    flex: 1,
    gap: 4,
  },
  levelTitle: {
    color: theme.colors.ink,
    fontSize: theme.text.body,
    fontWeight: '800',
  },
  levelMeta: {
    color: theme.colors.muted,
    fontSize: theme.text.small,
  },
  status: {
    fontSize: theme.text.small,
    fontWeight: '800',
    maxWidth: 75,
    textAlign: 'right',
  },
  storageWarning: {
    color: theme.colors.danger,
    fontSize: theme.text.small,
  },
});
