// The "Back up your binder" prompt and the Binder tab's "Not backed up" row.
//
// The thresholds and cooldown maths are covered by
// backup_prompt_policy_test.dart. These drive the widgets: who sees the
// prompt, when it waits, and what is recorded.
import 'dart:convert';

import 'package:fabtrades/core/analytics/analytics.dart';
import 'package:fabtrades/core/models/account.dart';
import 'package:fabtrades/core/models/binder.dart';
import 'package:fabtrades/core/models/trade.dart';
import 'package:fabtrades/core/data/review_prompt_repository.dart';
import 'package:fabtrades/core/providers.dart';
import 'package:fabtrades/features/auth/backup_copy.dart';
import 'package:fabtrades/features/auth/backup_prompt.dart';
import 'package:fabtrades/features/auth/backup_prompt_repository.dart';
import 'package:fabtrades/features/binder/binder_screen.dart';
import 'package:fabtrades/features/onboarding/onboarding_repository.dart';
import 'package:fabtrades/features/trade/trade_screen.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/fixtures.dart';
import '../support/harness.dart';

class RecordingAnalytics extends Analytics {
  final events = <(String, Map<String, Object>?)>[];

  @override
  void capture(String event, [Map<String, Object>? properties]) =>
      events.add((event, properties));

  List<Map<String, Object>?> all(String event) => [
    for (final e in events)
      if (e.$1 == event) e.$2,
  ];
}

/// Stands in for the tab shell: a host above one tab navigator.
class _Shell extends StatefulWidget {
  const _Shell();

  @override
  State<_Shell> createState() => _ShellState();
}

class _ShellState extends State<_Shell> {
  final _hostKey = GlobalKey<BackupPromptHostState>();
  final _navKey = GlobalKey<NavigatorState>();

  @override
  Widget build(BuildContext context) {
    return BackupPromptHost(
      key: _hostKey,
      activeNavigator: () => _navKey.currentState,
      child: Navigator(
        key: _navKey,
        observers: [
          BackupPromptRouteObserver(() => _hostKey.currentState?.reconsider()),
        ],
        onGenerateInitialRoutes: (_, _) => [
          MaterialPageRoute<void>(
            builder: (context) => Scaffold(
              body: Column(
                children: [
                  const Text('tab root'),
                  TextButton(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const Scaffold(body: BackButton()),
                      ),
                    ),
                    child: const Text('push'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

Map<String, Object> _onboarded() => {
  OnboardingRepository.storageKey: jsonEncode(OnboardingTourId.all.toList()),
};

void main() {
  late RecordingAnalytics analytics;
  late DateTime now;

  final cheap = buildCard(id: 'cheap', name: 'Cheap', tcgMarket: 2.0);

  List<Override> overrides() => [
    analyticsProvider.overrideWithValue(analytics),
    appUpdatePromptProvider.overrideWith((ref) async => null),
    authProvidersProvider.overrideWith((ref) async => const []),
    backupPromptRepositoryProvider.overrideWith(
      (ref) => BackupPromptRepository(
        ref.watch(sharedPreferencesProvider),
        clock: () => now,
      ),
    ),
  ];

  setUp(() {
    analytics = RecordingAnalytics();
    now = DateTime(2026, 12, 1, 9);
  });

  Future<ProviderContainer> pumpShell(
    WidgetTester tester, {
    Map<String, Object> seed = const {},
    Account? account,
  }) async {
    final container = await pumpApp(
      tester,
      const _Shell(),
      seed: seed,
      account: account,
      extraOverrides: overrides(),
    );
    await tester.pumpAndSettle();
    return container;
  }

  String stateJson({int openDays = 1, List<String> shown = const []}) =>
      jsonEncode({
        'openDays': openDays,
        'lastOpenDay': '2026-12-01',
        'shown': shown,
      });

  List<String?> shownSources() => [
    for (final p in analytics.all('sign_in_sheet_shown'))
      p?['source'] as String?,
  ];

  group('cards trigger', () {
    testWidgets('shows when the binder reaches 10 owned cards', (tester) async {
      final container = await pumpShell(tester);
      final binder = container.read(binderProvider.notifier);

      binder.add(cheap, quantity: 9);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);

      // Want List cards are not owned.
      binder.add(buildCard(id: 'want'), quantity: 5, isWanted: true);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);

      binder.add(cheap);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
      expect(
        find.text(BackupCopy.promptBody(cards: 10, value: r'$20.00')),
        findsOneWidget,
      );
      expect(shownSources(), ['backup_prompt_cards']);
    });

    testWidgets('Not now records the dismissal and never asks again', (
      tester,
    ) async {
      final container = await pumpShell(tester);
      container.read(binderProvider.notifier).add(cheap, quantity: 10);
      await tester.pumpAndSettle();

      await tester.tap(find.text(BackupCopy.promptDismiss));
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);
      expect(analytics.all('backup_prompt_dismissed'), [
        {'trigger': 'cards'},
      ]);

      now = now.add(const Duration(days: 30));
      container.read(binderProvider.notifier).add(cheap, quantity: 10);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);
      expect(shownSources(), ['backup_prompt_cards']);
    });

    testWidgets('waits until the customer is back on the tab root', (
      tester,
    ) async {
      final container = await pumpShell(tester);
      await tester.tap(find.text('push'));
      await tester.pumpAndSettle();

      container.read(binderProvider.notifier).add(cheap, quantity: 10);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);

      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
    });

    testWidgets('signed-in customers never see it', (tester) async {
      final container = await pumpShell(
        tester,
        account: const Account(id: 'u1'),
        seed: {BackupPromptRepository.storageKey: stateJson(openDays: 5)},
      );
      container.read(binderProvider.notifier).add(cheap, quantity: 20);
      await tester.pumpAndSettle();

      expect(find.text(BackupCopy.promptTitle), findsNothing);
      expect(shownSources(), isEmpty);
    });
  });

  group('third-day trigger', () {
    testWidgets('shows on the third distinct day with generic copy', (
      tester,
    ) async {
      now = DateTime(2026, 12, 5, 9);
      await pumpShell(
        tester,
        seed: {BackupPromptRepository.storageKey: stateJson(openDays: 2)},
      );

      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
      expect(find.text(BackupCopy.promptBodyGeneric), findsOneWidget);
      expect(shownSources(), ['backup_prompt_day3']);
    });

    testWidgets('does not show on the second day', (tester) async {
      now = DateTime(2026, 12, 5, 9);
      await pumpShell(
        tester,
        seed: {BackupPromptRepository.storageKey: stateJson(openDays: 1)},
      );
      expect(find.text(BackupCopy.promptTitle), findsNothing);
    });

    testWidgets('stays quiet within 7 days of another prompt', (tester) async {
      final container = await pumpShell(
        tester,
        seed: {BackupPromptRepository.storageKey: stateJson(openDays: 5)},
      );
      // Day trigger shows at launch; dismiss it.
      await tester.tap(find.text(BackupCopy.promptDismiss));
      await tester.pumpAndSettle();

      now = now.add(const Duration(days: 6));
      container.read(binderProvider.notifier).add(cheap, quantity: 10);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsNothing);

      now = now.add(const Duration(days: 1));
      container.read(binderProvider.notifier).add(cheap);
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
      expect(shownSources(), ['backup_prompt_day3', 'backup_prompt_cards']);
    });
  });

  group('trade trigger', () {
    Future<ProviderContainer> pumpTrade(
      WidgetTester tester, {
      Account? account,
      bool ratingAsked = false,
    }) async {
      final container = await pumpApp(
        tester,
        const TradeScreen(),
        seed: _onboarded(),
        account: account,
        extraOverrides: [
          ...overrides(),
          reviewPromptRepositoryProvider.overrideWith(
            (ref) => ReviewPromptRepository(
              ref.watch(sharedPreferencesProvider),
              isAvailable: () async => ratingAsked,
              requestReview: () async {},
              // Far enough in the future that only availability decides.
              clock: () => DateTime(2030),
            ),
          ),
        ],
      );
      // In the app SyncHost keeps the account loaded; nothing here does.
      container.listen(accountProvider, (_, _) {});
      await tester.pump();
      container
          .read(tradeDraftProvider.notifier)
          .addCard(TradeSide.have, cheap);
      await tester.pump();
      return container;
    }

    Future<void> confirm(WidgetTester tester) async {
      await tester.tap(find.widgetWithText(FilledButton, 'Confirm Trade'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
      await tester.pumpAndSettle();
    }

    testWidgets('shows right after a trade is confirmed, once', (tester) async {
      final container = await pumpTrade(tester);
      await confirm(tester);

      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
      expect(shownSources(), ['backup_prompt_trade']);

      await tester.tap(find.text(BackupCopy.promptDismiss));
      await tester.pumpAndSettle();
      expect(analytics.all('backup_prompt_dismissed'), [
        {'trigger': 'trade'},
      ]);

      // Let the "Trade confirmed" snack bar leave; it covers the button.
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();

      now = now.add(const Duration(days: 30));
      container
          .read(tradeDraftProvider.notifier)
          .addCard(TradeSide.have, cheap);
      await tester.pump();
      await confirm(tester);
      expect(find.text(BackupCopy.promptTitle), findsNothing);
    });

    testWidgets('signed-in customers never see it', (tester) async {
      await pumpTrade(tester, account: const Account(id: 'u1'));
      await confirm(tester);
      expect(find.text(BackupCopy.promptTitle), findsNothing);
    });
  });

  group('Binder notice', () {
    Future<ProviderContainer> pumpBinder(
      WidgetTester tester, {
      Account? account,
    }) async {
      final container = await pumpApp(
        tester,
        const BinderScreen(),
        seed: _onboarded(),
        account: account,
        extraOverrides: overrides(),
      );
      await tester.pump();
      return container;
    }

    const notice = Key('binderBackupNotice');

    testWidgets('hidden while the binder is empty', (tester) async {
      final container = await pumpBinder(tester);
      expect(find.byKey(notice), findsNothing);

      // A Want List card is not something to back up yet.
      container
          .read(binderProvider.notifier)
          .add(buildCard(id: 'want'), isWanted: true);
      await tester.pump();
      expect(find.byKey(notice), findsNothing);
    });

    testWidgets('shown with one owned card and opens sign-in', (tester) async {
      final container = await pumpBinder(tester);
      container
          .read(binderProvider.notifier)
          .add(cheap, binderId: BinderIds.trade);
      await tester.pump();

      expect(find.byKey(notice), findsOneWidget);
      expect(find.text(BackupCopy.noticeLabel), findsOneWidget);

      await tester.tap(find.byKey(notice));
      await tester.pumpAndSettle();
      expect(find.text(BackupCopy.promptTitle), findsOneWidget);
      expect(
        find.text(BackupCopy.promptBody(cards: 1, value: r'$2.00')),
        findsOneWidget,
      );
      expect(shownSources(), ['binder_backup_notice']);
    });

    testWidgets('hidden once signed in', (tester) async {
      final container = await pumpBinder(
        tester,
        account: const Account(id: 'u1'),
      );
      container
          .read(binderProvider.notifier)
          .add(cheap, binderId: BinderIds.trade);
      await tester.pump();
      expect(find.byKey(notice), findsNothing);
    });
  });
}
