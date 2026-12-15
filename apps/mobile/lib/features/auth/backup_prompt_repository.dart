import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/providers.dart';
import 'backup_prompt_policy.dart';

final backupPromptRepositoryProvider = Provider<BackupPromptRepository>(
  (ref) => BackupPromptRepository(ref.watch(sharedPreferencesProvider)),
);

/// Reads/writes [BackupPromptState].
///
/// Stored under its own SharedPreferences key (not [AppSettings]) so it stays
/// per device and a remote settings row can never replay the prompt.
class BackupPromptRepository {
  BackupPromptRepository(this._prefs, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  final SharedPreferences _prefs;
  final DateTime Function() _clock;

  static const storageKey = 'backup_prompt_v1';

  DateTime now() => _clock();

  BackupPromptState load() {
    final raw = _prefs.getString(storageKey);
    if (raw == null) return const BackupPromptState();
    try {
      return BackupPromptState.fromJson(
        jsonDecode(raw) as Map<String, dynamic>,
      );
    } catch (_) {
      return const BackupPromptState();
    }
  }

  Future<void> _save(BackupPromptState state) =>
      _prefs.setString(storageKey, jsonEncode(state.toJson()));

  /// Call when the app is opened or returns to the foreground.
  Future<void> recordOpen() async {
    final before = load();
    final after = before.withOpen(now());
    if (!identical(before, after)) await _save(after);
  }

  Future<void> markShown(BackupPromptTrigger trigger) =>
      _save(load().withShown(trigger, now()));
}
