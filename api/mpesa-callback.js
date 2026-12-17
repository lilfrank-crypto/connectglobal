import { getFirebaseAdmin, timestampNow } from './_lib/firebase-admin.js';
import { callbackContainsSecret, getDarajaConfig, appendStatusHistory } from './_lib/daraja.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    const config = getDarajaConfig();
    if (!callbackContainsSecret(req, config.callbackSecret)) return res.status(403).json({ received: false });

    const callback = req.body?.Body?.stkCallback;
    if (!callback?.CheckoutRequestID) return res.status(200).json({ received: true });

    const checkoutId = callback.CheckoutRequestID;
    const db = getFirebaseAdmin().firestore();
    const paymentRef = db.collection('payments').doc(checkoutId);

    await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(paymentRef);
      if (!snapshot.exists) return;
      const payment = snapshot.data();
      if (payment.status === 'success') return;

      const items = callback.CallbackMetadata?.Item || [];
      const amountItem = items.find((item) => item.Name === 'Amount');
      const receiptItem = items.find((item) => item.Name === 'MpesaReceiptNumber');
      const callbackAmount = Number(amountItem?.Value);
      const receipt = receiptItem?.Value ? String(receiptItem.Value) : null;

      if (callback.ResultCode !== 0) {
        const status = Number(callback.ResultCode) === 1032 ? 'cancelled' : 'failed';
        tx.set(paymentRef, {
          status,
          statusHistory: appendStatusHistory(payment.statusHistory, status, 'Daraja ResultCode'),
          updatedAt: timestampNow()
        }, { merge: true });
        return;
      }

      if (!receipt || !Number.isFinite(callbackAmount) || callbackAmount !== Number(payment.amount)) {
        tx.set(paymentRef, {
          status: 'failed',
          statusHistory: appendStatusHistory(payment.statusHistory, 'failed', 'Receipt or amount validation failed'),
          updatedAt: timestampNow()
        }, { merge: true });
        return;
      }

      tx.create(db.collection('mpesaReceipts').doc(receipt), {
        uid: payment.uid,
        checkoutRequestId: checkoutId,
        createdAt: timestampNow()
      });
      tx.set(paymentRef, {
        status: 'success',
        mpesaReceiptNumber: receipt,
        statusHistory: appendStatusHistory(payment.statusHistory, 'success'),
        paidAt: timestampNow(),
        updatedAt: timestampNow()
      }, { merge: true });

      if (payment.purpose === 'paywall') {
        tx.set(db.collection('unlockedUsers').doc(payment.uid), {
          unlocked: true,
          updatedAt: timestampNow()
        }, { merge: true });
      }
      if (payment.purpose === 'withdrawal_fee' && payment.withdrawalId) {
        tx.set(db.collection('pendingWithdrawals').doc(payment.withdrawalId), {
          status: 'requested',
          statusHistory: appendStatusHistory(payment.withdrawalStatusHistory, 'requested'),
          feePaid: true,
          updatedAt: timestampNow()
        }, { merge: true });
      }
    }).catch(async (error) => {
      if (!String(error.message).includes('Already exists')) throw error;
      await paymentRef.set({
        status: 'failed',
        statusHistory: appendStatusHistory([], 'failed', 'Receipt already used'),
        updatedAt: timestampNow()
      }, { merge: true });
    });

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('Daraja callback rejected');
    return res.status(200).json({ received: true });
  }
}
