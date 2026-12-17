import admin from 'firebase-admin';

let app;

export function getFirebaseAdmin() {
  if (app) return app;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    app = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id
    });
  } else {
    app = admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID
    });
  }
  return app;
}

export function timestampNow() {
  return admin.firestore.Timestamp.now();
}

export async function verifyFirebaseToken(req) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) throw new Error('Unauthorized');
  const token = header.slice(7);
  return getFirebaseAdmin().auth().verifyIdToken(token);
}
