import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:showcaseview/showcaseview.dart';

import '../../core/analytics/analytics.dart';
import '../../core/logic/pricing.dart';
import '../../core/models/binder_entry.dart';
import '../../core/providers.dart';
import '../onboarding/onboarding_keys.dart';
import '../paywall/pro_paywall.dart';
import 'backup_copy.dart';
import 'backup_prompt_policy.dart';
import 'backup_prompt_repository.dart';
import 'sign_in_sheet.dart';

/// Owned copies across every Binder (Want List excluded).
int ownedCardCount(Iterable<BinderEntry> entries) =>
    entries.where((e) => !e.isWanted).fold(0, (sum, e) => sum + e.quantity);

/// Sign-in copy that names what is only on this device: card count, and their
/// value when any of them has a price.
SignInCopy backupSignInCopy(Iterable<BinderEntry> entries, Pricing pricing) {
  final cards = ownedCardCount(entries);
  var value = 0.0;
  for (final e in entries) {
    if (!e.isWanted) value += (pricing.value(e.card) ?? 0) * e.quantity;
  }
  return SignInCopy(
    title: BackupCopy.promptTitle,
    body: BackupCopy.promptBody(
      cards: cards,
      value: value > 0 ? pricing.formatValue(value) : null,
    ),
    dismissLabel: BackupCopy.promptDismiss,
  );
}

bool _tourRunning() {
  for (final scope in [OnboardingKeys.homeScope, OnboardingKeys.scanScope]) {
    try {
      if (ShowcaseView.getNamed(scope).isShowcaseRunning) return true;
    } catch (_) {
      // Scope not registered: that tour cannot be running.
    }
  }
  return false;
}

/// The route on top of [navigator], without popping anything.
Route<dynamic>? _topRoute(NavigatorState navigator) {
  Route<dynamic>? top;
  navigator.popUntil((route) {
    top = route;
    return true;
  });
  return top;
}

/// Offers a signed-out customer the "Back up your binder" sign-in sheet for
/// [trigger], if [BackupPromptPolicy] allows it and nothing else is in the way
/// (a spotlight tour, the paywall, another sheet or dialog). Resolves to
/// whether the sheet was shown.
///
/// [tabNavigator] is the navigator the customer is looking at when [context]
/// sits above it; with [requireTabRoot] the prompt also waits until that
/// navigator is back on its first route, so it never lands mid-scan or
/// mid-search.
Future<bool> maybePresentBackupPrompt(
  BuildContext context,
  WidgetRef ref,
  BackupPromptTrigger trigger, {
  NavigatorState? tabNavigator,
  bool requireTabRoot = false,
}) async {
  final account = ref.read(accountProvider);
  if (!account.hasValue || account.value != null) return false;

  final repo = ref.read(backupPromptRepositoryProvider);
  if (!BackupPromptPolicy.canShow(repo.load(), trigger, now: repo.now())) {
    return false;
  }
  if (_tourRunning() || isProPaywallOpen) return false;

  final root = Navigator.of(context, rootNavigator: true);
  final tab = tabNavigator ?? Navigator.of(context);
  final rootTop = _topRoute(root);
  final tabTop = _topRoute(tab);
  if (rootTop is PopupRoute || tabTop is PopupRoute) return false;
  if (requireTabRoot && !(tabTop?.isFirst ?? false)) return false;

  // Read before the awaits: the caller may be gone by the time they finish.
  final analytics = ref.read(analyticsProvider);
  final copy = backupSignInCopy(
    ref.read(binderProvider),
    ref.read(pricingProvider),
  );

  // Stamp before asking, so a prompt cut short still counts as shown.
  await repo.markShown(trigger);
  if (!context.mounted) return false;

  final signedIn = await presentSignIn(
    context,
    source: trigger.source,
    copy: copy,
    useRootNavigator: true,
  );
  if (!signedIn) {
    analytics.capture('backup_prompt_dismissed', {'trigger': trigger.id});
  }
  return true;
}

/// Tells [BackupPromptHost] a tab navigator changed routes, so a prompt that
/// was waiting for the customer to come back to a tab root can show.
class BackupPromptRouteObserver extends NavigatorObserver {
  BackupPromptRouteObserver(this.onChange);

  final VoidCallback onChange;

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      onChange();

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      onChange();

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      onChange();

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) =>
      onChange();
}

/// Watches for the moments a backup is worth offering — the binder reaching
/// [BackupPromptPolicy.cardsThreshold] cards, or the third day the app is
/// opened — and shows the prompt once the customer is on a tab root.
///
/// Mounted inside the tab shell, so it never runs during the welcome carousel.
/// The trade trigger is fired by the Trade screen itself, right after confirm.
class BackupPromptHost extends ConsumerStatefulWidget {
  const BackupPromptHost({
    super.key,
    required this.activeNavigator,
    required this.child,
  });

  /// The navigator of the tab on screen.
  final NavigatorState? Function() activeNavigator;

  final Widget child;

  @override
  ConsumerState<BackupPromptHost> createState() => BackupPromptHostState();
}

class BackupPromptHostState extends ConsumerState<BackupPromptHost> {
  late final AppLifecycleListener _lifecycle;
  bool _launchSettled = false;
  bool _scheduled = false;
  bool _presenting = false;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _onOpen);
    _onOpen();
    WidgetsBinding.instance.addPostFrameCallback((_) => _settleLaunch());
  }

  @override
  void didUpdateWidget(BackupPromptHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    // The shell rebuilds on tab switches, which can unblock a waiting prompt.
    reconsider();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  Future<void> _onOpen() async {
    await ref.read(backupPromptRepositoryProvider).recordOpen();
    if (mounted) reconsider();
  }

  /// The update dialog is decided by a network check after launch. Wait for
  /// it, so this prompt never races the dialog onto the screen.
  Future<void> _settleLaunch() async {
    try {
      await ref.read(appUpdatePromptProvider.future);
    } catch (_) {
      // No update prompt.
    }
    if (!mounted) return;
    _launchSettled = true;
    reconsider();
  }

  /// Re-checks the triggers after the current frame. Safe to call often.
  void reconsider() {
    if (_scheduled || !_launchSettled) return;
    _scheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _scheduled = false;
      if (mounted) _evaluate();
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  Future<void> _evaluate() async {
    if (_presenting) return;
    final tab = widget.activeNavigator();
    if (tab == null) return;
    // The shell's own route must be on top: nothing pushed over the tabs.
    if (!(ModalRoute.of(context)?.isCurrent ?? true)) return;

    final repo = ref.read(backupPromptRepositoryProvider);
    final trigger = BackupPromptPolicy.pending(
      repo.load(),
      ownedCards: ownedCardCount(ref.read(binderProvider)),
      now: repo.now(),
    );
    if (trigger == null) return;

    _presenting = true;
    try {
      await maybePresentBackupPrompt(
        context,
        ref,
        trigger,
        tabNavigator: tab,
        requireTabRoot: true,
      );
    } finally {
      _presenting = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(binderProvider, (_, _) => reconsider());
    ref.listen(accountProvider, (_, _) => reconsider());
    return widget.child;
  }
}
