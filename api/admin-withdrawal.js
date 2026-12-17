import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';
import { appendStatusHistory } from './_lib/daraja.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const decoded = await verifyFirebaseToken(req);
    if (!decoded.admin) return res.status(403).json({ error: 'Forbidden' });
    const { withdrawalId, action } = req.body || {};
    if (!withdrawalId || !['approve', 'reject', 'paid'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }

    const db = getFirebaseAdmin().firestore();
    const withdrawalRef = db.collection('pendingWithdrawals').doc(withdrawalId);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(withdrawalRef);
      if (!snap.exists) throw new Error('Withdrawal not found');
      const withdrawal = snap.data();
      const status = action === 'approve' ? 'approved' : action === 'paid' ? 'paid' : 'rejected';

      if (action === 'approve') {
        const balanceRef = db.collection('userBalances').doc(withdrawal.uid);
        const balanceSnap = await tx.get(balanceRef);
        const current = Number(balanceSnap.data()?.balance || 0);
        const next = Math.max(0, current - Number(withdrawal.amount));
        tx.set(balanceRef, {
          balance: next,
          updatedAt: timestampNow()
        }, { merge: true });
      }

      tx.set(withdrawalRef, {
        status,
        statusHistory: appendStatusHistory(withdrawal.statusHistory, status),
        updatedAt: timestampNow()
      }, { merge: true });
    });

    return res.status(200).json({ success: true, status: action === 'approve' ? 'approved' : action === 'paid' ? 'paid' : 'rejected' });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    if (error.message === 'Forbidden') return res.status(403).json({ error: 'Forbidden' });
    console.error('Withdrawal action failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
