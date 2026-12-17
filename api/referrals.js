import { FieldValue } from 'firebase-admin/firestore';
import { getFirebaseAdmin, verifyFirebaseToken, timestampNow } from './_lib/firebase-admin.js';

function requestError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function referralCodeFor(uid) {
  return uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
}

function hasAgeConfirmation(account) {
  return account?.ageConfirmed === true
    && typeof account.ageConfirmedAt?.toMillis === 'function';
}

async function resolveReferralOwner(codeOwner, code) {
  const auth = getFirebaseAdmin().auth();
  if (codeOwner?.uid && referralCodeFor(codeOwner.uid) === code) {
    try {
      return await auth.getUser(codeOwner.uid);
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
    }
  }
  if (codeOwner?.email) {
    try {
      const user = await auth.getUserByEmail(codeOwner.email);
      if (referralCodeFor(user.uid) === code) return user;
    } catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
    }
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const user = await verifyFirebaseToken(req);
    const db = getFirebaseAdmin().firestore();
    const { action, referrerCode } = req.body || {};
    const accountRef = db.collection('userAccounts').doc(user.uid);
    const accountSnap = await accountRef.get();

    if (action === 'register') {
      const code = referralCodeFor(user.uid);
      if (!code) return res.status(400).json({ error: 'Invalid account identifier' });
      const codeRef = db.collection('referralCodes').doc(code);
      await db.runTransaction(async (transaction) => {
        const codeSnap = await transaction.get(codeRef);
        const existing = codeSnap.data();
        const sameOwner = existing?.uid === user.uid
          || (!existing?.uid
            && existing?.email
            && user.email
            && existing.email.toLowerCase() === user.email.toLowerCase());
        if (codeSnap.exists && !sameOwner) {
          throw requestError(409, 'Referral code is already assigned');
        }
        transaction.set(codeRef, {
          uid: user.uid,
          email: user.email || null,
          createdAt: existing?.createdAt || timestampNow()
        }, { merge: true });
      });
      return res.status(200).json({ success: true, code });
    }

    if (!hasAgeConfirmation(accountSnap.data())) {
      return res.status(403).json({ error: 'Age confirmation is required' });
    }

    if (action !== 'claim'
      || typeof referrerCode !== 'string'
      || !/^[a-zA-Z0-9]{1,16}$/.test(referrerCode)) {
      return res.status(400).json({ error: 'Invalid referral request' });
    }

    const code = referrerCode.toUpperCase();
    const referralRef = db.collection('referrals').doc(user.uid);
    const codeRef = db.collection('referralCodes').doc(code);
    const result = await db.runTransaction(async (transaction) => {
      const [existingReferral, codeSnap] = await Promise.all([
        transaction.get(referralRef),
        transaction.get(codeRef)
      ]);
      if (existingReferral.exists) {
        return { bonusCredited: existingReferral.data().bonusCredited === true };
      }
      if (!codeSnap.exists) return { bonusCredited: false };

      const codeOwner = codeSnap.data();
      const referrer = await resolveReferralOwner(codeOwner, code);
      const referrerUid = referrer?.uid;
      if (referrerUid && codeOwner.uid !== referrerUid) {
        transaction.set(codeRef, { uid: referrerUid, email: referrer.email || codeOwner.email }, { merge: true });
      }
      if (!referrerUid || referrerUid === user.uid) return { bonusCredited: false };

      const now = timestampNow();
      transaction.create(referralRef, {
        referrerUid,
        referrerEmail: referrer.email || codeOwner.email || null,
        newUserUid: user.uid,
        newUserEmail: user.email || null,
        referrerCode: code,
        bonusCredited: true,
        createdAt: now
      });
      transaction.set(db.collection('userBalances').doc(referrerUid), {
        balance: FieldValue.increment(10),
        updatedAt: now
      }, { merge: true });
      transaction.set(db.collection('userBalances').doc(user.uid), {
        balance: FieldValue.increment(10),
        updatedAt: now
      }, { merge: true });
      return { bonusCredited: true };
    });

    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Referral request failed');
    return res.status(500).json({ error: 'Internal server error' });
  }
}
