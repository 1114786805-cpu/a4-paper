/**
 * ScanPage — 扫描文章生词提取页
 *
 * 策略：渲染到 canvas → OCR → canvas 颜色检测（荧光笔高亮行）→ 过滤 OCR 结果
 *  PDF 和图片都统一走这个路径，避免坐标对齐问题
 *
 * 修复记录 (2026-07-15)：
 * - 移除 useCallback 空依赖闭包陷阱，改用 ref 存 handleFileUpload
 * - 修复 Tesseract worker 初始化可能在 StrictMode 下被双重调用的问题
 * - 添加更详细的日志输出，方便调试 PDF + OCR 流程
 * - 控制翻转 text 方向（从左到右）处理
 * - 添加 handleFileUpload 防重复提交
 */

import { useRef, useState, useCallback } from 'react';
import { createWorker } from 'tesseract.js';
import * as pdfjsLib from 'pdfjs-dist';
import type { Word } from '../types';
import { addScannedBook } from '../data/scannedBookStore';

// ===== 全局变量 =====
let globalWorker: Awaited<ReturnType<typeof createWorker>> | null = null;
let workerInitPromise: Promise<Awaited<ReturnType<typeof createWorker>>> | null = null;

async function getWorker(onProgress?: (pct: number, msg: string) => void) {
  if (globalWorker) return globalWorker;

  // 防止并发多次初始化
  if (workerInitPromise) return workerInitPromise;

  workerInitPromise = (async () => {
    if (onProgress) onProgress(3, '正在初始化 OCR 引擎...');
    globalWorker = await createWorker('eng', undefined, {
      logger: (m) => {
        if (onProgress && m.status === 'loading tesseract core') onProgress(8, '下载 OCR 核心...');
        if (onProgress && m.status === 'initializing tesseract') onProgress(10, '初始化 OCR...');
        if (onProgress && m.status === 'loading language traineddata') onProgress(12, '下载英语语言包...');
        if (onProgress && m.status === 'initializing api') onProgress(18, '就绪中...');
      },
    });
    if (onProgress) onProgress(20, 'OCR 引擎就绪 ✓');
    return globalWorker;
  })();

  return workerInitPromise;
}

// ===== 停用词表 =====
const STOP_WORDS = new Set([
  'the','be','to','of','and','a','in','that','have','i','it','for','not','on',
  'with','he','as','you','do','at','this','but','his','by','from','they','we',
  'her','she','or','an','will','my','one','all','would','there','their','what',
  'so','up','out','if','about','who','get','which','go','me','when','make',
  'can','like','time','no','just','him','know','take','people','into','year',
  'your','good','some','could','them','see','other','than','then','now','look',
  'only','come','its','over','think','also','back','after','use','two','how',
  'our','work','first','well','way','even','new','want','because','any','these',
  'give','day','most','us','are','was','were','been','being','has','had','did',
  'does','done','say','said','thing','things','much','many','each','every',
  'own','may','more','here','there','where','why','what','which','who','whom',
  'both','same','such','too','very','still','already','always','never','ever',
  'though','although','while','since','before','after','during','without',
  'between','through','against','within','around','along','among','across',
  'under','above','below','off','onto','into','upon','else','also','yes','no',
  'not','nor','none','nothing','neither','either','whether','whatever',
  'however','therefore','thus','hence','except','besides','plus','minus','per','via','versus',
]);

function isNotStopWord(w: string): boolean {
  return w.length >= 3 && !STOP_WORDS.has(w);
}

// ===== 荧光笔颜色检测（宽松版，兼容半透明/低饱和度标记） =====
function isHighlightColor(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const diff = max - min;

  // 白色/纸张底色 → 跳过
  if (r > 235 && g > 235 && b > 235) return false;
  // 纯黑/深色文字 → 跳过
  if (max < 60 && min < 60) return false;
  // 灰色（R≈G≈B范围狭窄）→ 不是高亮
  if (diff < 20) return false;

  // 黄色: R≈G 且 > B
  if (r > 160 && g > 150 && r - b > 20 && g - b > 20) return true;
  // 蓝色: B > R 且 B > G
  if (b > 130 && b > r + 15 && b > g + 15) return true;
  // 绿色: G > R 且 G > B
  if (g > 140 && g > r + 15 && g > b + 15) return true;
  // 粉色/玫红: R > G 且 B > G
  if (r > 150 && b > 90 && g < 170 && r - g > 20) return true;
  // 橙色: R > G > B
  if (r > 170 && g > 90 && b < 120 && r - b > 50 && g - b > 10) return true;

  return false;
}

// ===== 行级高亮检测 =====
function findHighlightLines(
  imageData: ImageData,
  threshold = 0.015,
  minStreak = 3,
): { highlightedLines: Set<number>; imageHeight: number } {
  const w = imageData.width, h = imageData.height;
  const px = imageData.data;
  const hlRows = new Set<number>();

  for (let y = 0; y < h; y++) {
    let hl = 0, total = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = px[idx + 3];
      if (a < 50) continue;
      total++;
      if (isHighlightColor(px[idx], px[idx + 1], px[idx + 2])) hl++;
    }
    if (total > 0 && hl / total >= threshold) {
      hlRows.add(y);
    }
  }

  // 合并连续行：过滤掉孤立行
  const merged = new Set<number>();
  let streak = 0;
  for (let y = 0; y < h; y++) {
    if (hlRows.has(y)) {
      streak++;
    } else {
      if (streak >= minStreak) {
        for (let ry = y - streak; ry < y; ry++) merged.add(ry);
      }
      streak = 0;
    }
  }
  if (streak >= minStreak) {
    for (let ry = h - streak; ry < h; ry++) merged.add(ry);
  }

  return { highlightedLines: merged, imageHeight: h };
}

// ===== 从 Tesseract OCR 提取单词 =====
function extractWordsFromOcrText(text: string): string[] {
  const matches = text.match(/\b[a-zA-Z]{3,}(?:[''-][a-zA-Z]+)?\b/g) || [];
  const unique = [...new Set(matches.map(w => w.toLowerCase()))]
    .filter(isNotStopWord);
  return unique;
}

// ===== 组件 =====
interface ScanPageProps {
  onBack: () => void;
}

type ScanPhase = 'upload' | 'processing' | 'review' | 'done';

interface HighlightCandidate {
  word: string;
  context: string;
  selected: boolean;
}

export function ScanPage({ onBack }: ScanPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<ScanPhase>('upload');
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [candidates, setCandidates] = useState<HighlightCandidate[]>([]);
  const [bookName, setBookName] = useState('');
  const [sourceFileName, setSourceFileName] = useState('');
  const [createdBookTitle, setCreatedBookTitle] = useState('');
  const processingRef = useRef(false); // 防重复提交

  // ===== 上传并处理文件 =====
  // ★ 不再用 useCallback，直接定义为 async function 避免闭包陷阱
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (processingRef.current) {
      console.log('[ScanPage] 已在上传处理中，忽略');
      return;
    }
    processingRef.current = true;

    console.log('[ScanPage] File:', file.name, file.type, file.size);

    const fileName = file.name;
    const fileType = file.type;
    const fileSize = file.size;
    const arrayBuf = fileType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')
      ? await file.arrayBuffer()
      : null;

    setPhase('processing');
    setProgress(5);
    setProgressText('正在加载文件...');
    setSourceFileName(fileName);

    const canvas = canvasRef.current;
    if (!canvas) { setProgressText('Canvas 不可用'); setPhase('upload'); processingRef.current = false; return; }

    const isPdf = !!arrayBuf;
    console.log(`[ScanPage] processFile: isPdf=${isPdf}, file=${fileName}, size=${fileSize}`);

    try {
      // ---- 第一步：渲染到 canvas ----
      if (isPdf) {
        setProgress(10);
        setProgressText('正在加载 PDF 解析引擎...');

        console.log('[ScanPage] 设置 workerSrc = /pdf.worker.min.mjs');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        setProgress(20);
        setProgressText('正在渲染 PDF 页面...');
        console.log('[ScanPage] arrayBuffer 大小:', fileSize);

        // 使用 import 方式加载 worker（更稳定）
        console.log('[ScanPage] 尝试设置 workerSrc 为 import 方式');
        try {
          // 尝试 ESM import worker - pdfjs-dist v6 推荐方式
          const workerUrl = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
          ).href;
          pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
          console.log('[ScanPage] ESM worker URL:', workerUrl);
        } catch (e) {
          // 降级到相对路径
          const baseUrl = window.location.origin;
          pdfjsLib.GlobalWorkerOptions.workerSrc = `${baseUrl}/pdf.worker.min.mjs`;
          console.log('[ScanPage] 降级到绝对 URL workerSrc:', pdfjsLib.GlobalWorkerOptions.workerSrc);
        }

        console.log('[ScanPage] 开始 pdfjsLib.getDocument()');
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuf });

        const TIMEOUT_MS = 120000;  // 2分钟超时（复杂PDF需要）
        const pdf = await Promise.race([
          loadingTask.promise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('PDF 解析超时（120秒），文件可能包含复杂字体或图像')), TIMEOUT_MS)
          ),
        ]);
        console.log(`[ScanPage] PDF 加载成功, pages: ${pdf.numPages}`);

        // 逐页渲染直到检测到高亮或OCR到内容，先取第1页
        const page = await pdf.getPage(1);
        console.log('[ScanPage] 已获取第 1 页');

        // ★ 关键修复：计算合适的分辨率以保证OCR精度，又不至于太大
        const vp1 = page.getViewport({ scale: 1 });
        // 目标宽度~2000px 保证 OCR 精度
        const targetWidth = 2000;
        const scale = targetWidth / vp1.width;
        const viewport = page.getViewport({ scale });
        console.log(`[ScanPage] 原始尺寸: ${vp1.width}x${vp1.height}, 缩放: ${scale}x → ${viewport.width}x${viewport.height}`);

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { setProgressText('Canvas 上下文不可用'); setPhase('upload'); processingRef.current = false; return; }

        // ★ 白色背景填充防止透明背景导致颜色检测异常
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        console.log('[ScanPage] 开始渲染 page.render()');
        await page.render({
          canvasContext: ctx,
          viewport,
          background: 'white',
        }).promise;
        console.log('[ScanPage] PDF 渲染完成');
      } else {
        // 图片文件
        const img = new Image();
        const url = URL.createObjectURL(file);
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = reject;
          img.src = url;
        });
        URL.revokeObjectURL(url);

        // ★ 目标宽度~2000px
        const MAX_W = 2000;
        const s = Math.min(1, MAX_W / img.width);
        canvas.width = Math.floor(img.width * s);
        canvas.height = Math.floor(img.height * s);
        const ctx = canvas.getContext('2d');
        if (!ctx) { setProgressText('Canvas 上下文不可用'); setPhase('upload'); processingRef.current = false; return; }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      // ---- 第二步：canvas 颜色检测高亮行 ----
      setProgressText('正在检测荧光笔高亮区域...');
      setProgress(isPdf ? 35 : 25);
      const ctx2 = canvas.getContext('2d')!;
      const imageData = ctx2.getImageData(0, 0, canvas.width, canvas.height);
      const { highlightedLines } = findHighlightLines(imageData, 0.015, 3);
      console.log(`[ScanPage] 高亮行: ${highlightedLines.size}/${canvas.height} (${(highlightedLines.size/canvas.height*100).toFixed(1)}%)`);

      // ---- 第三步：Tesseract OCR 识别 ----
      setProgressText('正在 OCR 识别文字...');
      setProgress(isPdf ? 45 : 30);
      const worker = await getWorker((pct, msg) => {
        setProgress(isPdf ? Math.floor(45 + pct * 0.40) : Math.floor(30 + pct * 0.55));
        if (msg) setProgressText(msg);
      });

      // ★ 设置 OCR 参数以提高精度
      await worker.setParameters({
        tessedit_pageseg_mode: '6',   // 假设统一的文本块
        tessedit_char_whitelist: '',  // 无限制
      });

      const { data } = await worker.recognize(canvas);
      console.log(`[ScanPage] OCR 完成, 文字长度: ${(data.text || '').length}, blocks: ${(data as any).blocks?.length}, lines: ${(data as any).lines?.length}`);
      // 打印部分识别文字用于调试
      if (data.text) {
        const sample = data.text.substring(0, 300);
        console.log(`[ScanPage] OCR 文字开头: "${sample}"`);
      }

      setProgress(isPdf ? 90 : 88);
      setProgressText('OCR 完成，正在提取高亮单词...');

      // ---- 第四步：用高亮行过滤 OCR 结果 ----
      let extractedWords: string[];

      if (highlightedLines.size > 0) {
        const hlYranges: [number, number][] = [];
        let ss = -1;
        for (let y = 0; y < canvas.height; y++) {
          if (highlightedLines.has(y)) { if (ss < 0) ss = y; }
          else { if (ss >= 0) { hlYranges.push([ss, y - 1]); ss = -1; } }
        }
        if (ss >= 0) hlYranges.push([ss, canvas.height - 1]);
        console.log(`[ScanPage] 高亮区间数: ${hlYranges.length}`);

        const ocrData = data as any;
        const ocrLines = ocrData.lines || [];
        const ocrBlocks = ocrData.blocks || [];
        console.log(`[ScanPage] OCR 行数: ${ocrLines.length}, blocks: ${ocrBlocks.length}`);

        // ★ 修复：可能 lines 为空但 blocks 有数据，走 blocks 再展开
        type LineItem = {
          bbox?: { x0: number; y0: number; x1: number; y1: number };
          text?: string;
          words?: Array<{ text?: string }>;
        };

        const allLines: LineItem[] = [];
        if (ocrLines.length > 0) {
          allLines.push(...ocrLines);
        } else if (ocrBlocks.length > 0) {
          for (const block of ocrBlocks) {
            if (block.lines) allLines.push(...block.lines);
          }
        }
        console.log(`[ScanPage] 实际处理行数: ${allLines.length}`);

        if (allLines.length > 0) {
          const hlWords = new Set<string>();
          for (const line of allLines) {
            if (!line.bbox) continue;
            const lineCenterY = (line.bbox.y0 + line.bbox.y1) / 2;
            const inHL = hlYranges.some(([ys, ye]) => lineCenterY >= ys && lineCenterY <= ye);
            if (inHL && line.words) {
              for (const w of line.words) {
                if (w?.text) {
                  const clean = w.text.replace(/[^a-zA-Z']/g, '').toLowerCase();
                  if (isNotStopWord(clean)) hlWords.add(clean);
                }
              }
            }
          }
          console.log(`[ScanPage] 高亮过滤后单词: ${hlWords.size}`);
          extractedWords = hlWords.size > 0 ? [...hlWords] : extractWordsFromOcrText(data.text || '');
        } else {
          extractedWords = extractWordsFromOcrText(data.text || '');
        }
      } else {
        // 没有高亮行 → 全部作为候选（防没检测到荧光笔）
        extractedWords = extractWordsFromOcrText(data.text || '');
        console.log(`[ScanPage] 未检测到高亮行，提取全部 OCR 单词: ${extractedWords.length}`);
      }

      console.log(`[ScanPage] 最终候选词: ${extractedWords.length}, 样本: ${extractedWords.slice(0, 10).join(', ')}`);

      const found: HighlightCandidate[] = extractedWords.map(w => ({ word: w, context: '', selected: true }));
      setCandidates(found);
      setProgress(100);
      setProgressText(found.length > 0
        ? `✅ 提取完成：${found.length} 个候选词`
        : `⚠️ 未提取到单词，试试调低高亮检测阈值或检查荧光笔颜色`
      );
      setPhase('review');

    } catch (err) {
      console.error('[ScanPage] 处理错误:', err);
      const msg = err instanceof Error ? err.message : '未知错误';
      setProgressText(`❌ 出错: ${msg}`);
      // 3秒后回到上传界面
      setTimeout(() => { setPhase('upload'); processingRef.current = false; }, 3000);
    } finally {
      processingRef.current = false;
    }
  };

  const toggleCandidate = useCallback((idx: number) => {
    setCandidates(prev => prev.map((c, i) => i === idx ? { ...c, selected: !c.selected } : c));
  }, []);

  const handleAddWord = useCallback(() => {
    const word = prompt('输入要添加的单词：');
    if (word && word.trim()) {
      setCandidates(prev => [...prev, {
        word: word.trim().toLowerCase(),
        context: '(手动添加)',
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

  // ===== 渲染 =====
  return (
    <div className="scan-page">
      <div className="scan-navbar">
        <button className="nav-back-btn" onClick={onBack}>← 返回首页</button>
        <span className="scan-nav-title">扫描文章生词</span>
      </div>

      <div className="scan-content">
        {phase === 'upload' && (
          <div className="scan-upload-zone">
            <div className="scan-upload-icon">📷</div>
            <p className="scan-upload-text">上传扫描版英文文章</p>
            <p className="scan-upload-hint">支持 PDF / JPG / PNG（荧光笔标注的单词会被自动提取）</p>
            <label className="scan-upload-btn">
              选择文件
              <input
                type="file"
                accept="image/png,image/jpeg,application/pdf,.pdf"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
              />
            </label>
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
            <canvas ref={canvasRef} style={{ display: 'none' }} />
          </div>
        )}

        {phase === 'review' && (
          <div className="scan-review">
            <div className="scan-review-header">
              <h2>检测到 {candidates.length} 个高亮词</h2>
              <p className="scan-review-hint">
                勾选要收入词书的单词，可手动添加额外单词
              </p>
            </div>
            <div className="scan-candidate-list">
              {candidates.map((c, i) => (
                <label key={i} className={`scan-candidate-item ${c.selected ? 'selected' : ''}`}>
                  <input type="checkbox" checked={c.selected} onChange={() => toggleCandidate(i)} />
                  <span className="scan-candidate-word">{c.word}</span>
                  <span className="scan-candidate-context">{c.context}</span>
                </label>
              ))}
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

        {phase === 'done' && (
          <div className="scan-done">
            <div className="scan-done-icon">✅</div>
            <h2>词书「{createdBookTitle}」已创建！</h2>
            <p className="scan-done-text">共收录 {candidates.filter(c => c.selected).length} 个单词</p>
            <button className="scan-done-btn" onClick={onBack}>返回首页开始学习</button>
          </div>
        )}
      </div>
    </div>
  );
}
