/**
 * ScanPageV2 — v2 扫描文章生词提取页（调后端 Python 提取荧光笔高亮）
 *
 * 区别 vs ScanPage.tsx:
 * - 不再前端 OCR，而是调后端 /api/scan_v2
 * - 后端用 Tesseract 本地版（更快、更准）+ PyMuPDF 颜色检测
 * - 支持荧光笔高亮颜色统计
 * - 支持语言检测
 */

import { useRef, useState, useCallback, useEffect } from 'react';
import type { Word } from '../types';
import { addScannedBook } from '../data/scannedBookStore';
import { reviewWordsAI, getApiKey, type AIReviewResult } from '../ai/reviewWords';

type ScanPhase = 'upload' | 'processing' | 'review' | 'ai-reviewing' | 'ai-results' | 'done';

interface HighlightDetail {
  page: number;
  crop: number;
  text: string;
  words: string[];
  language: string;
}

interface ScanResult {
  success: boolean;
  method: string;
  annotation_count: number;
  pages: number;
  unique_words_raw: number;
  unique_words_valid: number;
  word_list_valid: string[];
  discarded: string[];
  details: HighlightDetail[];
  error?: string;
}

interface HighlightCandidate {
  word: string;
  selected: boolean;
}

export function ScanPageV2({ onBack }: { onBack: () => void }) {
  const [phase, setPhase] = useState<ScanPhase>('upload');
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [candidates, setCandidates] = useState<HighlightCandidate[]>([]);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [bookName, setBookName] = useState('');
  const [sourceFileName, setSourceFileName] = useState('');
  const [createdBookTitle, setCreatedBookTitle] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const processingRef = useRef(false);

  // AI 审核相关
  const [aiResults, setAiResults] = useState<AIReviewResult[]>([]);
  const [aiProgress, setAiProgress] = useState({ done: 0, total: 0 });
  const [aiApiKey, setAiApiKey] = useState(() => getApiKey());

  // ===== API 基础地址 =====
  const API_BASE = 'http://localhost:3001';

  // ===== 选择文件 → 调后端 =====
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (processingRef.current) return;
    processingRef.current = true;

    setErrorMsg('');
    setPhase('processing');
    setProgress(10);
    setProgressText('正在准备文件...');
    setSourceFileName(file.name);

    // 把文件保存到临时位置，方便 Python 读取
    const ext = file.name.endsWith('.pdf') ? '.pdf' : file.name.match(/\.\w+$/)?.[0] || '.pdf';
    const tempPath = `D:\\a4-paper\\backend\\_upload_${Date.now()}${ext}`;

    try {
      // 保存文件到磁盘
      setProgress(20);
      setProgressText('正在保存文件...');
      const buf = await file.arrayBuffer();
      const uint8 = new Uint8Array(buf);

      // 用 fetch 把文件传给后端
      const formData = new FormData();
      formData.append('pdf', file);

      setProgress(30);
      setProgressText('正在上传文件...');

      // 先上传，再让后端处理
      const uploadResp = await fetch(`${API_BASE}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!uploadResp.ok) {
        throw new Error(`上传失败: ${uploadResp.status}`);
      }

      const uploadData = await uploadResp.json();
      if (!uploadData.success) {
        throw new Error(uploadData.error || '上传失败');
      }

      const serverPdfPath = uploadData.pdfPath;

      setProgress(40);
      setProgressText('正在调用 OCR 提取荧光笔高亮...');

      // 调用扫描
      const scanResp = await fetch(`${API_BASE}/api/scan_v2`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfPath: serverPdfPath }),
      });

      if (!scanResp.ok) {
        const errText = await scanResp.text();
        throw new Error(`扫描失败 (${scanResp.status}): ${errText.slice(0, 200)}`);
      }

      const data: ScanResult = await scanResp.json();

      if (!data.success) {
        throw new Error(data.error || '扫描返回失败');
      }

      setProgress(90);
      setProgressText('提取完成，正在整理单词...');

      setResult(data);

      // 提取候选单词
      const wordSet = new Map<string, boolean>();
      if (data.word_list_valid && data.word_list_valid.length > 0) {
        // 使用 word_list_valid（去重有效词列表）
        for (const w of data.word_list_valid) {
          if (!wordSet.has(w)) wordSet.set(w, true);
        }
      } else if (data.details) {
        // 从 details 中提取
        for (const d of data.details) {
          for (const w of d.words) {
            if (!wordSet.has(w)) wordSet.set(w, true);
          }
        }
      }

      const found: HighlightCandidate[] = [...wordSet.keys()]
        .filter(w => w.length >= 2)
        .sort((a, b) => b.length - a.length)
        .map(w => ({ word: w, selected: true }));

      setCandidates(found);
      setProgress(100);
      setProgressText(
        found.length > 0
          ? `✅ 提取完成：${found.length} 个单词（共 ${data.annotation_count} 个高亮区域）`
          : '⚠️ 未检测到荧光笔高亮单词'
      );
      setPhase('review');

    } catch (err) {
      const msg = err instanceof Error ? err.message : '未知错误';
      console.error('[ScanPageV2] 错误:', err);
      setErrorMsg(msg);
      setProgressText(`❌ ${msg}`);
      setTimeout(() => {
        setPhase('upload');
        processingRef.current = false;
      }, 4000);
    } finally {
      processingRef.current = false;
    }
  };

  const toggleCandidate = useCallback((idx: number) => {
    setCandidates(prev => prev.map((c, i) => i === idx ? { ...c, selected: !c.selected } : c));
  }, []);

  // ===== AI 审核 =====
  const handleAiReview = useCallback(async () => {
    // 检查 API Key
    let key = aiApiKey;
    if (!key) {
      const input = prompt('请输入 DeepSeek API Key：');
      if (!input) return;
      key = input.trim();
      if (!key) return;
      localStorage.setItem('wordsense_api_key', key);
      setAiApiKey(key);
    }

    setPhase('ai-reviewing');
    setAiProgress({ done: 0, total: candidates.length });

    try {
      const results = await reviewWordsAI(
        candidates.map(c => c.word),
        key,
        (done, total) => setAiProgress({ done, total }),
      );

      setAiResults(results);
      setPhase('ai-results');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '未知错误';
      alert(`AI 审核失败：${msg}`);
      setPhase('review');
    }
  }, [candidates, aiApiKey]);

  /** 应用 AI 审核结果：更新候选词列表 */
  const applyAiResults = useCallback(() => {
    setCandidates(prev => {
      const resultMap = new Map(aiResults.map(r => [r.word, r]));
      const newList = prev.map(c => {
        const ai = resultMap.get(c.word);
        if (!ai) return c;

        if (ai.status === 'noise') {
          return { ...c, selected: false };
        }
        if (ai.status === 'corrected' && ai.correctedWord) {
          return { word: ai.correctedWord, selected: true };
        }
        return c; // valid 保持不变
      });

      // 去重（纠正后可能冲突）
      const seen = new Set<string>();
      return newList.filter(c => {
        const key = c.word.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    });
    setPhase('review');
  }, [aiResults]);

  const handleAddWord = useCallback(() => {
    const word = prompt('输入要添加的单词：');
    if (word && word.trim()) {
      setCandidates(prev => [...prev, {
        word: word.trim().toLowerCase(),
        selected: true,
      }]);
    }
  }, []);

  const handleCreateBook = useCallback(() => {
    const name = bookName.trim() || sourceFileName.replace(/\.[^.]+$/, '') + ' 生词';
    const selectedWords = candidates.filter(c => c.selected);
    const words: Word[] = selectedWords.map((c, i) => ({
      id: `scanned_${Date.now()}_${i}`,
      word: c.word,
      pos: '',
      definition: '',
      coreConcept: '',
      examples: [],
      collocations: [],
    }));
    const book = addScannedBook(name, words, sourceFileName);
    setCreatedBookTitle(book.title);
    setPhase('done');
  }, [bookName, candidates, sourceFileName]);

  // ===== 高亮区域详情表格 =====
  const renderDetails = () => {
    if (!result?.details || result.details.length === 0) return null;
    return (
      <details className="scan-details-section">
        <summary>📊 高亮区域详情（{result.details.length} 个区域）</summary>
        <div className="scan-details-table-wrap">
          <table className="scan-details-table">
            <thead>
              <tr>
                <th>#</th>
                <th>页</th>
                <th>区域</th>
                <th>单词数</th>
                <th>语言</th>
                <th>文字预览</th>
              </tr>
            </thead>
            <tbody>
              {result.details.map((d, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{d.page}</td>
                  <td>{d.crop + 1}</td>
                  <td>{d.words?.length || 0}</td>
                  <td>{d.language || '—'}</td>
                  <td className="scan-details-text">
                    {(d.text || '').slice(0, 80)}
                    {(d.text || '').length > 80 ? '...' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    );
  };

  // ===== 渲染 =====
  return (
    <div className="scan-page">
      <div className="scan-navbar">
        <button className="nav-back-btn" onClick={onBack}>← 返回首页</button>
        <span className="scan-nav-title">📄 扫描文章生词（v2 后端引擎）</span>
      </div>

      <div className="scan-content">
        {phase === 'upload' && (
          <div className="scan-upload-zone">
            <div className="scan-upload-icon">📷</div>
            <p className="scan-upload-text">上传 PDF 扫描件</p>
            <p className="scan-upload-hint">
              荧光笔高亮 → 后端 Python OCR 提取单词
              <br />
              支持黄色/粉色/蓝色/绿色高亮
            </p>
            <label className="scan-upload-btn">
              选择 PDF 文件
              <input
                type="file"
                accept=".pdf"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />
            </label>
            {errorMsg && (
              <div className="scan-error-box">
                <p>⚠️ {errorMsg}</p>
                <p className="scan-error-hint">
                  提示：请确保后端服务已启动（在 terminal 运行 <code>node backend/server.js</code>）
                </p>
              </div>
            )}
          </div>
        )}

        {phase === 'processing' && (
          <div className="scan-processing">
            <div className="scan-spinner" />
            <p className="scan-progress-text">{progressText}</p>
            <div className="scan-progress-bar">
              <div className="scan-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <p className="scan-progress-pct">{progress}%</p>
          </div>
        )}

        {phase === 'review' && (
          <div className="scan-review">
            <div className="scan-review-header">
              <h2>检测到 {candidates.length} 个荧光笔标注词</h2>
              {result && (
                <div className="scan-review-meta">
                  <span className="scan-meta-badge">方法: {result.method}</span>
                  <span className="scan-meta-badge">高亮区域: {result.annotation_count}</span>
                  {result.pages && <span className="scan-meta-badge">页数: {result.pages}</span>}
                </div>
              )}
              <p className="scan-review-hint">
                勾选要收入词书的单词，可手动添加
              </p>
            </div>

            <div className="scan-candidate-list">
              {candidates.map((c, i) => (
                <label key={i} className={`scan-candidate-item ${c.selected ? 'selected' : ''}`}>
                  <input type="checkbox" checked={c.selected} onChange={() => toggleCandidate(i)} />
                  <span className="scan-candidate-word">{c.word}</span>
                </label>
              ))}
            </div>

            {renderDetails()}

            <div className="scan-ai-section">
              <button className="scan-ai-btn" onClick={handleAiReview}>
                🤖 AI 审核纠错
              </button>
              <p className="scan-ai-hint">
                自动过滤初中简单词 + 短词，再调 DeepSeek 过滤噪音、纠正拼写
              </p>
            </div>

            <button className="scan-add-word-btn" onClick={handleAddWord}>+ 手动添加单词</button>

            <div className="scan-book-name-section">
              <label className="scan-book-name-label">词书名称：</label>
              <input
                className="scan-book-name-input"
                type="text"
                value={bookName}
                onChange={e => setBookName(e.target.value)}
                placeholder={`默认：${sourceFileName.replace(/\.[^.]+$/, '')} 生词`}
              />
            </div>
            <button
              className="scan-create-btn"
              onClick={handleCreateBook}
              disabled={candidates.filter(c => c.selected).length === 0}
            >
              确认生成词书（已选 {candidates.filter(c => c.selected).length} 词）
            </button>
          </div>
        )}

        {phase === 'ai-reviewing' && (
          <div className="scan-processing">
            <div className="scan-spinner" />
            <p className="scan-progress-text">
              🤖 AI 正在审核单词...
            </p>
            <p className="scan-progress-sub">
              已处理 {aiProgress.done}/{aiProgress.total} 个单词
            </p>
            <div className="scan-progress-bar">
              <div className="scan-progress-fill" style={{
                width: `${aiProgress.total > 0 ? (aiProgress.done / aiProgress.total * 100) : 0}%`
              }} />
            </div>
            <p className="scan-progress-pct">
              {aiProgress.total > 0 ? Math.round(aiProgress.done / aiProgress.total * 100) : 0}%
            </p>
          </div>
        )}

        {phase === 'ai-results' && (
          <div className="scan-review">
            <div className="scan-review-header">
              <h2>🤖 AI 审核结果</h2>
              <p className="scan-review-hint">
                点击"应用审核"将更新候选词列表。红色=噪音已丢弃，绿色=有效保留，蓝色=已纠正
              </p>
            </div>

            <div className="scan-ai-results-list">
              {aiResults.map((r, i) => {
                let statusClass = 'scan-ai-result-valid';
                let label = '✅ 有效';
                if (r.status === 'noise') { statusClass = 'scan-ai-result-noise'; label = '🗑️ 噪音'; }
                if (r.status === 'corrected') { statusClass = 'scan-ai-result-corrected'; label = '✏️ 纠正'; }
                return (
                  <div key={i} className={`scan-ai-result-item ${statusClass}`}>
                    <span className="scan-ai-result-word">{r.word}</span>
                    <span className="scan-ai-result-badge">{label}</span>
                    {r.correctedWord && (
                      <span className="scan-ai-result-correct">→ {r.correctedWord}</span>
                    )}
                    {r.reason && (
                      <span className="scan-ai-result-reason">{r.reason}</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="scan-ai-summary">
              <span>有效: {aiResults.filter(r => r.status === 'valid').length}</span>
              <span>纠正: {aiResults.filter(r => r.status === 'corrected').length}</span>
              <span>噪音: {aiResults.filter(r => r.status === 'noise').length}</span>
            </div>

            <div className="scan-ai-actions">
              <button className="scan-apply-btn" onClick={applyAiResults}>
                ✅ 应用审核
              </button>
              <button className="scan-ignore-btn" onClick={() => setPhase('review')}>
                忽略，返回手动选择
              </button>
            </div>
          </div>
        )}

        {phase === 'done' && (
          <div className="scan-done">
            <div className="scan-done-icon">✅</div>
            <h2>词书「{createdBookTitle}」已创建！</h2>
            <p className="scan-done-text">
              共收录 {candidates.filter(c => c.selected).length} 个单词
            </p>
            <button className="scan-done-btn" onClick={onBack}>返回首页开始学习</button>
          </div>
        )}
      </div>
    </div>
  );
}
