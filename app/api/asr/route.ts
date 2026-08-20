import { NextResponse } from 'next/server';
import crypto from 'node:crypto';

// 腾讯云一句话识别（TC3-HMAC-SHA256 签名，零 Node 依赖）
async function tencentSentenceRecognition(
  audio: Uint8Array,
  format: string,
  secretId: string,
  secretKey: string
): Promise<string> {
  const service = 'asr';
  const host = 'asr.tencentcloudapi.com';
  const action = 'SentenceRecognition';
  const version = '2019-06-14';
  const algo = 'TC3-HMAC-SHA256';

  const payload = {
    EngSerViceType: '16k_zh',
    SourceType: 1, // 1 = 音频数据（base64）
    VoiceFormat: format,
    UsrAudioKey: 'ai-interview-' + Date.now(),
    Data: Buffer.from(audio).toString('base64'),
    DataLen: audio.byteLength,
  };
  const body = JSON.stringify(payload);

  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10); // YYYY-MM-DD UTC

  // CanonicalRequest
  const canonicalHeaders =
    'content-type:application/json; charset=utf-8\n' +
    `host:${host}\n` +
    `x-tc-action:${action.toLowerCase()}\n`;
  const signedHeaders = 'content-type;host;x-tc-action';
  const hashedPayload = crypto.createHash('sha256').update(body).digest('hex');
  const canonicalRequest =
    `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${hashedPayload}`;

  // StringToSign：关键修复 —— credential scope 只有 3 段（Date/Service/tc3_request），
  // 不含 Region（Region 由全局 endpoint asr.tencentcloudapi.com 内部处理，不参与签名计算）
  const credentialScope = `${date}/${service}/tc3_request`;
  const hashedCanonical = crypto.createHash('sha256').update(canonicalRequest).digest('hex');
  const stringToSign =
    `${algo}\n${timestamp}\n${credentialScope}\n${hashedCanonical}`;

  // Signature: 链式 HMAC-SHA256
  const secretDate = crypto.createHmac('sha256', 'TC3' + secretKey).update(date).digest();
  const secretService = crypto.createHmac('sha256', secretDate).update(service).digest();
  const secretSigning = crypto.createHmac('sha256', secretService).update('tc3_request').digest();
  const signature = crypto.createHmac('sha256', secretSigning).update(stringToSign).digest('hex');

  // Authorization header
  const authorization =
    `${algo} Credential=${secretId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}/`, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json; charset=utf-8',
      Host: host,
      'X-TC-Action': action,
      'X-TC-Version': version,
      'X-TC-Timestamp': String(timestamp),
    },
    body,
  });

  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`腾讯云返回非 JSON（HTTP ${res.status}）: ${text.slice(0, 200)}`);
  }

  if (json.Response?.Error) {
    throw new Error(
      `腾讯云 ASR 错误 [${json.Response.Error.Code}]: ${json.Response.Error.Message}`
    );
  }

  return json.Response?.Result || '';
}

export async function POST(request: Request) {
  try {
    const secretId = process.env.TENCENT_ASR_SECRET_ID?.trim();
    const secretKey = process.env.TENCENT_ASR_SECRET_KEY?.trim();

    if (!secretId || !secretKey) {
      return NextResponse.json(
        {
          error: '腾讯云 ASR 密钥未配置。请在 .env.local 设置 TENCENT_ASR_SECRET_ID 和 TENCENT_ASR_SECRET_KEY',
          code: 'NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const form = await request.formData();
    const audio = form.get('audio');
    const format = String(form.get('format') || 'ogg-opus');

    if (!audio || typeof audio === 'string') {
      return NextResponse.json({ error: '缺少 audio 文件' }, { status: 400 });
    }

    const bytes = new Uint8Array(await (audio as Blob).arrayBuffer());
    if (bytes.byteLength === 0) {
      return NextResponse.json({ error: '空音频' }, { status: 400 });
    }
    if (bytes.byteLength > 3 * 1024 * 1024) {
      return NextResponse.json({ error: '音频超过 3MB 上限（≤60秒）' }, { status: 413 });
    }

    const text = await tencentSentenceRecognition(bytes, format, secretId, secretKey);
    return NextResponse.json({ text });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'ASR 识别失败' },
      { status: 500 }
    );
  }
}