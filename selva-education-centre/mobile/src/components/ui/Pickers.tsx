import React, { useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { radii, spacing, typography } from '../../theme/tokens';
import { AppIcon } from '../icons/NavIcons';

export interface DropdownOption {
  value: string;
  label: string;
  subtitle?: string;
}

/**
 * Theme-adaptive dropdown selector modal for grades, subjects, days, and teachers.
 * Pure JS + React Native Modal so it works reliably on Android, iOS, and Expo Go.
 */
export const SelectDropdown: React.FC<{
  label: string;
  placeholder?: string;
  value: string;
  options: DropdownOption[];
  disabled?: boolean;
  onSelect: (value: string) => void;
}> = ({ label, placeholder = 'Select...', value, options, disabled = false, onSelect }) => {
  const { palette } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <View style={styles.field}>
      <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4, fontWeight: '600' }]}>
        {label}
      </Text>
      <Pressable
        onPress={() => !disabled && options.length > 0 && setOpen(true)}
        style={[
          styles.box,
          {
            backgroundColor: palette.surface,
            borderColor: open ? palette.accent : palette.borderStrong,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <Text
            style={[
              typography.bodyMedium,
              { color: selected ? palette.textPrimary : palette.textSecondary },
            ]}
            numberOfLines={1}
          >
            {selected ? selected.label : placeholder}
          </Text>
          {selected?.subtitle ? (
            <Text style={[typography.caption, { color: palette.textSecondary }]} numberOfLines={1}>
              {selected.subtitle}
            </Text>
          ) : null}
        </View>
        <Text style={{ color: palette.textSecondary, fontSize: 12, marginLeft: 8 }}>▾</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHeader}>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>{label}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={[typography.caption, { color: palette.accent, fontWeight: '700' }]}>Close</Text>
              </Pressable>
            </View>
            <FlatList
              data={options}
              keyExtractor={(item) => item.value}
              style={{ maxHeight: 320 }}
              renderItem={({ item }) => {
                const active = item.value === value;
                return (
                  <Pressable
                    onPress={() => {
                      onSelect(item.value);
                      setOpen(false);
                    }}
                    style={[
                      styles.optionRow,
                      {
                        backgroundColor: active ? palette.accentSoft : 'transparent',
                        borderBottomColor: palette.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          typography.bodyMedium,
                          { color: active ? palette.accent : palette.textPrimary, fontWeight: active ? '700' : '500' },
                        ]}
                      >
                        {item.label}
                      </Text>
                      {item.subtitle ? (
                        <Text style={[typography.caption, { color: palette.textSecondary }]}>{item.subtitle}</Text>
                      ) : null}
                    </View>
                    {active ? <AppIcon name="check-circle" size={18} color={palette.accent} /> : null}
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

function formatDisplay12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

/**
 * Pure time-only picker box (HH:MM, NO date field).
 * Stores canonical 24-hour "HH:MM" for the backend API and displays a friendly 12-hour label.
 */
export const TimePickerBox: React.FC<{
  label: string;
  value: string;
  onChange: (hhmm: string) => void;
}> = ({ label, value, onChange }) => {
  const { palette } = useTheme();
  const [open, setOpen] = useState(false);
  const [tempHour, setTempHour] = useState(() => value.split(':')[0] || '09');
  const [tempMin, setTempMin] = useState(() => value.split(':')[1] || '00');

  const openModal = () => {
    const [h, m] = value.split(':');
    setTempHour(HOURS.includes(h) ? h : '09');
    setTempMin(MINUTES.includes(m) ? m : '00');
    setOpen(true);
  };

  const confirm = () => {
    onChange(`${tempHour}:${tempMin}`);
    setOpen(false);
  };

  return (
    <View style={[styles.field, { flex: 1 }]}>
      <Text style={[typography.caption, { color: palette.textSecondary, marginBottom: 4, fontWeight: '600' }]}>
        {label}
      </Text>
      <Pressable
        onPress={openModal}
        style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
      >
        <AppIcon name="clock" size={16} color={palette.accent} />
        <Text style={[typography.bodyMedium, { color: palette.textPrimary, marginLeft: 8, flex: 1 }]}>
          {formatDisplay12h(value)}
        </Text>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHeader}>
              <Text style={[typography.h3, { color: palette.textPrimary }]}>{label}</Text>
              <Text style={[typography.bodyMedium, { color: palette.accent, fontWeight: '700' }]}>
                {formatDisplay12h(`${tempHour}:${tempMin}`)}
              </Text>
            </View>

            <View style={styles.pickerColumns}>
              <View style={styles.colWrap}>
                <Text style={[typography.caption, { color: palette.textSecondary, textAlign: 'center', marginBottom: 6 }]}>
                  Hour (24h)
                </Text>
                <ScrollView style={styles.colScroll} showsVerticalScrollIndicator={false}>
                  {HOURS.map((h) => {
                    const active = h === tempHour;
                    return (
                      <Pressable
                        key={h}
                        onPress={() => setTempHour(h)}
                        style={[styles.timeCell, { backgroundColor: active ? palette.accent : 'transparent' }]}
                      >
                        <Text
                          style={[
                            typography.bodyMedium,
                            { color: active ? palette.accentText : palette.textPrimary, fontWeight: active ? '800' : '500' },
                          ]}
                        >
                          {h}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <View style={styles.colWrap}>
                <Text style={[typography.caption, { color: palette.textSecondary, textAlign: 'center', marginBottom: 6 }]}>
                  Minute
                </Text>
                <ScrollView style={styles.colScroll} showsVerticalScrollIndicator={false}>
                  {MINUTES.map((m) => {
                    const active = m === tempMin;
                    return (
                      <Pressable
                        key={m}
                        onPress={() => setTempMin(m)}
                        style={[styles.timeCell, { backgroundColor: active ? palette.accent : 'transparent' }]}
                      >
                        <Text
                          style={[
                            typography.bodyMedium,
                            { color: active ? palette.accentText : palette.textPrimary, fontWeight: active ? '800' : '500' },
                          ]}
                        >
                          {m}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>

            <View style={styles.footerBtns}>
              <Pressable
                onPress={() => setOpen(false)}
                style={[styles.actionBtn, { borderColor: palette.borderStrong, borderWidth: 1 }]}
              >
                <Text style={[typography.bodyMedium, { color: palette.textPrimary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={confirm}
                style={[styles.actionBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[typography.bodyMedium, { color: palette.accentText, fontWeight: '700' }]}>Done</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  field: { marginBottom: spacing.sm },
  box: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1.2,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  sheet: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    maxHeight: '80%',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  optionRow: {
    paddingVertical: 12,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pickerColumns: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  colWrap: { flex: 1 },
  colScroll: {
    maxHeight: 220,
    borderRadius: radii.md,
  },
  timeCell: {
    paddingVertical: 10,
    borderRadius: radii.sm,
    alignItems: 'center',
  },
  footerBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  actionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
