import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const s3 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { action, key, contentType } = req.body;
    if (!key) return res.status(400).json({ error: 'Thiếu key (đường dẫn file)' });

    const bucket = process.env.R2_BUCKET;

    if (action === 'upload') {
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType || 'application/octet-stream',
      });
      const url = await getSignedUrl(s3, command, { expiresIn: 300 }); // 5 phút
      return res.status(200).json({ url, key });
    }

    if (action === 'view') {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      });
      const url = await getSignedUrl(s3, command, { expiresIn: 600 }); // 10 phút
      return res.status(200).json({ url });
    }

    return res.status(400).json({ error: 'action không hợp lệ' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
