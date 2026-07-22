/**
 * Vercel Serverless Function — 数据同步 API
 *
 * POST /api/sync?userId=xxx → 上传数据（覆盖）
 * GET  /api/sync?userId=xxx  → 下载该用户所有数据
 *
 * 数据存储：Vercel Blob（每个用户一个 JSON 文件）
 * userId 传参方式：前端用户输入「同步码」后 SHA-256 哈希生成
 */

import { put, get } from '@vercel/blob';

const BLOB_PREFIX = 'a4paper-sync/v1';

export default async function handler(req, res) {
  // 设置 CORS 头（允许前端 fetch）
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const searchParams = new URL(req.url || '', `http://${req.headers.host}`).searchParams;
    const userId = req.method === 'POST'
      ? (req.body?.userId || searchParams.get('userId'))
      : searchParams.get('userId');

    if (!userId) {
      res.status(400).json({ success: false, error: '缺少 userId 参数' });
      return;
    }

    if (req.method === 'POST') {
      // === 上传 ===
      const { data } = req.body || {};
      if (!data) {
        res.status(400).json({ success: false, error: '缺少 data 字段' });
        return;
      }

      const blobKey = `${BLOB_PREFIX}/${userId}.json`;
      await put(blobKey, JSON.stringify(data), {
        access: 'public',
        contentType: 'application/json',
        addRandomSuffix: false,
      });

      console.log(`[SYNC-UPLOAD] userId=${userId}, size=${JSON.stringify(data).length}B`);
      res.json({ success: true });
    } else if (req.method === 'GET') {
      // === 下载 ===
      const blobKey = `${BLOB_PREFIX}/${userId}.json`;

      try {
        const blobResult = await get(blobKey);
        if (!blobResult) {
          res.status(200).json({ success: true, data: null });
          return;
        }

        // 读取 blob 内容
        const text = await blobResult.text();
        const data = JSON.parse(text);
        res.status(200).json({ success: true, data });
      } catch (err) {
        // 文件不存在 → 无数据
        if (err.statusCode === 404) {
          res.status(200).json({ success: true, data: null });
          return;
        }
        throw err;
      }
    } else {
      res.status(405).json({ success: false, error: '不支持的方法' });
    }
  } catch (err) {
    console.error('[SYNC-ERROR]', err);
    res.status(500).json({ success: false, error: String(err.message || err) });
  }
}
