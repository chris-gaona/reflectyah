import { Host, Picker } from '@expo/ui'
import { Platform, StyleSheet, Text, View } from 'react-native'

import { brand } from '../theme/colors'
import { fontFamily } from '../theme/typography'
import { useThemeColors } from '../theme/use-theme-colors'

export type PickerOption = {
  // Month number or year. Must be above NOT_SET.
  value: number
  label: string
}

// The native picker needs a real value, so "not set" is a sentinel. Every real option is above zero.
const NOT_SET = 0

type OptionPickerProps = {
  // Visible label above the picker, also what screen readers announce.
  label: string
  // The chosen value, or null for not set.
  value: number | null
  options: PickerOption[]
  onChange: (value: number | null) => void
}

// A native picker over a predefined list. It opens the platform menu on every platform. The iOS wheel is not used, because it fights the form's scroll.
// It sits in a Host so it sizes to its content. Its options start with "Not set", which clears the field.
export function OptionPicker({
  label,
  value,
  options,
  onChange,
}: OptionPickerProps) {
  const colors = useThemeColors()

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      {/* On iOS the seed colour is the SwiftUI tint, so the text colour replaces the system blue. On Android the seed generates the whole Material palette, so it uses the brand navy to keep the containers navy. */}
      <Host
        matchContents={{ vertical: true }}
        seedColor={Platform.OS === 'ios' ? colors.text : brand.navy}
        style={styles.host}
      >
        <Picker
          accessibilityLabel={label}
          appearance="menu"
          selectedValue={value ?? NOT_SET}
          onValueChange={next => {
            onChange(next === NOT_SET ? null : next)
          }}
        >
          <Picker.Item label="Not set" value={NOT_SET} />
          {options.map(option => (
            <Picker.Item
              key={option.value}
              label={option.label}
              value={option.value}
            />
          ))}
        </Picker>
      </Host>
    </View>
  )
}

const styles = StyleSheet.create({
  field: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 15,
  },
  host: {
    width: '100%',
  },
})
