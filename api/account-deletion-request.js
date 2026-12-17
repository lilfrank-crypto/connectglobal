import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const user = await verifyFirebaseToken(req);
    const db = getFirebaseAdmin().firestore();
    const ref = db.collection('accountDeletionRequests').doc(user.uid);
    const existing = await ref.get();
    if (existing.exists && existing.data().status === 'requested') {
      return res.status(200).json({ success: true, status: 'requested' });
    }
    await ref.set({
      uid: user.uid,
      email: user.email || null,
      status: 'requested',
      requestedAt: timestampNow(),
      updatedAt: timestampNow()
    });
    return res.status(200).json({ success: true, status: 'requested' });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    console.error('Account deletion request failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
