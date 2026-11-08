import { useI18n } from '../../../core/i18n';
import { Button } from '../../../core/ui';

/** Botão seguir/seguindo (RF13), compacto para listas. */
export function FollowButton({
  following,
  busy,
  onPress,
  compact = false,
}: {
  following: boolean;
  busy?: boolean;
  onPress: () => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Button
      label={following ? t('social.following') : t('social.follow')}
      variant={following ? 'secondary' : 'primary'}
      height={compact ? 34 : 44}
      disabled={busy}
      onPress={onPress}
      style={compact ? { minWidth: 96 } : undefined}
    />
  );
}
