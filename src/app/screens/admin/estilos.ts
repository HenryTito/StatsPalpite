import { StyleSheet } from 'react-native';

import { colors, radius, spacing } from '../../../core/theme';

/** Estilos compartilhados pelas seções do painel. */
export const adminStyles = StyleSheet.create({
  hint: { fontSize: 13, color: colors.ink2, lineHeight: 19 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.bd,
    backgroundColor: colors.sur2,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  rowDetail: { fontSize: 12, color: colors.ink3 },
  muted: { fontSize: 13, color: colors.ink3 },
  error: { fontSize: 13, color: colors.dan },
  success: { fontSize: 13, color: colors.ok },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    color: colors.ink,
    backgroundColor: colors.sur2,
    fontSize: 14,
  },
});
