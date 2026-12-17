import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';
import { getDarajaConfig, getDarajaToken, appendStatusHistory, darajaTimestamp } from './_lib/daraja.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const decoded = await verifyFirebaseToken(req);
    const { checkoutRequestId } = req.body || {};
    if (!checkoutRequestId) return res.status(400).json({ error: 'CheckoutRequestID is required' });

    const db = getFirebaseAdmin().firestore();
    const paymentRef = db.collection('payments').doc(checkoutRequestId);
    const snapshot = await paymentRef.get();
    if (!snapshot.exists) return res.status(404).json({ error: 'Payment not found' });
    const payment = snapshot.data();
    if (payment.uid !== decoded.uid) return res.status(403).json({ error: 'Forbidden' });

    if (payment.status === 'success') return res.status(200).json({ status: 'success', amount: payment.amount });
    if (['failed', 'cancelled', 'expired'].includes(payment.status)) {
      return res.status(200).json({ status: payment.status, amount: payment.amount });
    }

    const config = getDarajaConfig();
    const timeoutMinutes = config.timeoutMinutes;
    const createdAt = payment.createdAt?.toDate ? payment.createdAt.toDate() : new Date(payment.createdAt || Date.now());
    if (Date.now() - createdAt.getTime() > timeoutMinutes * 60 * 1000) {
      await paymentRef.set({
        status: 'expired',
        statusHistory: appendStatusHistory(payment.statusHistory, 'expired', 'Pending timeout'),
        updatedAt: timestampNow()
      }, { merge: true });
      return res.status(200).json({ status: 'expired', amount: payment.amount });
    }

    const token = await getDarajaToken(config);
    const timestampString = darajaTimestamp();
    const password = Buffer.from(`${config.shortcode}${config.passkey}${timestampString}`).toString('base64');
    const response = await fetch(`${config.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestampString,
        CheckoutRequestID: checkoutRequestId
      })
    });
    const data = await response.json();

    if (data.ResultCode === '0') {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(paymentRef);
        const latest = snap.data();
        if (latest.status !== 'success') {
          tx.set(paymentRef, {
            status: 'success',
            statusHistory: appendStatusHistory(latest.statusHistory, 'success', 'Daraja STK Query'),
            paidAt: timestampNow(),
            updatedAt: timestampNow()
          }, { merge: true });
          if (latest.purpose === 'paywall') {
            tx.set(db.collection('unlockedUsers').doc(latest.uid), { unlocked: true, updatedAt: timestampNow() }, { merge: true });
          }
        }
      });
      return res.status(200).json({ status: 'success', amount: payment.amount });
    }

    if (String(data.ResultCode) === '1032') {
      await paymentRef.set({
        status: 'cancelled',
        statusHistory: appendStatusHistory(payment.statusHistory, 'cancelled', 'Daraja STK Query'),
        updatedAt: timestampNow()
      }, { merge: true });
      return res.status(200).json({ status: 'cancelled', amount: payment.amount });
    }

    return res.status(200).json({ status: 'pending', amount: payment.amount });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    console.error('Payment status query failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
