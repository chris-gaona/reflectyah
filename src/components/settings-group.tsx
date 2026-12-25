import { FontAwesome6 } from '@expo/vector-icons'
import { Children, Fragment, type ComponentProps, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'

import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'
import { FixedWidthIcon } from './fixed-width-icon'

type IconName = ComponentProps<typeof FontAwesome6>['name']

type SettingsGroupProps = {
  title?: string
  footer?: string
  children: ReactNode
}

// Every row icon sits in the same fixed box, so a wider glyph such as the cloud can't shift the row title.
function RowIcon({ name, color }: { name: IconName; color: string }) {
  return <FixedWidthIcon name={name} size={20} color={color} />
}

// A rounded card of rows with an optional heading above and a short explanation below.
// The explanation uses small, muted text so it reads as help, not as a row.
export function SettingsGroup({ title, footer, children }: SettingsGroupProps) {
  const colors = useThemeColors()
  const rows = Children.toArray(children)

  return (
    <View style={styles.group}>
      {title !== undefined ? (
        <Text
          accessibilityRole="header"
          style={[styles.groupTitle, { color: colors.textMuted }]}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 ? (
              <View
                style={[styles.separator, { backgroundColor: colors.border }]}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer !== undefined ? (
        <Text style={[styles.footer, { color: colors.textMuted }]}>
          {footer}
        </Text>
      ) : null}
    </View>
  )
}

type SettingsRowProps = {
  title: string
  icon: IconName
  // Shown on the right, such as the signed-in email or the app version.
  value?: string
  onPress?: () => void
  destructive?: boolean
  // Shows a spinner in place of the icon's row end and blocks taps while an action runs.
  busy?: boolean
  disabled?: boolean
  accessibilityHint?: string
}

// One row, at least 48 dp tall. With onPress it is a button; without it, it is plain text.
export function SettingsRow({
  title,
  icon,
  value,
  onPress,
  destructive = false,
  busy = false,
  disabled = false,
  accessibilityHint,
}: SettingsRowProps) {
  const colors = useThemeColors()
  const tint = destructive ? colors.dangerText : colors.text
  const isInteractive = onPress !== undefined
  const isDisabled = disabled || busy

  const content = (
    <>
      <RowIcon name={icon} color={tint} />
      <Text style={[styles.rowTitle, { color: tint }]}>{title}</Text>
      {value !== undefined ? (
        <Text style={[styles.rowValue, { color: colors.textMuted }]}>
          {value}
        </Text>
      ) : null}
      {busy ? <ActivityIndicator color={tint} /> : null}
    </>
  )

  if (!isInteractive) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={value !== undefined ? `${title}, ${value}` : title}
        style={styles.row}
      >
        {content}
      </View>
    )
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      // A disabled row looks disabled. A busy row stays at full strength, so its spinner is easy to see.
      style={({ pressed }) => [
        styles.row,
        { opacity: isDisabled && !busy ? 0.4 : pressed ? 0.6 : 1 },
      ]}
    >
      {content}
    </Pressable>
  )
}

type SettingsSwitchRowProps = {
  title: string
  icon: IconName
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
  accessibilityHint?: string
}

// A row with an on/off switch. The whole row is the tap target, not only the switch.
export function SettingsSwitchRow({
  title,
  icon,
  value,
  onValueChange,
  disabled = false,
  accessibilityHint,
}: SettingsSwitchRowProps) {
  const colors = useThemeColors()

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [
        styles.row,
        { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
      ]}
    >
      <RowIcon name={icon} color={colors.text} />
      <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
      {/* Not focusable on its own: the row above is the control. */}
      <View pointerEvents="none" importantForAccessibility="no">
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor={colors.surface}
          ios_backgroundColor={colors.border}
        />
      </View>
    </Pressable>
  )
}

type SettingsChoiceRowProps<T extends string | number> = {
  title: string
  icon: IconName
  options: readonly { value: T; label: string }[]
  selected: T
  onSelect: (value: T) => void
  accessibilityHint?: string
}

// A row with a few options shown as chips, such as 2, 5, 10 or 20 minutes. One is selected.
// Each chip is a radio button, at least 48 dp tall.
export function SettingsChoiceRow<T extends string | number>({
  title,
  icon,
  options,
  selected,
  onSelect,
  accessibilityHint,
}: SettingsChoiceRowProps<T>) {
  const colors = useThemeColors()

  return (
    <View style={choiceStyles.row}>
      <View style={choiceStyles.header}>
        <RowIcon name={icon} color={colors.text} />
        <Text style={[styles.rowTitle, { color: colors.text }]}>{title}</Text>
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        accessibilityHint={accessibilityHint}
        style={choiceStyles.options}
      >
        {options.map(option => {
          const isSelected = option.value === selected
          return (
            <Pressable
              key={String(option.value)}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: isSelected }}
              onPress={() => onSelect(option.value)}
              style={({ pressed }) => [
                choiceStyles.option,
                {
                  backgroundColor: isSelected
                    ? colors.accent
                    : colors.background,
                  borderColor: isSelected ? colors.accent : colors.border,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Text
                style={[
                  choiceStyles.optionText,
                  { color: isSelected ? colors.onAccent : colors.text },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const choiceStyles = StyleSheet.create({
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  option: {
    minHeight: 48,
    minWidth: 64,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 24,
  },
  optionText: {
    fontFamily: fontFamily.title,
    fontSize: 15,
  },
})

const styles = StyleSheet.create({
  group: {
    gap: 8,
  },
  groupTitle: {
    fontFamily: fontFamily.title,
    fontSize: 14,
    paddingHorizontal: 4,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    overflow: 'hidden',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    // Starts where the row title starts: 16 padding + 25 icon box (20 × 1.25) + 12 gap.
    marginLeft: 53,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowTitle: {
    flex: 1,
    fontFamily: fontFamily.body,
    fontSize: 16,
  },
  rowValue: {
    flexShrink: 1,
    fontFamily: fontFamily.body,
    fontSize: 15,
    textAlign: 'right',
  },
  footer: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
  },
})
