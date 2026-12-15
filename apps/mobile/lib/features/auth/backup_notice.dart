import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme.dart';
import '../../core/providers.dart';
import 'backup_copy.dart';
import 'backup_prompt.dart';
import 'sign_in_sheet.dart';

/// A quiet row at the top of the Binder tab for signed-out customers who own
/// at least one card: their binder lives only on this device. Tapping opens
/// the sign-in sheet. Renders nothing once signed in.
class BackupNotice extends ConsumerWidget {
  const BackupNotice({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final account = ref.watch(accountProvider);
    final signedOut = account.hasValue && account.value == null;
    final hasCards = ref.watch(
      binderProvider.select((entries) => ownedCardCount(entries) > 0),
    );
    if (!signedOut || !hasCards) return const SizedBox.shrink();

    final theme = Theme.of(context);
    final t = context.tokens;
    return InkWell(
      key: const Key('binderBackupNotice'),
      onTap: () => presentSignIn(
        context,
        source: 'binder_backup_notice',
        copy: backupSignInCopy(
          ref.read(binderProvider),
          ref.read(pricingProvider),
        ),
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(color: t.border)),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.gutter,
            vertical: AppSpacing.md,
          ),
          child: Row(
            children: [
              Icon(Icons.cloud_off_outlined, size: 16, color: t.textMuted),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  BackupCopy.noticeLabel,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: t.textMuted,
                  ),
                ),
              ),
              Text(
                BackupCopy.noticeAction,
                style: theme.textTheme.labelLarge?.copyWith(
                  color: theme.colorScheme.primary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
