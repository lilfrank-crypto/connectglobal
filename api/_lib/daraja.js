import crypto from 'node:crypto';

export function getDarajaConfig() {
  const env = process.env.DARAJA_ENV || 'sandbox';
  if (!['sandbox', 'production'].includes(env)) throw new Error('Invalid DARAJA_ENV');

  const required = [
    'DARAJA_CONSUMER_KEY',
    'DARAJA_CONSUMER_SECRET',
    'DARAJA_SHORTCODE',
    'DARAJA_PARTY_B',
    'DARAJA_PASSKEY',
    'DARAJA_CALLBACK_URL',
    'DARAJA_CALLBACK_SECRET'
  ];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing Daraja environment variables`);

  return {
    env,
    baseUrl: env === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke',
    consumerKey: process.env.DARAJA_CONSUMER_KEY,
    consumerSecret: process.env.DARAJA_CONSUMER_SECRET,
    shortcode: process.env.DARAJA_SHORTCODE,
    partyB: process.env.DARAJA_PARTY_B,
    passkey: process.env.DARAJA_PASSKEY,
    transactionType: process.env.DARAJA_TRANSACTION_TYPE || 'CustomerBuyGoodsOnline',
    callbackUrl: process.env.DARAJA_CALLBACK_URL,
    callbackSecret: process.env.DARAJA_CALLBACK_SECRET,
    paywallAmount: Number(process.env.DARAJA_PAYWALL_AMOUNT || 100),
    withdrawalFeeAmount: Number(process.env.DARAJA_WITHDRAWAL_FEE_AMOUNT || 50),
    timeoutMinutes: Number(process.env.DARAJA_PAYMENT_TIMEOUT_MINUTES || 30)
  };
}

export function normalizePhone(phone) {
  let value = String(phone || '').replace(/\D/g, '');
  if (value.startsWith('0')) value = `254${value.slice(1)}`;
  if (!value.startsWith('254')) value = `254${value}`;
  if (!/^254\d{9}$/.test(value)) throw new Error('Invalid Safaricom phone number');
  return value;
}

export function amountForPurpose(purpose, config) {
  if (purpose === 'paywall') return config.paywallAmount;
  if (purpose === 'withdrawal_fee') return config.withdrawalFeeAmount;
  throw new Error('Invalid payment purpose');
}

export async function getDarajaToken(config) {
  const auth = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
  const response = await fetch(`${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` }
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error('Daraja authentication failed');
  return data.access_token;
}

export function darajaTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

export function callbackContainsSecret(req, secret) {
  const url = String(req.url || '');
  const querySecret = req.query?.secret;
  return url.includes(secret) || querySecret === secret;
}

export function appendStatusHistory(existing, status, reason) {
  const history = Array.isArray(existing) ? existing : [];
  return [...history, { status, at: new Date().toISOString(), ...(reason ? { reason } : {}) }];
}

export function randomPaymentId() {
  return `PAY_${crypto.randomUUID()}`;
}
