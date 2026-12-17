# Daraja Sandbox Test Checklist

1. Deploy with `DARAJA_ENV=sandbox`, sandbox Till values, callback URL, callback secret, Firebase service-account JSON, and configured paywall/fee amounts.
2. Confirm `/api/mpesa-stk-push` rejects unauthenticated requests and accepts only `purpose=paywall` or `purpose=withdrawal_fee`.
3. Start a paywall payment. Confirm Firestore creates `payments/{CheckoutRequestID}` with the authenticated uid, fixed amount, `pending`, and a status history entry.
4. Enter a Safaricom sandbox PIN. Confirm one success callback creates `mpesaReceipts/{receipt}`, sets payment `success`, and sets `unlockedUsers/{uid}.unlocked=true` atomically.
5. Re-send the success callback. Confirm it is a no-op and does not change or unlock twice.
6. Re-send the success callback for a previously used receipt with another checkout ID. Confirm it is rejected and the duplicate payment becomes `failed`.
7. Send a callback with a non-zero ResultCode or ResultCode `1032`. Confirm payment becomes `failed` or `cancelled`, not success.
8. Send a callback with a wrong amount or missing receipt. Confirm payment becomes `failed`.
9. Call `/api/mpesa-status` for a pending checkout. Confirm pending callback fallback, cancelled/failed handling, and timeout expiry after the configured number of minutes.
10. Submit a withdrawal and pay the fee. Confirm the withdrawal is `requested`, then test admin `approve`, `paid`, and `reject` actions and confirm status history is append-only.
11. Attempt client-side writes to `payments`, `unlockedUsers`, `userBalances`, and withdrawal status fields. Confirm Firestore rules deny them.
12. Attempt cross-user payment and withdrawal reads. Confirm they are denied and uid-based reads work only for the owner or admin.
13. Remove/disable the callback and wait past the timeout. Confirm pending payment status becomes `expired`.
