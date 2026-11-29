import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, BottomBar, Button, Icon, Screen, TopBar } from '../../core/ui';
import { personalizationRepository } from '../../infrastructure/repositories/adminRepositories';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../../modules/auth/SessionContext';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LigasAcompanhadas'>;

/**
 * Ligas que o usuário acompanha (RF58). A preferência fica no servidor, então
 * vale em qualquer aparelho em que a pessoa entrar.
 */
export function LigasAcompanhadasScreen({ navigation }: Props) {
  const { t } = useI18n();
  const { user, updateUser } = useSession();
  const { data, loading, error, reload } = useAsync(() => matchRepository.leagues(), []);
  const [selecionadas, setSelecionadas] = useState<string[]>(user?.followedLeagueIds ?? []);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);

  const alternar = (id: string) => {
    setAviso(null);
    setSelecionadas((atual) =>
      atual.includes(id) ? atual.filter((item) => item !== id) : [...atual, id],
    );
  };

  const salvar = async () => {
    setSalvando(true);
    try {
      const { user: atualizado } = await personalizationRepository.setFollowedLeagues(
        selecionadas.length ? selecionadas : null,
      );
      updateUser(atualizado);
      navigation.goBack();
    } catch (caught) {
      setAviso({
        texto: caught instanceof ApiError ? caught.message : t('common.error'),
        erro: true,
      });
    } finally {
      setSalvando(false);
    }
  };

  const ligas = data?.leagues ?? [];

  return (
    <Screen
      header={<TopBar title={t('leagues.title')} back="arrow" onBack={() => navigation.goBack()} />}
      footer={
        <BottomBar>
          <Button
            label={salvando ? t('common.loading') : t('leagues.save')}
            disabled={salvando}
            onPress={salvando ? undefined : salvar}
          />
        </BottomBar>
      }
    >
      <Text style={styles.hint}>{t('leagues.hint')}</Text>
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={!loading && ligas.length === 0}
        emptyMessage={t('leagues.empty')}
      >
        <View style={styles.list}>
          <Linha
            rotulo={t('leagues.all')}
            marcada={selecionadas.length === 0}
            onPress={() => {
              setAviso(null);
              setSelecionadas([]);
            }}
          />
          {ligas.map((liga) => (
            <Linha
              key={liga.id}
              rotulo={liga.name}
              detalhe={`${liga.country} · ${liga.season}`}
              marcada={selecionadas.includes(liga.id)}
              onPress={() => alternar(liga.id)}
            />
          ))}
        </View>
      </AsyncBoundary>
      {aviso ? (
        <Text style={[styles.aviso, aviso.erro && styles.avisoErro]}>{aviso.texto}</Text>
      ) : null}
    </Screen>
  );
}

function Linha({
  rotulo,
  detalhe,
  marcada,
  onPress,
}: {
  rotulo: string;
  detalhe?: string;
  marcada: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: marcada }}
      style={[styles.row, marcada && styles.rowOn]}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{rotulo}</Text>
        {detalhe ? <Text style={styles.rowDetail}>{detalhe}</Text> : null}
      </View>
      <View style={[styles.check, marcada && styles.checkOn]}>
        {marcada ? <Icon name="check" size={14} color={colors.onAcc} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: colors.ink2, lineHeight: 19 },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.bd,
    backgroundColor: colors.sur2,
  },
  rowOn: { borderColor: colors.accLine, backgroundColor: colors.accBg },
  rowText: { flex: 1, paddingVertical: spacing.sm },
  rowLabel: { fontSize: 14, fontWeight: '600', color: colors.ink },
  rowDetail: { fontSize: 12, color: colors.ink3, marginTop: 2 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.bd2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accStrong, borderColor: colors.accStrong },
  aviso: { fontSize: 13, color: colors.ok },
  avisoErro: { color: colors.dan },
});
