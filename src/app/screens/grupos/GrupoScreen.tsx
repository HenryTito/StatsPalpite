import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../../core/api/ApiError';
import type { GroupDetail } from '../../../core/api/complementares';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, Button, Screen, SectionTitle, Surface, TopBar } from '../../../core/ui';
import { groupRepository } from '../../../infrastructure/repositories/complementaresRepositories';
import { useSession } from '../../../modules/auth/SessionContext';
import { formatarCodigo } from '../../../modules/grupos/codigo';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Grupo'>;

/** Desarma o "sair" se o segundo toque não vier. */
const DESARMAR_MS = 5000;

/** Detalhe do grupo (RF23): convite (só o dono) e ranking isolado. */
export function GrupoScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const { user } = useSession();
  const grupoId = route.params.grupoId;
  const detalhe = useAsync(() => groupRepository.detail(grupoId), [grupoId]);
  const [grupo, setGrupo] = useState<GroupDetail | null>(null);
  const [armado, setArmado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (detalhe.data) setGrupo(detalhe.data);
  }, [detalhe.data]);

  useEffect(() => {
    if (!armado) return undefined;
    const timer = setTimeout(() => setArmado(false), DESARMAR_MS);
    return () => clearTimeout(timer);
  }, [armado]);

  const compartilhar = () => {
    if (!grupo?.inviteCode) return;
    Share.share({
      message: t('groups.shareMessage', {
        name: grupo.name,
        code: formatarCodigo(grupo.inviteCode),
      }),
    }).catch(() => undefined);
  };

  const trocarCodigo = async () => {
    if (!grupo) return;
    try {
      const { inviteCode } = await groupRepository.regenerateCode(grupo.id);
      setGrupo({ ...grupo, inviteCode });
    } catch (caught) {
      setErro(caught instanceof ApiError ? caught.message : t('common.error'));
    }
  };

  const sair = async () => {
    if (!armado) {
      setArmado(true);
      return;
    }
    try {
      await groupRepository.leave(grupoId);
      navigation.goBack();
    } catch (caught) {
      setErro(caught instanceof ApiError ? caught.message : t('common.error'));
    }
  };

  return (
    <Screen
      header={
        <TopBar
          title={grupo?.name ?? t('groups.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
        />
      }
      contentStyle={styles.content}
    >
      <AsyncBoundary
        loading={detalhe.loading && !grupo}
        error={grupo ? null : detalhe.error}
        hasData={grupo !== null}
        onRetry={detalhe.reload}
      >
        {grupo ? (
          <>
            {grupo.inviteCode ? (
              <Surface style={styles.invite}>
                <Text style={styles.inviteLabel}>{t('groups.inviteTitle')}</Text>
                <Text style={styles.code} selectable>
                  {formatarCodigo(grupo.inviteCode)}
                </Text>
                <Text style={styles.muted}>{t('groups.inviteHint')}</Text>
                <View style={styles.inviteActions}>
                  <Button
                    label={t('groups.share')}
                    height={40}
                    style={styles.flex}
                    onPress={compartilhar}
                  />
                  <Button
                    label={t('groups.regenerate')}
                    variant="secondary"
                    height={40}
                    style={styles.flex}
                    onPress={trocarCodigo}
                  />
                </View>
              </Surface>
            ) : null}

            <SectionTitle>{t('groups.rankingTitle')}</SectionTitle>
            <Text style={styles.muted}>{t('groups.rankingHint')}</Text>
            {grupo.ranking.map((linha) => {
              const eu = linha.user.id === user?.id;
              return (
                <Pressable
                  key={linha.user.id}
                  onPress={
                    eu
                      ? undefined
                      : () => navigation.navigate('PerfilUsuario', { usuarioId: linha.user.id })
                  }
                  accessibilityRole={eu ? undefined : 'link'}
                  style={[styles.rankRow, eu && styles.me]}
                >
                  <Text style={styles.position}>{linha.position}º</Text>
                  <View style={styles.flex}>
                    <Text style={styles.username}>
                      {linha.user.username}
                      {eu ? ` (${t('groups.you')})` : ''}
                    </Text>
                    <Text style={styles.muted}>{t('groups.hits', { count: linha.hits })}</Text>
                  </View>
                  <Text style={styles.points}>{t('groups.points', { value: linha.points })}</Text>
                </Pressable>
              );
            })}

            <Button
              label={armado ? t('groups.leaveConfirm') : t('groups.leave')}
              variant={armado ? 'danger' : 'secondary'}
              onPress={sair}
              style={styles.leave}
            />
            {erro ? <Text style={styles.erro}>{erro}</Text> : null}
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xxxl },
  invite: { gap: spacing.sm, alignItems: 'center' },
  inviteLabel: { fontSize: 12, color: colors.ink3, textTransform: 'uppercase' },
  code: { fontSize: 30, fontWeight: '700', color: colors.acc, letterSpacing: 3 },
  inviteActions: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch' },
  flex: { flex: 1 },
  muted: { fontSize: 12, color: colors.ink3 },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.bd,
  },
  me: { borderColor: colors.acc },
  position: { width: 32, fontSize: 16, fontWeight: '700', color: colors.ink },
  username: { fontSize: 14, fontWeight: '600', color: colors.ink },
  points: { fontSize: 14, fontWeight: '700', color: colors.acc },
  leave: { marginTop: spacing.lg },
  erro: { fontSize: 13, color: colors.dan },
});
