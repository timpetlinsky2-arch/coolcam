import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { IconButton } from '@/components/IconButton';
import { GlassPanel } from '@/components/GlassPanel';
import { useSettings } from '@/hooks/useSettings';
import { setHapticsEnabled, haptic } from '@/utils/haptics';
import { colors, radius, spacing, type } from '@/theme';
import { RootStackParamList } from '@/navigation/RootNavigator';
import { AppSettings, PhotoQuality, ThemeMode, CameraFacing } from '@/types';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Settings'>;

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const { settings, updateSetting, resetSettings } = useSettings();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <IconButton onPress={() => navigation.goBack()} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.white} />
        </IconButton>
        <Text style={[type.title, { color: colors.textPrimary }]}>Settings</Text>
        <View style={{ width: 46 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
        <Section title="Appearance">
          <SegmentedRow<ThemeMode>
            label="Theme"
            value={settings.theme}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
              { value: 'system', label: 'System' },
            ]}
            onChange={(v) => updateSetting('theme', v)}
          />
        </Section>

        <Section title="Camera Defaults">
          <SegmentedRow<CameraFacing>
            label="Default camera"
            value={settings.defaultCamera}
            options={[
              { value: 'back', label: 'Back' },
              { value: 'front', label: 'Front' },
            ]}
            onChange={(v) => updateSetting('defaultCamera', v)}
          />
          <SegmentedRow<PhotoQuality>
            label="Photo quality"
            value={settings.photoQuality}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
              { value: 'max', label: 'Max' },
            ]}
            onChange={(v) => updateSetting('photoQuality', v)}
          />
          <SegmentedRow
            label="Timer"
            value={String(settings.timerSeconds)}
            options={[
              { value: '0', label: 'Off' },
              { value: '3', label: '3s' },
              { value: '5', label: '5s' },
              { value: '10', label: '10s' },
            ]}
            onChange={(v) => updateSetting('timerSeconds', Number(v) as AppSettings['timerSeconds'])}
          />
        </Section>

        <Section title="Behavior">
          <ToggleRow
            label="Haptic feedback"
            value={settings.hapticsEnabled}
            onChange={(v) => {
              updateSetting('hapticsEnabled', v);
              setHapticsEnabled(v);
            }}
          />
          <ToggleRow
            label="Save automatically"
            description="Save every photo to your device library, not just the app."
            value={settings.saveAutomatically}
            onChange={(v) => updateSetting('saveAutomatically', v)}
          />
          <ToggleRow
            label="Grid lines"
            value={settings.gridLinesEnabled}
            onChange={(v) => updateSetting('gridLinesEnabled', v)}
          />
          <ToggleRow
            label="Mirror selfie"
            description="Flip front-camera photos to match the preview."
            value={settings.mirrorSelfie}
            onChange={(v) => updateSetting('mirrorSelfie', v)}
          />
          <ToggleRow
            label="Tag location"
            description="Attach GPS coordinates to new photos."
            value={settings.tagLocation}
            onChange={(v) => updateSetting('tagLocation', v)}
          />
        </Section>

        <Pressable
          onPress={() => {
            haptic.warning();
            Alert.alert('Reset settings', 'Restore all settings to their defaults?', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: resetSettings },
            ]);
          }}
          style={styles.resetButton}
        >
          <Text style={[type.headline, { color: colors.danger }]}>Reset Settings</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={[type.caption, { color: colors.textTertiary, marginBottom: spacing.sm }]}>
        {title.toUpperCase()}
      </Text>
      <GlassPanel style={{ padding: spacing.md, gap: spacing.md }}>{children}</GlassPanel>
    </View>
  );
}

function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, marginRight: spacing.md }}>
        <Text style={[type.body, { color: colors.textPrimary }]}>{label}</Text>
        {description && (
          <Text style={[type.caption, { color: colors.textTertiary, marginTop: 2 }]}>{description}</Text>
        )}
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          haptic.selection();
          onChange(v);
        }}
        trackColor={{ true: colors.accentB, false: colors.bg3 }}
        thumbColor={colors.white}
      />
    </View>
  );
}

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <View>
      <Text style={[type.body, { color: colors.textPrimary, marginBottom: spacing.sm }]}>{label}</Text>
      <View style={styles.segmentRow}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                haptic.selection();
                onChange(opt.value);
              }}
              style={[styles.segment, active && styles.segmentActive]}
            >
              <Text style={[type.caption, { color: active ? colors.white : colors.textSecondary }]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segmentRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  segment: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.line,
  },
  segmentActive: { backgroundColor: colors.bg3, borderColor: colors.white },
  resetButton: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
});
