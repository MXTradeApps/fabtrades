import 'dart:convert';

import 'package:in_app_review/in_app_review.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../logic/review_prompt.dart';

/// Records positive moments and errors, and requests the system rating sheet
/// when [ReviewPromptPolicy] allows it.
///
/// Stored under its own SharedPreferences key (not [AppSettings]) so it stays
/// per device and a remote settings row can never reset the cooldown.
class ReviewPromptRepository {
  ReviewPromptRepository(
    this._prefs, {
    Future<bool> Function()? isAvailable,
    Future<void> Function()? requestReview,
    DateTime Function()? clock,
    this.onRequested,
  }) : _isAvailable = isAvailable ?? InAppReview.instance.isAvailable,
       _requestReview = requestReview ?? InAppReview.instance.requestReview,
       _clock = clock ?? DateTime.now;

  final SharedPreferences _prefs;
  final Future<bool> Function() _isAvailable;
  final Future<void> Function() _requestReview;
  final DateTime Function() _clock;

  /// Told each time the rating sheet is requested. The stores never say
  /// whether it was shown, so this is "requested", not "shown".
  final void Function(Map<String, Object> properties)? onRequested;

  /// True while a request is being made, so two moments landing together
  /// (a scan match and the add that follows it) ask once.
  bool _requesting = false;

  static const storageKey = 'review_prompt_v1';

  ReviewPromptState load() {
    final raw = _prefs.getString(storageKey);
    if (raw == null) return const ReviewPromptState();
    try {
      return ReviewPromptState.fromJson(
        jsonDecode(raw) as Map<String, dynamic>,
      );
    } catch (_) {
      return const ReviewPromptState();
    }
  }

  Future<void> _save(ReviewPromptState state) =>
      _prefs.setString(storageKey, jsonEncode(state.toJson()));

  /// Call after Confirm Trade has saved the trade and cleared the draft.
  /// Returns whether the rating sheet was requested.
  Future<bool> recordTradeConfirmed() {
    final now = _clock();
    return _recordPositive(
      load().withTradeConfirmed(now),
      now,
      moment: 'trade_confirmed',
      tradeInProgress: false,
    );
  }

  /// Call when the scanner locks onto a card. Pass [tradeInProgress] true when
  /// the scan feeds the trade draft or the draft already holds cards.
  Future<bool> recordScanMatch({required bool tradeInProgress}) {
    final now = _clock();
    return _recordPositive(
      load().withScanMatch(now),
      now,
      moment: 'scan_match',
      tradeInProgress: tradeInProgress,
    );
  }

  /// Call when [quantity] cards were added to a Binder or the trade draft.
  /// Pass [tradeInProgress] true for trade draft adds, or when the draft
  /// already holds cards: those count, and the ask waits for a calm moment.
  Future<bool> recordCardsAdded(int quantity, {required bool tradeInProgress}) {
    if (quantity <= 0) return Future.value(false);
    final now = _clock();
    return _recordPositive(
      load().withCardsAdded(now, quantity),
      now,
      moment: 'cards_added',
      tradeInProgress: tradeInProgress,
    );
  }

  /// Call when the user wins a life tracker game (the opponent reaches 0).
  Future<bool> recordGameWon({required bool tradeInProgress}) {
    final now = _clock();
    return _recordPositive(
      load().withGameWon(now),
      now,
      moment: 'game_won',
      tradeInProgress: tradeInProgress,
    );
  }

  /// Call when a user-visible failure happens (e.g. the camera failed to open).
  Future<void> recordError() => _save(load().withError(_clock()));

  Future<bool> _recordPositive(
    ReviewPromptState state,
    DateTime now, {
    required String moment,
    required bool tradeInProgress,
  }) async {
    if (_requesting ||
        !ReviewPromptPolicy.shouldPrompt(
          state,
          now: now,
          tradeInProgress: tradeInProgress,
        )) {
      await _save(state);
      return false;
    }
    _requesting = true;
    try {
      // Plugin failures (tests, unsupported platform) are never surfaced.
      var available = false;
      try {
        available = await _isAvailable();
      } catch (_) {}
      if (!available) {
        await _save(state);
        return false;
      }
      // Stamp before asking: the OS decides whether anything shows, and a
      // failed or suppressed request still counts against the cooldown.
      await _save(state.withPrompted(now));
      final lastPrompt = state.lastPromptAt;
      try {
        onRequested?.call({
          'moment': moment,
          'rule': ReviewPromptPolicy.qualifyingRule(state) ?? 'unknown',
          'request_number': state.promptCount + 1,
          'confirmed_trades': state.confirmedTrades,
          'scan_matches': state.scanMatches,
          'cards_added': state.cardsAdded,
          'games_won': state.gamesWon,
          if (lastPrompt != null)
            'days_since_last_request': now.difference(lastPrompt).inDays,
        });
      } catch (_) {}
      try {
        await _requestReview();
      } catch (_) {}
      return true;
    } finally {
      _requesting = false;
    }
  }
}
