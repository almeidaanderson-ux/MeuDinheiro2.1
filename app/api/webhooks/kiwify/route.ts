import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  project_id?: string;
}

interface KiwifyWebhookPayload {
  order_id?: string;
  order_status?: string;
  webhook_event_type?: string;
  Product?: {
    product_id?: string;
    product_name?: string;
  };
  Customer?: {
    full_name?: string;
    email?: string;
  };
  Subscription?: {
    status?: string;
  };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function verifyKiwifySignature(req: NextRequest, rawBody: string, secret: string): boolean {
  const querySig = req.nextUrl.searchParams.get('signature') || '';
  const headerSig = req.headers.get('x-kiwify-signature') || '';
  const providedSig = (querySig || headerSig).trim().toLowerCase();

  if (providedSig) {
    const expectedHmac = crypto
      .createHmac('sha1', secret)
      .update(rawBody, 'utf8')
      .digest('hex')
      .toLowerCase();
    if (timingSafeEqualHex(providedSig, expectedHmac)) {
      return true;
    }
  }

  const queryToken = req.nextUrl.searchParams.get('token') || '';
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const candidateToken = (queryToken || bearerToken).trim();

  if (candidateToken) {
    return timingSafeEqualHex(sha256Hex(candidateToken), sha256Hex(secret));
  }

  return false;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getGoogleAccessToken(sa: ServiceAccountKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 300,
      iat: now,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!tokenRes.ok) {
    throw new Error('Failed to authenticate service account with Google OAuth2.');
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error('Missing access_token from Google OAuth2 response.');
  }
  return tokenJson.access_token;
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'kiwify-webhook',
    configured: Boolean(process.env.KIWIFY_WEBHOOK_TOKEN && process.env.FIREBASE_SERVICE_ACCOUNT_KEY),
  });
}

export async function POST(req: NextRequest) {
  const webhookToken = (process.env.KIWIFY_WEBHOOK_TOKEN || '').trim();
  const rawServiceAccount = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim();

  if (!webhookToken || !rawServiceAccount) {
    return NextResponse.json(
      {
        error:
          'Webhook Kiwify ainda não configurado no servidor (defina KIWIFY_WEBHOOK_TOKEN e FIREBASE_SERVICE_ACCOUNT_KEY nas variáveis de ambiente).',
      },
      { status: 503 }
    );
  }

  let rawBody = '';
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  if (!rawBody || rawBody.length > 100_000) {
    return NextResponse.json({ error: 'Payload vazio ou excede o limite.' }, { status: 400 });
  }

  if (!verifyKiwifySignature(req, rawBody, webhookToken)) {
    return NextResponse.json({ error: 'Assinatura Kiwify inválida.' }, { status: 401 });
  }

  let payload: KiwifyWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as KiwifyWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const rawEmail =
    typeof payload.Customer?.email === 'string'
      ? payload.Customer.email.trim().toLowerCase().slice(0, 160)
      : '';
  if (!rawEmail || !rawEmail.includes('@')) {
    return NextResponse.json({ error: 'E-mail do comprador ausente ou inválido.' }, { status: 400 });
  }

  const fullName =
    typeof payload.Customer?.full_name === 'string' && payload.Customer.full_name.trim().length > 0
      ? payload.Customer.full_name.trim().slice(0, 120)
      : rawEmail.split('@')[0].slice(0, 120);

  const eventType = String(payload.webhook_event_type || '').toLowerCase();
  const orderStatus = String(payload.order_status || '').toLowerCase();
  const subStatus = String(payload.Subscription?.status || '').toLowerCase();

  const shouldActivate =
    eventType === 'order_approved' ||
    eventType === 'subscription_renewed' ||
    orderStatus === 'paid' ||
    subStatus === 'active';

  const shouldDeactivate =
    eventType === 'order_refunded' ||
    eventType === 'order_chargeback' ||
    eventType === 'subscription_canceled' ||
    eventType === 'subscription_late' ||
    orderStatus === 'refunded' ||
    orderStatus === 'chargedback' ||
    subStatus === 'canceled';

  if (!shouldActivate && !shouldDeactivate) {
    return NextResponse.json({ received: true, ignored: true, status: orderStatus || eventType });
  }

  let serviceAccount: ServiceAccountKey;
  try {
    serviceAccount = JSON.parse(rawServiceAccount) as ServiceAccountKey;
    if (!serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('Incomplete service account JSON');
    }
  } catch {
    return NextResponse.json({ error: 'Configuração de credencial do servidor inválida.' }, { status: 500 });
  }

  const projectId = serviceAccount.project_id || firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docId = `kiwify_${sha256Hex(rawEmail).slice(0, 24)}`;
  const nowIso = new Date().toISOString();
  const productName =
    typeof payload.Product?.product_name === 'string'
      ? payload.Product.product_name.trim().slice(0, 80)
      : 'Meu Dinheiro 2.1';
  const orderId =
    typeof payload.order_id === 'string' ? payload.order_id.trim().slice(0, 48) : 'sem-id';
  const notes = `Kiwify (${eventType || orderStatus}): ${productName} · Pedido ${orderId}`.slice(
    0,
    240
  );

  try {
    const accessToken = await getGoogleAccessToken(serviceAccount);
    const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(
      databaseId
    )}/documents/access_permissions/${encodeURIComponent(docId)}`;

    const updateMask = [
      'email',
      'fullName',
      'role',
      'canEditBudget',
      'canManageGoals',
      'canExport',
      'canManagePermissions',
      'active',
      'notes',
      'createdBy',
      'createdAt',
      'updatedAt',
    ]
      .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
      .join('&');

    const active = shouldActivate && !shouldDeactivate;

    const firestoreRes = await fetch(`${baseDocUrl}?${updateMask}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          email: { stringValue: rawEmail },
          fullName: { stringValue: fullName },
          role: { stringValue: 'editor' },
          canEditBudget: { booleanValue: active },
          canManageGoals: { booleanValue: active },
          canExport: { booleanValue: active },
          canManagePermissions: { booleanValue: false },
          active: { booleanValue: active },
          notes: { stringValue: notes },
          createdBy: { stringValue: 'kiwify_webhook' },
          createdAt: { timestampValue: nowIso },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    });

    if (!firestoreRes.ok) {
      return NextResponse.json(
        { error: 'Não foi possível atualizar a licença no banco de dados.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      received: true,
      email: rawEmail,
      active,
      docId,
    });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao processar liberação na Kiwify.' },
      { status: 500 }
    );
  }
}
