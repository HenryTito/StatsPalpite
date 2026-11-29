import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { adminStyles } from './admin/estilos';
import { ApiError } from '../../core/api/ApiError';
import type { AdminField, AdminRecord, AdminResourceSchema } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Chip,
  DateField,
  FieldLabel,
  Switch,
  TopBar,
  Screen,
} from '../../core/ui';
import { adminRepository } from '../../infrastructure/repositories/adminRepositories';
import {
  fromFormValues,
  serverErrors,
  toFormValues,
  type FormErrors,
  type FormValues,
} from '../../modules/admin/formulario';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'AdminRegistro'>;

/**
 * Formulário genérico de cadastro (B087). Os campos, tipos e restrições vêm
 * do backend, que os lê do model: nenhum formulário é escrito à mão.
 */
export function AdminRegistroScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const { resource, label, id } = route.params;
  const [schema, setSchema] = useState<AdminResourceSchema | null>(null);
  const [valores, setValores] = useState<FormValues>({});
  const [original, setOriginal] = useState<FormValues | null>(null);
  const [erros, setErros] = useState<FormErrors>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<ApiError | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const descricao = await adminRepository.schema(resource);
        const registro: AdminRecord | null = id ? await adminRepository.get(resource, id) : null;
        if (!ativo) return;
        const iniciais = toFormValues(registro, descricao.fields);
        setSchema(descricao);
        setValores(iniciais);
        setOriginal(registro ? iniciais : null);
      } catch (caught) {
        if (ativo) setErroCarga(caught instanceof ApiError ? caught : ApiError.offline());
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [resource, id]);

  // O pedido de confirmação de apagar se desfaz sozinho, como no cancelamento.
  useEffect(() => {
    if (!confirmarApagar) return undefined;
    const timer = setTimeout(() => setConfirmarApagar(false), 6000);
    return () => clearTimeout(timer);
  }, [confirmarApagar]);

  const mudar = (campo: string, valor: string) => {
    setValores((atual) => ({ ...atual, [campo]: valor }));
    setErros((atual) => {
      const { [campo]: _removido, ...resto } = atual;
      return resto;
    });
    setErroGeral(null);
  };

  const salvar = async () => {
    if (!schema) return;
    const { payload, errors } = fromFormValues(valores, schema.fields, original);
    if (Object.keys(errors).length) {
      setErros(
        Object.fromEntries(
          Object.entries(errors).map(([campo, chave]) => [campo, t(`admin.form.errors.${chave}`)]),
        ),
      );
      return;
    }
    if (original && Object.keys(payload).length === 0) {
      setErroGeral(t('admin.form.noChanges'));
      return;
    }
    setSalvando(true);
    try {
      if (id) await adminRepository.update(resource, id, payload);
      else await adminRepository.create(resource, payload);
      navigation.goBack();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setErros(serverErrors(caught.details));
        setErroGeral(caught.message);
      } else setErroGeral(t('common.error'));
    } finally {
      setSalvando(false);
    }
  };

  const apagar = async () => {
    if (!id) return;
    if (!confirmarApagar) {
      setConfirmarApagar(true);
      return;
    }
    setSalvando(true);
    try {
      await adminRepository.remove(resource, id);
      navigation.goBack();
    } catch (caught) {
      setErroGeral(caught instanceof ApiError ? caught.message : t('common.error'));
      setConfirmarApagar(false);
    } finally {
      setSalvando(false);
    }
  };

  const titulo = id ? t('admin.form.editTitle', { label }) : t('admin.form.newTitle', { label });

  return (
    <Screen
      header={<TopBar title={titulo} back="close" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
      footer={
        schema ? (
          <BottomBar row={Boolean(id)}>
            {id ? (
              <Button
                label={confirmarApagar ? t('admin.form.deleteConfirm') : t('admin.form.delete')}
                variant="danger"
                disabled={salvando}
                onPress={salvando ? undefined : apagar}
                style={styles.action}
              />
            ) : null}
            <Button
              label={salvando ? t('common.loading') : t('admin.form.save')}
              disabled={salvando}
              onPress={salvando ? undefined : salvar}
              style={id ? styles.action : undefined}
            />
          </BottomBar>
        ) : undefined
      }
    >
      <AsyncBoundary loading={carregando} error={erroCarga} hasData={schema !== null}>
        {schema?.fields.map((campo) => (
          <CampoFormulario
            key={campo.name}
            campo={campo}
            valor={valores[campo.name] ?? ''}
            erro={erros[campo.name]}
            onChange={(valor) => mudar(campo.name, valor)}
          />
        ))}
        {erroGeral ? <Text style={adminStyles.error}>{erroGeral}</Text> : null}
      </AsyncBoundary>
    </Screen>
  );
}

function CampoFormulario({
  campo,
  valor,
  erro,
  onChange,
}: {
  campo: AdminField;
  valor: string;
  erro?: string;
  onChange: (valor: string) => void;
}) {
  const { t } = useI18n();
  const rotulo = t(`admin.fields.${campo.name}`, { defaultValue: campo.name });

  let controle;
  if (campo.type === 'enum') {
    controle = (
      <View style={styles.chips}>
        {(campo.values ?? []).map((opcao) => (
          <Chip
            key={opcao}
            label={t(`advancedFilters.statuses.${opcao}`, { defaultValue: opcao })}
            selected={valor === opcao}
            onPress={() => onChange(opcao)}
          />
        ))}
      </View>
    );
  } else if (campo.type === 'boolean') {
    controle = (
      <Switch
        value={valor === 'true'}
        onValueChange={(ligado) => onChange(ligado ? 'true' : 'false')}
        accessibilityLabel={rotulo}
      />
    );
  } else if (campo.type === 'date') {
    controle = (
      <DateField
        value={valor || null}
        onChange={(data) => onChange(data ?? '')}
        placeholder="AAAA-MM-DD"
        accessibilityLabel={rotulo}
      />
    );
  } else if (campo.type === 'uuid' && campo.reference) {
    controle = <SeletorReferencia referencia={campo.reference} valor={valor} onChange={onChange} />;
  } else {
    controle = (
      <TextInput
        style={[adminStyles.input, erro ? styles.inputErro : null]}
        value={valor}
        onChangeText={onChange}
        placeholder={campo.type === 'datetime' ? t('admin.form.datetimeHint') : undefined}
        placeholderTextColor={colors.ink3}
        keyboardType={campo.type === 'integer' || campo.type === 'decimal' ? 'numeric' : 'default'}
        maxLength={campo.maxLength}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={rotulo}
      />
    );
  }

  return (
    <View style={styles.field}>
      <FieldLabel>{campo.required ? `${rotulo} · ${t('admin.form.required')}` : rotulo}</FieldLabel>
      {controle}
      {erro ? <Text style={adminStyles.error}>{erro}</Text> : null}
    </View>
  );
}

/** Escolhe um registro de outro cadastro (ex.: a liga de um time). */
function SeletorReferencia({
  referencia,
  valor,
  onChange,
}: {
  referencia: string;
  valor: string;
  onChange: (valor: string) => void;
}) {
  const { t } = useI18n();
  const [titulo, setTitulo] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [opcoes, setOpcoes] = useState<AdminRecord[]>([]);

  useEffect(() => {
    if (!valor) {
      setTitulo(null);
      return;
    }
    adminRepository
      .get(referencia, valor)
      .then((registro) => setTitulo(registro._title))
      .catch(() => setTitulo(valor));
  }, [referencia, valor]);

  useEffect(() => {
    if (!aberto) return undefined;
    const timer = setTimeout(() => {
      adminRepository
        .list(referencia, { q: busca.trim() || undefined, pageSize: 20 })
        .then((pagina) => setOpcoes(pagina.items))
        .catch(() => setOpcoes([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [aberto, busca, referencia]);

  return (
    <View style={styles.reference}>
      <View style={styles.referenceRow}>
        <Text style={[styles.referenceValue, !titulo && styles.referenceEmpty]} numberOfLines={1}>
          {titulo ?? '—'}
        </Text>
        <Pressable
          onPress={() => setAberto((atual) => !atual)}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.link}>{t('admin.form.choose')}</Text>
        </Pressable>
        {valor ? (
          <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{t('admin.form.clear')}</Text>
          </Pressable>
        ) : null}
      </View>
      {aberto ? (
        <View style={styles.options}>
          <TextInput
            style={adminStyles.input}
            value={busca}
            onChangeText={setBusca}
            placeholder={t('admin.form.searchReference', { label: referencia })}
            placeholderTextColor={colors.ink3}
            autoCorrect={false}
          />
          {opcoes.map((opcao) => (
            <Pressable
              key={opcao.id}
              onPress={() => {
                onChange(opcao.id);
                setTitulo(opcao._title);
                setAberto(false);
              }}
              style={styles.option}
            >
              <Text style={styles.optionText} numberOfLines={1}>
                {opcao._title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xxxl },
  action: { flex: 1 },
  field: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  inputErro: { borderColor: colors.dan },
  reference: {
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: radius.lg,
    backgroundColor: colors.sur2,
    padding: spacing.md,
    gap: spacing.sm,
  },
  referenceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  referenceValue: { flex: 1, fontSize: 14, color: colors.ink },
  referenceEmpty: { color: colors.ink3 },
  link: { fontSize: 13, fontWeight: '600', color: colors.acc },
  options: { gap: spacing.xs },
  option: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.bd },
  optionText: { fontSize: 14, color: colors.ink },
});
