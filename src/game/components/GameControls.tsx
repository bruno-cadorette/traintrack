import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg from 'react-native-svg';

import { fonts } from '../../app/fonts';
import { AppLanguage, t } from '../../app/locale';
import { theme } from '../../app/theme';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { Icon } from '../../components/Icon';
import { Surface } from '../../components/ui';
import { GameAction, GameTool } from '../types';
import { RailArtwork } from './RailArtwork';

function RailToolIcon({ selected }: { selected: boolean }) {
  const c = useColors();
  return (
    <Svg height={26} viewBox="-8 -8 116 116" width={26}>
      <RailArtwork
        highlightColor={selected ? c.primary : undefined}
        railColor={selected ? c.white : undefined}
        shape="east-south"
      />
    </Svg>
  );
}

function ToolButton({
  selected,
  onPress,
  icon,
  accessibilityLabel,
  caption,
}: {
  selected: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  accessibilityLabel?: string;
  caption: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? caption}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tool,
        selected ? styles.toolSelected : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <View style={styles.toolIcon}>{icon}</View>
      <Text
        numberOfLines={1}
        style={[styles.toolCaption, selected ? styles.toolCaptionSelected : undefined]}
      >
        {caption}
      </Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  icon,
  onPress,
  disabled = false,
}: {
  label: string;
  icon: 'undo' | 'redo' | 'hint';
  onPress: () => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        icon === 'hint' ? styles.actionHint : undefined,
        disabled ? styles.disabled : undefined,
        pressed ? styles.pressed : undefined,
      ]}
    >
      <Icon name={icon} size={19} />
      <Text numberOfLines={1} style={styles.actionText}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Cell tools on top, history and hint below. */
export function GameToolbox({
  canRedo,
  canUndo,
  language,
  onAction,
  onHint,
  selectedTool,
}: {
  canRedo: boolean;
  canUndo: boolean;
  language: AppLanguage;
  onAction: (action: GameAction) => void;
  onHint: () => void;
  selectedTool: GameTool;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Surface radius={theme.radius.lg} raised style={styles.toolbox}>
      <View style={styles.toolRow}>
        <ToolButton
          accessibilityLabel={t(language, 'railToolAccessibility')}
          caption={t(language, 'railCaption')}
          icon={<RailToolIcon selected={selectedTool === 'rail'} />}
          onPress={() => onAction({ type: 'selectTool', tool: 'rail' })}
          selected={selectedTool === 'rail'}
        />
        <ToolButton
          accessibilityLabel={t(language, 'emptyToolAccessibility')}
          caption={t(language, 'emptyCaption')}
          icon={
            <Icon
              color={selectedTool === 'empty' ? c.white : c.text}
              name="close"
              size={24}
            />
          }
          onPress={() => onAction({ type: 'selectTool', tool: 'empty' })}
          selected={selectedTool === 'empty'}
        />
        <ToolButton
          accessibilityLabel={t(language, 'eraseToolAccessibility')}
          caption={t(language, 'eraseCaption')}
          icon={
            <Icon
              color={selectedTool === 'erase' ? c.white : c.text}
              name="erase"
              size={24}
            />
          }
          onPress={() => onAction({ type: 'selectTool', tool: 'erase' })}
          selected={selectedTool === 'erase'}
        />
      </View>
      <View style={styles.historyRow}>
        <ActionButton
          disabled={!canUndo}
          icon="undo"
          label={t(language, 'undo')}
          onPress={() => onAction({ type: 'undo' })}
        />
        <ActionButton
          disabled={!canRedo}
          icon="redo"
          label={t(language, 'redo')}
          onPress={() => onAction({ type: 'redo' })}
        />
        <ActionButton icon="hint" label={t(language, 'hint')} onPress={onHint} />
      </View>
    </Surface>
  );
}

const useStyles = makeStyles((c) => ({
  toolbox: {
    gap: 8,
    padding: 8,
  },
  toolRow: {
    flexDirection: 'row',
    gap: 8,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tool: {
    alignItems: 'center',
    backgroundColor: c.surfaceSoft,
    borderColor: c.border,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flex: 1,
    gap: 1,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  toolSelected: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  toolIcon: {
    alignItems: 'center',
    height: 26,
    justifyContent: 'center',
    width: '100%',
  },
  toolCaption: {
    color: c.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textAlign: 'center',
  },
  toolCaptionSelected: {
    color: c.white,
  },
  action: {
    alignItems: 'center',
    borderColor: c.border,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 4,
  },
  actionHint: {
    backgroundColor: c.surfaceGold,
    borderColor: c.surfaceGold,
  },
  actionText: {
    color: c.text,
    flexShrink: 1,
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
}));
