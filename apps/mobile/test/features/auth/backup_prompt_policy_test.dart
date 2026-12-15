import 'package:fabtrades/features/auth/backup_copy.dart';
import 'package:fabtrades/features/auth/backup_prompt_policy.dart';
import 'package:fabtrades/features/auth/backup_prompt_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final day1 = DateTime(2026, 12, 1, 9);
  const fresh = BackupPromptState();

  group('BackupPromptPolicy.pending', () {
    test('nothing is pending below both thresholds', () {
      final state = fresh.withOpen(day1);
      expect(
        BackupPromptPolicy.pending(state, ownedCards: 9, now: day1),
        isNull,
      );
    });

    test('cards trigger fires at 10 owned cards', () {
      expect(
        BackupPromptPolicy.pending(fresh, ownedCards: 10, now: day1),
        BackupPromptTrigger.cards,
      );
    });

    test('day trigger fires on the third distinct day, not before', () {
      var state = fresh
          .withOpen(day1)
          .withOpen(day1.add(const Duration(days: 1)));
      expect(
        BackupPromptPolicy.pending(state, ownedCards: 0, now: day1),
        isNull,
      );
      state = state.withOpen(day1.add(const Duration(days: 5)));
      expect(
        BackupPromptPolicy.pending(state, ownedCards: 0, now: day1),
        BackupPromptTrigger.day3,
      );
    });

    test('opening the app several times in one day counts once', () {
      final state = fresh
          .withOpen(day1)
          .withOpen(day1.add(const Duration(hours: 3)))
          .withOpen(day1.add(const Duration(hours: 9)));
      expect(state.openDays, 1);
    });

    test('cards win when both conditions hold', () {
      final state = BackupPromptState(openDays: 3, lastOpenDay: '2026-12-03');
      expect(
        BackupPromptPolicy.pending(state, ownedCards: 12, now: day1),
        BackupPromptTrigger.cards,
      );
    });
  });

  group('BackupPromptPolicy.canShow', () {
    test('each trigger shows at most once', () {
      final state = fresh.withShown(BackupPromptTrigger.cards, day1);
      final muchLater = day1.add(const Duration(days: 365));
      expect(
        BackupPromptPolicy.canShow(
          state,
          BackupPromptTrigger.cards,
          now: muchLater,
        ),
        isFalse,
      );
      expect(
        BackupPromptPolicy.pending(state, ownedCards: 50, now: muchLater),
        isNull,
      );
    });

    test('another trigger waits out the 7-day cooldown', () {
      final state = fresh.withShown(BackupPromptTrigger.cards, day1);
      final almost = day1.add(const Duration(days: 6, hours: 23));
      final after = day1.add(const Duration(days: 7));
      for (final other in [
        BackupPromptTrigger.trade,
        BackupPromptTrigger.day3,
      ]) {
        expect(BackupPromptPolicy.canShow(state, other, now: almost), isFalse);
        expect(BackupPromptPolicy.canShow(state, other, now: after), isTrue);
      }
    });

    test('all three shown means nothing ever shows again', () {
      var state = fresh;
      for (final t in BackupPromptTrigger.values) {
        state = state.withShown(t, day1);
      }
      final later = day1.add(const Duration(days: 30));
      for (final t in BackupPromptTrigger.values) {
        expect(BackupPromptPolicy.canShow(state, t, now: later), isFalse);
      }
    });
  });

  group('BackupPromptRepository', () {
    Future<BackupPromptRepository> repo(
      DateTime Function() clock, [
      Map<String, Object> seed = const {},
    ]) async {
      SharedPreferences.setMockInitialValues(seed);
      return BackupPromptRepository(
        await SharedPreferences.getInstance(),
        clock: clock,
      );
    }

    test('round-trips opens and shown triggers', () async {
      var now = day1;
      final r = await repo(() => now);
      await r.recordOpen();
      await r.recordOpen();
      now = day1.add(const Duration(days: 1));
      await r.recordOpen();
      await r.markShown(BackupPromptTrigger.trade);

      final state = r.load();
      expect(state.openDays, 2);
      expect(state.shown, {'trade'});
      expect(state.lastShownAt, now);
    });

    test('corrupt json reads as fresh', () async {
      final r = await repo(() => day1, {
        BackupPromptRepository.storageKey: 'not json',
      });
      expect(r.load().openDays, 0);
      expect(r.load().shown, isEmpty);
    });
  });

  group('BackupCopy.promptBody', () {
    test('names count and value', () {
      expect(
        BackupCopy.promptBody(cards: 12, value: r'$84.00'),
        r'You have 12 cards worth $84.00 saved only on this device. '
        'Sign in to keep them if you change or lose it.',
      );
    });

    test('leaves the value out when nothing is priced', () {
      expect(
        BackupCopy.promptBody(cards: 1),
        'You have 1 card saved only on this device. '
        'Sign in to keep it if you change or lose your device.',
      );
    });

    test('falls back to generic copy for an empty binder', () {
      expect(BackupCopy.promptBody(cards: 0), BackupCopy.promptBodyGeneric);
    });
  });
}
