import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions, type TextInputProps, type TextProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { type, wrap } from './typography';

export const color = {
  ink: '#122E28', accent: '#086454', muted: '#52675E', soft: '#E1F1E8',
  bg: '#F6F8F3', white: '#FFFFFF', line: '#DCE7DE', amber: '#8A500C',
  amberBg: '#FFF1D9', danger: '#A52B36', dangerBg: '#FBEAEC',
};

const icons = {
  bike: require('@/assets/citizen/bike.png'),
  map: require('@/assets/citizen/map.png'),
  ticket: require('@/assets/citizen/ticket.png'),
  user: require('@/assets/citizen/user.png'),
  scan: require('@/assets/citizen/scan.png'),
  search: require('@/assets/citizen/search.png'),
  pin: require('@/assets/citizen/pin.png'),
  target: require('@/assets/citizen/target.png'),
  clock: require('@/assets/citizen/clock.png'),
  check: require('@/assets/citizen/check.png'),
  bolt: require('@/assets/citizen/bolt.png'),
  wallet: require('@/assets/citizen/wallet.png'),
  help: require('@/assets/citizen/help.png'),
  lock: require('@/assets/citizen/lock.png'),
};

export type IconName = keyof typeof icons | 'arrow';

export function Icon({ name, size = 22, tint = color.accent }: { name: IconName; size?: number; tint?: string }) {
  if (name === 'arrow') {
    return (
      <View pointerEvents="none" accessible={false} style={[styles.chevronSlot, { width: size, height: size }]}>
        <View style={[styles.chevron, { borderColor: tint }]} />
      </View>
    );
  }
  return <Image source={icons[name]} tintColor={tint} style={{ width: size, height: size }} contentFit="contain" />;
}

export function Copy({ style, ...props }: TextProps) {
  return <Text textBreakStrategy="highQuality" lineBreakStrategyIOS="hangul-word" {...props} style={[wrap, style]} />;
}

export function TextLine({ children, kind = 'body' }: { children: ReactNode; kind?: 'title' | 'heading' | 'body' | 'muted' | 'amount' | 'danger' }) {
  return <Copy accessibilityRole={kind === 'title' || kind === 'heading' ? 'header' : undefined} style={[styles.text, styles[kind]]}>{children}</Copy>;
}

export function Page({ title, subtitle, children, tab = false, standalone = false, footer }: { title: string; subtitle?: string; children?: ReactNode; tab?: boolean; standalone?: boolean; footer?: ReactNode }) {
  return (
    <SafeAreaView style={styles.page} edges={standalone ? ['top', 'left', 'right', 'bottom'] : tab ? ['top', 'left', 'right'] : ['left', 'right', 'bottom']}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <TextLine kind="title">{title}</TextLine>
          {subtitle ? <TextLine kind="muted">{subtitle}</TextLine> : null}
        </View>
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Button({ title, onPress, icon, secondary = false, danger = false, disabled = false, busy = false }: {
  title: string; onPress: () => void; icon?: IconName; secondary?: boolean; danger?: boolean; disabled?: boolean; busy?: boolean;
}) {
  const tint = secondary ? color.accent : color.white;
  return (
    <TouchableOpacity activeOpacity={0.77} accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy} onPress={onPress}
      style={[styles.button, danger && styles.dangerButton, secondary && styles.secondary, (disabled || busy) && styles.disabled]}>
      {busy ? <ActivityIndicator color={tint} /> : icon ? <Icon name={icon} tint={tint} /> : null}
      <Copy numberOfLines={1} ellipsizeMode="clip" maxFontSizeMultiplier={1.2} style={[styles.buttonLabel, { color: tint }]}>{title}</Copy>
    </TouchableOpacity>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.fieldGroup}>
      <Copy style={styles.fieldLabel}>{label}</Copy>
      <TextInput accessibilityLabel={label} placeholderTextColor="#62756C" selectionColor={color.accent} {...props} style={[styles.field, props.multiline && styles.multiline, props.style]} />
    </View>
  );
}

export function Chip({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'red' | 'plain' }) {
  return <View style={[styles.chip, tone === 'amber' && { backgroundColor: color.amberBg }, tone === 'red' && { backgroundColor: color.dangerBg }, tone === 'plain' && { backgroundColor: color.bg }]}><Copy style={[styles.chipText, tone === 'amber' && { color: color.amber }, tone === 'red' && { color: color.danger }]}>{children}</Copy></View>;
}

export function InfoRow({ label, value }: { label: string; value: string }) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 350 || fontScale >= 1.25;
  return <View style={[styles.infoRow, stacked && styles.infoStack]}><Copy style={styles.infoLabel}>{label}</Copy><Copy style={[styles.infoValue, stacked && styles.infoStackValue]}>{value}</Copy></View>;
}

export function MenuRow({ title, detail, value, icon, leading, onPress, variant = 'list' }: {
  title: string;
  detail?: string;
  value?: string;
  icon?: IconName;
  leading?: ReactNode;
  onPress: () => void;
  variant?: 'card' | 'list';
}) {
  const list = variant === 'list';
  return (
    <TouchableOpacity activeOpacity={0.77} accessibilityRole="button" onPress={onPress} style={[styles.menu, list && styles.menuList]}>
      {leading ? (
        <View style={styles.menuLeading}>{leading}</View>
      ) : icon ? (
        <View style={[styles.menuIcon, list && styles.menuListIcon]}><Icon name={icon} size={20} tint={list ? color.muted : color.accent} /></View>
      ) : null}
      <View style={styles.menuCopy}>
        <Copy style={[styles.menuTitle, list && styles.menuListTitle]}>{title}</Copy>
        {detail ? <Copy style={styles.muted}>{detail}</Copy> : null}
      </View>
      {value ? <Copy style={styles.menuValue}>{value}</Copy> : null}
      <View pointerEvents="none" accessible={false} style={styles.menuArrow}>
        <Icon name="arrow" size={16} tint={color.muted} />
      </View>
    </TouchableOpacity>
  );
}

export function Empty({ title, description }: { title: string; description: string }) {
  return <Card><TextLine kind="heading">{title}</TextLine><TextLine kind="muted">{description}</TextLine></Card>;
}

export function HomeButton() {
  return <Button title="지도 홈" onPress={() => router.dismissTo('/')} />;
}

export const won = (value: number) => value.toLocaleString('ko-KR') + '원';

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 20, paddingBottom: 28, gap: 14 },
  intro: { gap: 5, marginBottom: 4 },
  footer: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 16, gap: 9, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  text: { color: color.ink },
  title: { ...type.title },
  heading: { ...type.heading },
  body: { ...type.body },
  muted: { ...type.caption, color: color.muted },
  amount: { ...type.amount },
  danger: { ...type.label, color: color.danger },
  button: { minHeight: 53, paddingHorizontal: 18, paddingVertical: 13, borderRadius: 12, backgroundColor: color.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  buttonLabel: { ...type.action, textAlign: 'center', flexShrink: 1, minWidth: 0 },
  secondary: { backgroundColor: color.white, borderWidth: 1, borderColor: color.line },
  dangerButton: { backgroundColor: color.danger },
  disabled: { opacity: 0.48 },
  card: { paddingVertical: 12, gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  fieldGroup: { gap: 6 },
  fieldLabel: { ...type.label, color: color.ink },
  field: { minHeight: 51, borderWidth: 1, borderColor: color.line, borderRadius: 13, backgroundColor: color.white, paddingHorizontal: 14, paddingVertical: 11, ...type.body, color: color.ink },
  multiline: { minHeight: 104, textAlignVertical: 'top' },
  chip: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: color.soft },
  chipText: { ...type.label, color: color.accent, fontSize: 12, lineHeight: 18 },
  infoRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, justifyContent: 'space-between', paddingVertical: 5 },
  infoLabel: { ...type.caption, color: color.muted, fontSize: 14, lineHeight: 21, flexShrink: 1 },
  infoStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  infoStackValue: { textAlign: 'left' },
  infoValue: { ...type.label, color: color.ink, textAlign: 'right', flexShrink: 1, minWidth: 0 },
  menu: { backgroundColor: color.white, borderRadius: 17, borderColor: color.line, borderWidth: 1, minHeight: 58, padding: 11, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuList: { minHeight: 54, paddingHorizontal: 0, paddingVertical: 10, gap: 10, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, backgroundColor: 'transparent' },
  menuIcon: { width: 38, height: 38, flexShrink: 0, borderRadius: 13, backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center' },
  menuLeading: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  menuListIcon: { width: 26, height: 26, backgroundColor: 'transparent' },
  menuListTitle: { ...type.body },
  menuValue: { ...type.label, color: color.ink, maxWidth: '42%', flexShrink: 1, textAlign: 'right' },
  menuCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, gap: 2 },
  menuArrow: { width: 22, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  chevronSlot: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  chevron: { width: 8, height: 8, borderTopWidth: 2, borderRightWidth: 2, transform: [{ rotate: '45deg' }] },
  menuTitle: { ...type.action, color: color.ink },
});
