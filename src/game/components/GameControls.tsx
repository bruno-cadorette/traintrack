import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { AppLanguage, TranslationKey, t } from '../../app/locale';
import { makeStyles, useColors } from '../../app/ThemeProvider';
import { useDialogStyles } from '../../components/dialogStyles';
import { ChunkyCard, ChunkyFrame, GameButton, Medallion } from '../../components/GameMenu';
import { PuzzleHint } from '../../content/hints';
import { GameAction, GameTool, RailShape } from '../types';
import { RailArtwork } from './RailArtwork';

const SHAPE_LABEL_KEYS: Record<RailShape, TranslationKey> = {
  horizontal: 'horizontal',
  vertical: 'vertical',
  'north-east': 'northEast',
  'east-south': 'eastSouth',
  'south-west': 'southWest',
  'west-north': 'westNorth',
};

export type HudIconName = 'back' | 'help' | 'settings' | 'undo' | 'redo' | 'hint';

const HUD_ICON_PATHS: Record<Exclude<HudIconName, 'help'>, string> = {
  back: 'M19 12 H5 M12 19 L5 12 L12 5',
  settings:
    'M12 8.5 A3.5 3.5 0 1 0 12 15.5 A3.5 3.5 0 0 0 12 8.5 M12 2.5 V5 M12 19 V21.5 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M2.5 12 H5 M19 12 H21.5 M4.9 19.1 L6.7 17.3 M17.3 6.7 L19.1 4.9',
  undo: 'M9 7 L4 12 L9 17 M4 12 H13 A6 6 0 1 1 7.7 18',
  redo: 'M15 7 L20 12 L15 17 M20 12 H11 A6 6 0 1 0 16.3 18',
  hint: 'M9 18 H15 M10 21 H14 M8.3 14.4 A7 7 0 1 1 15.7 14.4 C14.8 15.2 14.5 16.1 14.5 17 H9.5 C9.5 16.1 9.2 15.2 8.3 14.4',
};

export function HudIcon({
  name,
  color,
  size = 20,
}: {
  name: HudIconName;
  color?: string;
  size?: number;
}) {
  const c = useColors();
  const ink = color ?? c.text;
  const styles = useStyles();
  if (name === 'help') {
    return <Text style={[styles.helpGlyph, { color: ink, fontSize: size }]}>{'?'}</Text>;
  }

  return (
    <Svg height={size} viewBox="0 0 24 24" width={size}>
      <Path
        d={HUD_ICON_PATHS[name]}
        fill="none"
        stroke={ink}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.8}
      />
    </Svg>
  );
}

/** Round white header button holding a HUD icon. */
export function IconButton({
  accessibilityLabel,
  icon,
  onPress,
  size = 48,
}: {
  accessibilityLabel: string;
  icon: HudIconName;
  onPress: () => void;
  size?: number;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={{ width: size }}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={c.settingsEdge}
          face={c.surface}
          pressed={pressed}
          radius={size / 2}
          style={[styles.iconButtonFace, { height: size - 11 }]}
        >
          <HudIcon name={icon} size={size < 44 ? 18 : 20} />
        </ChunkyFrame>
      )}
    </Pressable>
  );
}

function RailShapeIcon({
  shape,
  selected,
}: {
  shape: RailShape;
  selected: boolean;
}) {
  const c = useColors();
  return (
    <Svg height={26} viewBox="-8 -8 116 116" width={26}>
      <RailArtwork
        highlightColor={selected ? c.dailyFace : undefined}
        railColor={selected ? c.white : undefined}
        shape={shape}
      />
    </Svg>
  );
}

function UtilityGlyph({
  color,
  kind,
}: {
  color: string;
  kind: 'uncertain' | 'empty' | 'erase';
}) {
  const styles = useStyles();
  if (kind === 'uncertain') {
    return <Text style={[styles.utilityMark, { color }]}>?</Text>;
  }

  const path =
    kind === 'empty'
      ? 'M6 6 L18 18 M18 6 L6 18'
      : 'M4 13 L12 5 H19 L21 7 V14 L17 18 H9 Z M10 18 L17 11';

  return (
    <Svg height={24} viewBox="0 0 24 24" width={24}>
      <Path
        d={path}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.8}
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
  const c = useColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? caption}
      onPress={onPress}
      style={styles.toolSlot}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={selected ? c.dailyEdge : c.settingsEdge}
          face={selected ? c.dailyFace : c.surface}
          pressed={pressed}
          radius={14}
          style={styles.toolFace}
        >
          <View style={styles.toolIcon}>{icon}</View>
          <Text
            numberOfLines={1}
            style={[styles.toolCaption, selected ? styles.toolCaptionSelected : undefined]}
          >
            {caption}
          </Text>
        </ChunkyFrame>
      )}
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
  const c = useColors();
  const styles = useStyles();
  const isHint = icon === 'hint';
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.toolSlot, disabled ? styles.disabled : undefined]}
    >
      {({ pressed }) => (
        <ChunkyFrame
          depth={5}
          edge={isHint ? '#C98A00' : c.settingsEdge}
          face={isHint ? c.trainGold : c.surface}
          pressed={pressed}
          radius={14}
          style={styles.actionFace}
        >
          <HudIcon name={icon} size={18} />
          <Text numberOfLines={1} style={styles.actionText}>
            {label}
          </Text>
        </ChunkyFrame>
      )}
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
  railShape,
  selectedTool,
}: {
  canRedo: boolean;
  canUndo: boolean;
  language: AppLanguage;
  onAction: (action: GameAction) => void;
  onHint: () => void;
  railShape: RailShape;
  selectedTool: GameTool;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <ChunkyFrame
      depth={7}
      edge={c.settingsEdge}
      face={c.settingsFace}
      pressed={false}
      radius={20}
      style={styles.toolbox}
    >
      <View style={styles.toolRow}>
        <ToolButton
          accessibilityLabel={t(language, 'railToolAccessibility', {
            shape: t(language, SHAPE_LABEL_KEYS[railShape]),
          })}
          caption={t(language, 'railCaption')}
          icon={<RailShapeIcon selected={selectedTool === 'rail'} shape={railShape} />}
          onPress={() => onAction({ type: 'cycleRailShape' })}
          selected={selectedTool === 'rail'}
        />
        <ToolButton
          accessibilityLabel={t(language, 'uncertainToolAccessibility')}
          caption={t(language, 'uncertainCaption')}
          icon={
            <UtilityGlyph
              color={selectedTool === 'uncertain' ? c.white : c.campaignEdge}
              kind="uncertain"
            />
          }
          onPress={() => onAction({ type: 'selectTool', tool: 'uncertain' })}
          selected={selectedTool === 'uncertain'}
        />
        <ToolButton
          accessibilityLabel={t(language, 'emptyToolAccessibility')}
          caption={t(language, 'emptyCaption')}
          icon={
            <UtilityGlyph
              color={selectedTool === 'empty' ? c.white : c.text}
              kind="empty"
            />
          }
          onPress={() => onAction({ type: 'selectTool', tool: 'empty' })}
          selected={selectedTool === 'empty'}
        />
        <ToolButton
          accessibilityLabel={t(language, 'eraseToolAccessibility')}
          caption={t(language, 'eraseCaption')}
          icon={
            <UtilityGlyph
              color={selectedTool === 'erase' ? c.white : c.text}
              kind="erase"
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
    </ChunkyFrame>
  );
}

export function HintDialog({
  hint,
  language,
  note,
  onClose,
}: {
  hint: PuzzleHint | null;
  language: AppLanguage;
  /** Extra line under the explanation, such as what the hint costs. */
  note?: string;
  onClose: () => void;
}) {
  const styles = useStyles();
  const dialogStyles = useDialogStyles();
  return (
    <Modal
      accessibilityViewIsModal
      animationType="fade"
      onRequestClose={onClose}
      transparent
      visible={hint !== null}
    >
      <View style={dialogStyles.modalBackdrop}>
        <ChunkyCard style={dialogStyles.compactDialog}>
          <View style={dialogStyles.header}>
            <Medallion>
              <HudIcon name="hint" size={28} />
            </Medallion>
            <Text style={dialogStyles.eyebrow}>{t(language, 'hintHeading')}</Text>
            <Text style={dialogStyles.title}>{hint?.title}</Text>
          </View>
          <Text style={dialogStyles.text}>{hint?.explanation}</Text>
          {note ? <Text style={styles.dialogNote}>{note}</Text> : null}
          {hint?.position ? (
            <View style={styles.hintTarget}>
              <Text style={styles.hintTargetLabel}>{t(language, 'hintTarget')}</Text>
              <Text style={styles.hintTargetValue}>
                {t(language, 'hintPosition', {
                  row: hint.position.row + 1,
                  column: hint.position.column + 1,
                })}
              </Text>
            </View>
          ) : null}
          <GameButton
            accessibilityLabel={t(language, 'closeHint')}
            label={t(language, 'continue')}
            onPress={onClose}
          />
        </ChunkyCard>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  iconButtonFace: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpGlyph: {
    fontWeight: '900',
    textAlign: 'center',
  },
  toolbox: {
    gap: 8,
    padding: 8,
  },
  toolRow: {
    flexDirection: 'row',
    gap: 6,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 6,
  },
  toolSlot: {
    flex: 1,
  },
  toolFace: {
    alignItems: 'center',
    gap: 1,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 2,
    paddingVertical: 3,
  },
  toolIcon: {
    alignItems: 'center',
    height: 24,
    justifyContent: 'center',
    width: '100%',
  },
  toolCaption: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
  },
  toolCaptionSelected: {
    color: c.white,
  },
  utilityMark: {
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 24,
  },
  actionFace: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: 4,
  },
  actionText: {
    color: c.text,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.45,
  },
  dialogNote: {
    color: c.campaignEdge,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    textAlign: 'center',
  },
  hintTarget: {
    alignItems: 'center',
    backgroundColor: c.surface,
    borderColor: c.settingsEdge,
    borderRadius: 16,
    borderWidth: 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
  },
  hintTargetLabel: {
    color: c.text,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    opacity: 0.7,
  },
  hintTargetValue: {
    color: c.accentText,
    fontSize: 17,
    fontWeight: '900',
  },
}));
