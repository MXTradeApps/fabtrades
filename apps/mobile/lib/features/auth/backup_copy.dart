/// All "back up your binder" copy in one place, so the prompt and the Binder
/// notice never drift apart and screens don't bury user-facing strings.
abstract final class BackupCopy {
  // ── Prompt (sign-in sheet) ─────────────────────────────────────────────
  static const promptTitle = 'Back up your binder';
  static const promptDismiss = 'Not now';

  /// Used when there are no owned cards to name (trade and third-day prompts
  /// on an empty binder).
  static const promptBodyGeneric =
      'Your binder, want list and trades are saved only on this device. '
      'Sign in to keep them if you change or lose it.';

  /// Names what would be lost. [value] is the already formatted total (e.g.
  /// `$84.00`), or null when the cards have no price yet.
  static String promptBody({required int cards, String? value}) {
    if (cards <= 0) return promptBodyGeneric;
    final worth = value == null ? '' : ' worth $value';
    return cards == 1
        ? 'You have 1 card$worth saved only on this device. '
              'Sign in to keep it if you change or lose your device.'
        : 'You have $cards cards$worth saved only on this device. '
              'Sign in to keep them if you change or lose it.';
  }

  // ── Binder notice ──────────────────────────────────────────────────────
  static const noticeLabel = 'Not backed up';
  static const noticeAction = 'Sign in';
}
