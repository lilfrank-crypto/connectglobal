import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const decoded = await verifyFirebaseToken(req);
    if (!decoded.admin) return res.status(403).json({ error: 'Forbidden' });
    const { uid, unlocked } = req.body || {};
    if (!uid || typeof unlocked !== 'boolean') return res.status(400).json({ error: 'Invalid request' });

    await getFirebaseAdmin().firestore().collection('unlockedUsers').doc(uid).set({
      unlocked,
      updatedAt: timestampNow()
    }, { merge: true });
    return res.status(200).json({ success: true });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    console.error('Admin access update failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
