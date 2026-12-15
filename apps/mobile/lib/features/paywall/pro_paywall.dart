import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:purchases_flutter/purchases_flutter.dart';
import 'package:purchases_ui_flutter/purchases_ui_flutter.dart';

import '../../core/analytics/analytics.dart';
import '../../core/config/revenuecat_config.dart';
import '../../core/logic/feature_access.dart';
import '../../core/models/purchase_outcome.dart';
import '../../core/providers.dart';
import '../auth/sign_in_sheet.dart';

/// Presentation helpers for RevenueCat's remotely-configured UI.
///
/// The paywall and Customer Center are both native views driven entirely by the
/// RevenueCat dashboard, so pricing, copy, layout, A/B tests and retention
/// offers all change without an app release. Everything here funnels through
/// these two functions so behaviour stays consistent wherever Pro is offered.

/// Shows the paywall for the current offering and returns true if the customer
/// has Pro when it closes.
///
/// Feature-gated calls (`onlyIfNeeded: true`) skip presentation while
/// [unlockAllFeatures] is on. Explicit "See plans" (`onlyIfNeeded: false`)
/// still presents so App Review and customers can subscribe.
///
/// Sign-in is not required. App Review 5.1.1(v) treats Pro as IAP that is not
/// account-based: local limits lift from StoreKit even for a guest. An optional
/// prompt after a successful purchase offers an account so Pro can follow them
/// to other devices.
///
/// [onlyIfNeeded] uses `presentPaywallIfNeeded`, which skips presentation
/// entirely for customers who already have the entitlement — the right default
/// for an "unlock this feature" tap. Pass false for an explicit "see plans"
/// action, where showing the paywall regardless is expected.
///
/// [offering] overrides which offering is shown; leave it null to use the one
/// marked **Current** in the dashboard so offerings can be swapped remotely.
///
/// [trigger] identifies what surfaced the paywall (e.g. `settings`,
/// `price_history`, `binder_limit`), for analytics.
/// True while the native paywall is on screen. Flutter's navigators cannot
/// see it, so anything that would open a sheet unprompted checks this first.
bool get isProPaywallOpen => _paywallsOpen > 0;
int _paywallsOpen = 0;

Future<bool> presentProPaywall(
  BuildContext context,
  WidgetRef ref, {
  Offering? offering,
  bool onlyIfNeeded = true,
  String trigger = 'settings',
}) async {
  // Keep the purchase path alive while features are free. App Review needs
  // My Account → See plans to open the store; gated call sites must not.
  if (unlockAllFeatures && onlyIfNeeded) return true;

  if (!ref.read(purchasesAvailableProvider)) {
    _showMessage(context, 'Subscriptions are unavailable in this build.');
    return ref.read(isProProvider);
  }

  // App Review 5.1.1(v): IAP must work without registration. If they are already
  // signed in, bind identity so the webhook can name a Supabase user — but never
  // block the paywall on that, and never prompt for an account first.
  if (ref.read(isSignedInProvider)) {
    await _bindPurchasesIdentity(ref);
  }

  ref.read(analyticsProvider).capture('paywall_shown', {'trigger': trigger});

  final PaywallResult result;
  _paywallsOpen++;
  try {
    result = onlyIfNeeded
        ? await RevenueCatUI.presentPaywallIfNeeded(
            RevenueCatConfig.proEntitlement,
            offering: offering,
          )
        : await RevenueCatUI.presentPaywall(offering: offering);
  } catch (e) {
    debugPrint('RevenueCat: failed to present paywall — $e');
    ref.read(analyticsProvider).capture('purchase_failed', {
      'trigger': trigger,
      'error_type': e.runtimeType.toString(),
    });
    if (context.mounted) {
      _showMessage(context, "Couldn't open FABTrades Pro. Please try again.");
    }
    return ref.read(isProProvider);
  } finally {
    _paywallsOpen--;
  }

  // The paywall purchases through the native SDK, so pull the entitlement back
  // into Riverpod. The customer info listener usually beats us to it; this
  // makes the state correct before we return either way.
  await ref.read(subscriptionProvider.notifier).refresh();
  if (result == PaywallResult.purchased || result == PaywallResult.restored) {
    // Ask the server for its row too. It is written by a webhook, so it may not
    // exist yet — access is already granted by the device's answer, and this
    // only fills in what the server knows. If it loses the race, the next launch
    // reads it.
    ref.invalidate(serverEntitlementProvider);
  }
  final isPro = ref.read(isProProvider);

  switch (result) {
    case PaywallResult.purchased:
      final productId = ref.read(entitlementProvider).productIdentifier;
      ref.read(analyticsProvider).capture('purchase_completed', {
        'trigger': trigger,
        'product_id': ?productId,
      });
    case PaywallResult.restored:
      ref
          .read(analyticsProvider)
          .capture('purchase_restored', {'trigger': trigger});
    case PaywallResult.error:
      ref.read(analyticsProvider).capture('purchase_failed', {
        'trigger': trigger,
        'error_type': 'paywall_error',
      });
    case PaywallResult.cancelled:
    case PaywallResult.notPresented:
      ref
          .read(analyticsProvider)
          .capture('paywall_dismissed', {'trigger': trigger});
  }

  if (!context.mounted) return isPro;
  switch (result) {
    case PaywallResult.purchased:
      _showMessage(context, "You're on FABTrades Pro — thanks for the support!");
    case PaywallResult.restored:
      _showMessage(context, 'Purchases restored.');
    case PaywallResult.error:
      _showMessage(
        context,
        "The App Store couldn't complete that purchase. Please try again "
        'in a moment, or restore purchases if you have already paid.',
      );
    case PaywallResult.cancelled:
    case PaywallResult.notPresented:
      // Nothing to say: the customer either backed out, or already had Pro.
      break;
  }

  // Optional, after money has already changed hands. Apple allows explaining
  // that an account enables Pro on other devices; it cannot be a precondition.
  if (result == PaywallResult.purchased &&
      !ref.read(isSignedInProvider) &&
      context.mounted) {
    await _offerPostPurchaseSignIn(context, ref);
  }

  return ref.read(isProProvider);
}

/// Opens the RevenueCat [Customer Center][cc] — the self-service screen for
/// cancelling, changing plans, requesting refunds (iOS) and recovering missing
/// purchases.
///
/// Worth routing support requests through: its cancellation and refund paths
/// can present retention offers configured in the dashboard, so churn attempts
/// get one chance to convert before reaching the store.
///
/// [cc]: https://www.revenuecat.com/docs/tools/customer-center
Future<void> presentProCustomerCenter(
  BuildContext context,
  WidgetRef ref,
) async {
  if (!ref.read(purchasesAvailableProvider)) {
    _showMessage(context, 'Subscriptions are unavailable in this build.');
    return;
  }

  ref.read(analyticsProvider).capture('customer_center_opened');

  final subscription = ref.read(subscriptionProvider.notifier);
  try {
    await RevenueCatUI.presentCustomerCenter(
      // Restores and promotional-offer redemptions both change entitlements
      // while the native view is still on screen.
      onRestoreCompleted: (_) => subscription.refresh(),
      onPromotionalOfferSucceeded: (_, _, _) => subscription.refresh(),
      onManagementOptionSelected: (option, _) {
        debugPrint('Customer Center: selected "$option"');
      },
    );
  } catch (e) {
    debugPrint('RevenueCat: failed to present customer center — $e');
    if (context.mounted) {
      _showMessage(context, "Couldn't open subscription settings.");
    }
    return;
  }

  // Cancellations and plan changes are only reflected once the sheet closes.
  await subscription.refresh();
}

/// Restores purchases and reports the outcome.
///
/// Required by App Review for anything non-consumable, and the fix for the most
/// common support ticket a no-account app gets: "I paid on my old phone."
Future<bool> restoreProPurchases(BuildContext context, WidgetRef ref) async {
  if (!ref.read(purchasesAvailableProvider)) {
    _showMessage(context, 'Subscriptions are unavailable in this build.');
    return false;
  }

  final outcome = await ref.read(subscriptionProvider.notifier).restore();
  final isPro = ref.read(isProProvider);
  if (!context.mounted) return isPro;

  switch (outcome) {
    case RestoreSuccess():
      ref.read(analyticsProvider).capture('purchase_restored', {
        'trigger': 'restore',
      });
      _showMessage(
        context,
        isPro
            ? 'FABTrades Pro restored.'
            : 'No previous purchases found on this store account.',
      );
    case RestoreFailure(:final message, :final code):
      ref.read(analyticsProvider).capture('purchase_failed', {
        'trigger': 'restore',
        'error_type': code.toString(),
      });
      _showMessage(context, message);
  }
  return isPro;
}

/// Offers sign-in after a successful anonymous purchase, then aliases the
/// RevenueCat customer onto the Supabase user if they accept.
///
/// Dismissing is a valid outcome: Pro already unlocked on this device from
/// StoreKit / `CustomerInfo`. Signing in is how that purchase follows them.
Future<void> _offerPostPurchaseSignIn(
  BuildContext context,
  WidgetRef ref,
) async {
  final signedIn = await presentSignIn(
    context,
    source: 'post_purchase',
    copy: SignInCopy.keepProOnOtherDevices,
  );
  if (!signedIn) return;

  if (!await _waitForAccount(ref)) return;
  await _bindPurchasesIdentity(ref);
}

/// Binds RevenueCat to the signed-in user, and waits for it.
///
/// `purchasesIdentityProvider` does this too, but as a side effect of a rebuild,
/// which is not ordered against opening a paywall. `Purchases.logIn` is idempotent,
/// so doing it again here costs nothing and removes the race: whichever one gets
/// there first, the purchase is attributed to the Supabase user rather than to the
/// anonymous id the SDK starts with.
///
/// Also the recovery path for a purchase made signed out: `logIn` aliases the
/// anonymous RevenueCat customer onto this account.
Future<bool> _bindPurchasesIdentity(WidgetRef ref) async {
  final account = ref.read(accountProvider).value;
  if (account == null) return false;

  final info = await ref.read(purchasesRepositoryProvider).logIn(account.id);
  // The SDK is known to be configured by this point — the caller checked — so the
  // only reason for no customer info is that the call failed.
  if (info == null) return false;

  // Signing in can grant Pro outright, if this account already had it — or if
  // this install just bought while signed out and the alias carried it over.
  ref.read(subscriptionProvider.notifier).adopt(info);
  ref.invalidate(serverEntitlementProvider);
  return true;
}

/// Waits for [accountProvider] to produce an account, giving up after a few
/// seconds so a failed browser handoff cannot hang the purchase flow.
Future<bool> _waitForAccount(WidgetRef ref) async {
  if (ref.read(isSignedInProvider)) return true;

  final completer = Completer<bool>();
  final subscription = ref.listenManual(accountProvider, (_, next) {
    if (next.value != null && !completer.isCompleted) completer.complete(true);
  });

  try {
    return await completer.future.timeout(
      const Duration(seconds: 20),
      onTimeout: () => false,
    );
  } finally {
    subscription.close();
  }
}

void _showMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(content: Text(message), duration: const Duration(seconds: 3)),
    );
}
