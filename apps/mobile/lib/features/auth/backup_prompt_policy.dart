/// What made the "Back up your binder" prompt appear.
enum BackupPromptTrigger {
  /// The binder reached [BackupPromptPolicy.cardsThreshold] owned cards.
  cards('cards'),

  /// A trade was just confirmed.
  trade('trade'),

  /// The app was opened on its third distinct day.
  day3('day3');

  const BackupPromptTrigger(this.id);

  /// Stored locally and sent as the `trigger` analytics property.
  final String id;

  /// `source` on `sign_in_sheet_shown`.
  String get source => 'backup_prompt_$id';
}

/// When to offer a signed-out customer a backup — pure, unit-testable without
/// SharedPreferences or widgets.
///
/// Signing in stays optional: each trigger asks at most once, and no two asks
/// are closer than [cooldown], so the prompt can appear three times ever.
class BackupPromptPolicy {
  const BackupPromptPolicy._();

  /// Owned cards (summed quantities, Want List excluded) before the binder is
  /// worth backing up.
  static const cardsThreshold = 10;

  /// Distinct days the app was opened before the day trigger fires.
  static const openDaysThreshold = 3;

  /// Minimum gap between two prompts, whatever triggered them.
  static const cooldown = Duration(days: 7);

  /// Whether [trigger] may show now.
  static bool canShow(
    BackupPromptState state,
    BackupPromptTrigger trigger, {
    required DateTime now,
  }) {
    if (state.shown.contains(trigger.id)) return false;
    final last = state.lastShownAt;
    return last == null || now.difference(last) >= cooldown;
  }

  /// The trigger whose condition already holds and may show now, if any.
  /// Cards win over the day count because that copy names what is at stake.
  /// The trade trigger is an event, not a condition, so it is never returned.
  static BackupPromptTrigger? pending(
    BackupPromptState state, {
    required int ownedCards,
    required DateTime now,
  }) {
    if (ownedCards >= cardsThreshold &&
        canShow(state, BackupPromptTrigger.cards, now: now)) {
      return BackupPromptTrigger.cards;
    }
    if (state.openDays >= openDaysThreshold &&
        canShow(state, BackupPromptTrigger.day3, now: now)) {
      return BackupPromptTrigger.day3;
    }
    return null;
  }
}

/// Local-only record behind [BackupPromptPolicy]. Not part of cloud sync: it
/// describes this device, like the onboarding tours.
class BackupPromptState {
  const BackupPromptState({
    this.shown = const {},
    this.lastShownAt,
    this.openDays = 0,
    this.lastOpenDay,
  });

  /// [BackupPromptTrigger.id] of every trigger that has already shown.
  final Set<String> shown;

  final DateTime? lastShownAt;

  /// Distinct local calendar days the app has been opened on.
  final int openDays;

  /// Local calendar day of the last counted open, as `yyyy-mm-dd`.
  final String? lastOpenDay;

  static String _day(DateTime t) {
    final l = t.toLocal();
    String two(int n) => n.toString().padLeft(2, '0');
    return '${l.year}-${two(l.month)}-${two(l.day)}';
  }

  /// Counts [now]'s day once, however often the app is opened on it.
  BackupPromptState withOpen(DateTime now) {
    final day = _day(now);
    if (day == lastOpenDay) return this;
    return BackupPromptState(
      shown: shown,
      lastShownAt: lastShownAt,
      openDays: openDays + 1,
      lastOpenDay: day,
    );
  }

  BackupPromptState withShown(BackupPromptTrigger trigger, DateTime now) =>
      BackupPromptState(
        shown: {...shown, trigger.id},
        lastShownAt: now,
        openDays: openDays,
        lastOpenDay: lastOpenDay,
      );

  Map<String, dynamic> toJson() => {
    'shown': shown.toList()..sort(),
    if (lastShownAt != null) 'lastShownAt': lastShownAt!.toIso8601String(),
    'openDays': openDays,
    if (lastOpenDay != null) 'lastOpenDay': lastOpenDay,
  };

  /// Tolerates missing or malformed fields; a corrupt blob reads as fresh.
  factory BackupPromptState.fromJson(Map<String, dynamic> json) {
    final shown = json['shown'];
    final lastShownAt = json['lastShownAt'];
    final openDays = json['openDays'];
    final lastOpenDay = json['lastOpenDay'];
    return BackupPromptState(
      shown: shown is List ? shown.map((e) => e.toString()).toSet() : const {},
      lastShownAt: lastShownAt is String
          ? DateTime.tryParse(lastShownAt)
          : null,
      openDays: openDays is int && openDays > 0 ? openDays : 0,
      lastOpenDay: lastOpenDay is String ? lastOpenDay : null,
    );
  }
}
