import crypto from 'node:crypto';
import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';
import {
  amountForPurpose,
  darajaTimestamp,
  getDarajaConfig,
  getDarajaToken,
  normalizePhone,
  appendStatusHistory,
  randomPaymentId
} from './_lib/daraja.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const decoded = await verifyFirebaseToken(req);
    const config = getDarajaConfig();
    const { phone, purpose, withdrawalId } = req.body || {};
    const normalizedPhone = normalizePhone(phone);
    const amount = amountForPurpose(purpose, config);
    const db = getFirebaseAdmin().firestore();
    if (purpose === 'withdrawal_fee') {
      if (!withdrawalId) return res.status(400).json({ error: 'Withdrawal ID is required' });
      const withdrawal = await db.collection('pendingWithdrawals').doc(withdrawalId).get();
      if (!withdrawal.exists || withdrawal.data().uid !== decoded.uid) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    const placeholderId = randomPaymentId();
    const now = timestampNow();

    await db.collection('payments').doc(placeholderId).set({
      uid: decoded.uid,
      phone: normalizedPhone,
      amount,
      purpose,
      status: 'pending',
      statusHistory: appendStatusHistory([], 'pending'),
      ...(purpose === 'withdrawal_fee' ? { withdrawalId } : {}),
      createdAt: now,
      updatedAt: now
    });

    const token = await getDarajaToken(config);
    const timestamp = darajaTimestamp();
    const password = Buffer.from(`${config.shortcode}${config.passkey}${timestamp}`).toString('base64');
    const callbackUrl = config.callbackUrl.includes('?')
      ? `${config.callbackUrl}&secret=${encodeURIComponent(config.callbackSecret)}`
      : `${config.callbackUrl}?secret=${encodeURIComponent(config.callbackSecret)}`;

    const response = await fetch(`${config.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: config.transactionType,
        Amount: amount,
        PartyA: normalizedPhone,
        PartyB: config.partyB,
        PhoneNumber: normalizedPhone,
        CallBackURL: callbackUrl,
        AccountReference: placeholderId,
        TransactionDesc: purpose === 'paywall' ? 'Unlock full access' : 'Withdrawal fee'
      })
    });
    const data = await response.json();

    if (!response.ok || data.ResponseCode !== '0' || !data.CheckoutRequestID) {
      await db.collection('payments').doc(placeholderId).set({
        status: 'failed',
        statusHistory: appendStatusHistory([{ status: 'pending', at: now.toDate().toISOString() }], 'failed', 'STK request rejected'),
        updatedAt: timestampNow()
      }, { merge: true });
      return res.status(502).json({ error: 'Payment request failed' });
    }

    const checkoutId = data.CheckoutRequestID;
    await db.runTransaction(async (tx) => {
      const placeholder = await tx.get(db.collection('payments').doc(placeholderId));
      tx.set(db.collection('payments').doc(checkoutId), {
        ...placeholder.data(),
        checkoutRequestId: checkoutId,
        merchantRequestId: data.MerchantRequestID || null,
        updatedAt: timestampNow()
      });
      tx.delete(db.collection('payments').doc(placeholderId));
    });

    return res.status(200).json({ success: true, checkoutRequestId: checkoutId, status: 'pending', amount });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    if (/phone|purpose|environment|variables/i.test(error.message)) return res.status(400).json({ error: 'Invalid payment request' });
    console.error('STK push failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
