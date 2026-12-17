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

## Trust and safety test checklist

1. Sign up with the 18+ checkbox unchecked. Confirm signup is rejected; check it and confirm a `userAccounts/{uid}` age attestation is written with a server timestamp. Sign in with an older account without an attestation and confirm chat remains gated until age is confirmed; direct Firestore conversation writes without an attestation must also be denied.
2. Inspect every built-in profile card, profile detail, and chat header. Confirm each identifies the character as fictional and none shows a verified badge or invented follower/post counts.
3. Start the first chat on a new account. Confirm the notice says the character is fictional and replies may come from the ConnectGlobal team; accept it and confirm it is not shown again for that account.
4. Report both a profile and a message using each allowed reason. Confirm the reporter can see their own reports, admins can see report context, and non-admins cannot resolve or edit reports.
5. Block a profile and try sending a text and a photo. Confirm both are blocked in the UI and direct Firestore appends from either side are denied. Unblock and confirm messaging can resume.
6. Suspend a test account from the admin Moderation tab. Confirm the status is persisted at `userStatus/{uid}` and direct Firestore conversation creation/appends are denied. Restore it and confirm sending is allowed again.
7. Sign in to the admin page with an account that has the Firebase `admin` custom claim and confirm moderation works. Sign in without that claim and confirm access is denied.
8. Submit an account deletion request. Confirm it is stored under the requester UID, appears in admin moderation, and the admin can mark it reviewed. Verify actual Auth-account/data deletion is handled manually; review does not itself erase the account.
9. Open the Privacy Notice and Terms from signup, the app footer, and the account page. Confirm both pages are labeled drafts pending legal review and cover the Kenyan Data Protection Act, 2019, M-Pesa, chat/report storage, retention, and deletion requests.
10. Use names, bios, chat messages, report details, and admin-visible transaction values containing `<script>alert(1)</script>` and quotes. Confirm rendered text remains inert and image URLs reject non-HTTP(S) schemes.
11. Create a new conversation and confirm its document ID is based on the Firebase uid and profile ID, reads are queried by uid, and admin replies update that same document. Verify any legacy conversation that lacks `userId` is migrated before relying on it; it cannot be written under the new ownership rules.
12. Register a referral code and claim it from another age-confirmed account. Confirm referral records and balances are keyed by UID, both KSh 10 increments occur once, and direct client writes to `referrals`, `referralCodes`, or `userBalances` are denied. Retry the claim and confirm no duplicate credit; migrate pre-existing email-keyed referral and balance records before relying on their old totals.
