import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';
import { amountForPurpose, getDarajaConfig, normalizePhone, appendStatusHistory } from './_lib/daraja.js';
import crypto from 'node:crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const decoded = await verifyFirebaseToken(req);
    const { phone, amount } = req.body || {};
    const normalizedPhone = normalizePhone(phone);
    const withdrawalAmount = Number(amount);
    if (!Number.isFinite(withdrawalAmount) || withdrawalAmount <= 0) {
      return res.status(400).json({ error: 'Invalid withdrawal amount' });
    }

    const db = getFirebaseAdmin().firestore();
    const balanceRef = db.collection('userBalances').doc(decoded.uid);
    const withdrawalRef = db.collection('pendingWithdrawals').doc(`WD_${crypto.randomUUID()}`);
    const fee = amountForPurpose('withdrawal_fee', getDarajaConfig());

    await db.runTransaction(async (tx) => {
      const balanceSnap = await tx.get(balanceRef);
      const balance = Number(balanceSnap.data()?.balance || 0);
      if (withdrawalAmount > balance) throw new Error('Insufficient balance');

      tx.set(withdrawalRef, {
        uid: decoded.uid,
        userName: decoded.name || null,
        phone: normalizedPhone,
        amount: withdrawalAmount,
        fee,
        status: 'requested',
        statusHistory: appendStatusHistory([], 'requested'),
        feePaid: false,
        createdAt: timestampNow(),
        updatedAt: timestampNow()
      });
    });

    return res.status(200).json({ success: true, withdrawalId: withdrawalRef.id, status: 'requested' });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    if (error.message === 'Insufficient balance') return res.status(400).json({ error: error.message });
    console.error('Withdrawal request failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
