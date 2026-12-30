/**
 * FormForge Serverless API Handler for Vercel
 */

import { parseGoogleForm } from '../src/parser.js';
import { generateBatchDataset, datasetToCsv, parseCsvToDataset } from '../src/generator.js';
import { submitSingleResponse, dispatchBatch } from '../src/dispatcher.js';
import { GOOGLE_APPS_SCRIPT_CODE } from '../src/sheets-companion.js';
import { auditFullDataset } from '../src/auditor.js';
import { SAMPLE_MOCK_SCHEMA } from '../src/sample-schema.js';
import { validateGoogleFormUrl } from '../src/url-guard.js';

const MAX_BODY_BYTES = 10 * 1024 * 1024;

function parseBody(req) {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      throw new Error('JSON không hợp lệ');
    }
  }
  if (req.body) return req.body;
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error('Payload quá lớn (Giới hạn 10MB)'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(new Error('JSON không hợp lệ: ' + e.message));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    // 0. Sample Form
    if (pathname.endsWith('/sample-form') && req.method === 'GET') {
      return sendJson(res, 200, { success: true, formMeta: SAMPLE_MOCK_SCHEMA });
    }

    // 1. POST /api/parse
    if (pathname.endsWith('/parse') && req.method === 'POST') {
      const body = await parseBody(req);
      if (!body.url) {
        return sendJson(res, 400, { success: false, error: 'Thiếu tham số url biểu mẫu' });
      }
      try {
        validateGoogleFormUrl(body.url);
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
      if (body.url.includes('MockFormSample2026')) {
        return sendJson(res, 200, { success: true, formMeta: SAMPLE_MOCK_SCHEMA });
      }
      const formMeta = await parseGoogleForm(body.url);
      return sendJson(res, 200, { success: true, formMeta });
    }

    // 2. POST /api/generate
    if (pathname.endsWith('/generate') && req.method === 'POST') {
      const body = await parseBody(req);
      const { questions = [], count = 10, config = {} } = body;
      const safeCount = Math.min(5000, Math.max(1, parseInt(count, 10) || 10));
      const result = generateBatchDataset(questions, safeCount, config);
      return sendJson(res, 200, { success: true, ...result });
    }

    // 3. POST /api/audit-dataset
    if (pathname.endsWith('/audit-dataset') && req.method === 'POST') {
      const body = await parseBody(req);
      const { matrix = [], questions = [], constructs = {} } = body;
      const auditReport = auditFullDataset(matrix, questions, constructs);
      return sendJson(res, 200, { success: true, report: auditReport });
    }

    // 4. POST /api/import-csv
    if (pathname.endsWith('/import-csv') && req.method === 'POST') {
      const body = await parseBody(req);
      const { csvContent = '', questions = [] } = body;
      const parsed = parseCsvToDataset(csvContent, questions);
      return sendJson(res, 200, { success: true, ...parsed });
    }

    // 5. POST /api/submit-single
    if (pathname.endsWith('/submit-single') && req.method === 'POST') {
      const body = await parseBody(req);
      const { formAction, payload, fbzx, pageHistory } = body;
      try {
        validateGoogleFormUrl(formAction);
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
      if (formAction && formAction.includes('MockFormSample2026')) {
        return sendJson(res, 200, {
          success: true,
          status: 200,
          statusText: 'OK (Mock Simulated)',
          latencyMs: 150,
          timestamp: new Date().toISOString()
        });
      }
      const result = await submitSingleResponse(formAction, payload, fbzx, pageHistory);
      return sendJson(res, 200, result);
    }

    // 6. POST /api/dispatch-batch
    if (pathname.endsWith('/dispatch-batch') && req.method === 'POST') {
      const body = await parseBody(req);
      const { formAction, batch = [], fbzx, options = {}, pageHistory } = body;
      try {
        validateGoogleFormUrl(formAction);
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
      if (formAction && formAction.includes('MockFormSample2026')) {
        const results = batch.map((_, idx) => ({
          index: idx + 1,
          total: batch.length,
          success: true,
          status: 200,
          statusText: 'OK (Mock Simulated)',
          latencyMs: 120,
          timestamp: new Date().toISOString()
        }));
        return sendJson(res, 200, {
          success: true,
          total: batch.length,
          successCount: batch.length,
          failureCount: 0,
          results
        });
      }
      if (pageHistory && !options.pageHistory) {
        options.pageHistory = pageHistory;
      }
      const result = await dispatchBatch(formAction, batch, fbzx, options);
      return sendJson(res, 200, { success: true, ...result });
    }

    // 7. POST /api/export-csv
    if (pathname.endsWith('/export-csv') && req.method === 'POST') {
      const body = await parseBody(req);
      const { matrix = [] } = body;
      const csv = datasetToCsv(matrix);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Content-Disposition': 'attachment; filename="formforge_dataset.csv"'
      });
      return res.end(csv);
    }

    // 8. GET /api/gas-code
    if (pathname.endsWith('/gas-code') && req.method === 'GET') {
      return sendJson(res, 200, { success: true, code: GOOGLE_APPS_SCRIPT_CODE });
    }

    return sendJson(res, 404, { success: false, error: `Endpoint không tồn tại: ${pathname}` });
  } catch (err) {
    return sendJson(res, 500, { success: false, error: err.message || 'Lỗi xử lý máy chủ' });
  }
}
