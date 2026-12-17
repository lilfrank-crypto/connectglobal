import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const decoded = await verifyFirebaseToken(req);
    if (!decoded.admin) return res.status(403).json({ error: 'Forbidden' });
    const { uid, balance } = req.body || {};
    const nextBalance = Number(balance);
    if (!uid || !Number.isFinite(nextBalance) || nextBalance < 0) {
      return res.status(400).json({ error: 'Invalid balance' });
    }
    await getFirebaseAdmin().firestore().collection('userBalances').doc(uid).set({
      balance: nextBalance,
      updatedAt: timestampNow()
    }, { merge: true });
    return res.status(200).json({ success: true });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    console.error('Admin balance update failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
