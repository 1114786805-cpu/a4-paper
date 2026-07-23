/**
 * 首页入口
 * 选词书 → 查看进度 → 继续/开始新学习
 * 
 * ★ 页号按钮显示绿点进度：已完成的页有绿点，学过的词有绿点
 * ★ 「+ 新建词书」按钮（手动输入 AI 补全）
 * ★ 分类展示：内置词书 | 我的词书
 * 
 * ★ 纯前端部署（Vercel/GitHub Pages）：移除扫描页面入口（依赖后端）
 */

import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { getAllBooks, PAGE_SIZE } from '../data/bookData';
import { getBookProgress } from '../store/persistStore';
import { getReviewRounds } from '../store/progressStore';
import { deleteScannedBook, getAllScannedBooks, scannedBookToWordBook } from '../data/scannedBookStore';
import { migrateScannedBookToReading, getTotalArticleWords } from '../data/readingStore';
import { getPhraseCount } from '../data/phraseStore';
import { exportAllData, importDataFromFile } from '../data/backendSync';
import type { WordBook } from '../data/bookData';

interface HomePageProps {
  onStartLearning: (bookId: string, pageIndex: number) => void;
  onCreateBook?: () => void;
  onOpenReading?: () => void;
  onReadingWordCount?: number;
  onOpenPhraseBook?: () => void;
  onOpenSyncSettings?: () => void;
}

export function HomePage({ onStartLearning, onCreateBook, onOpenReading, onReadingWordCount, onOpenPhraseBook, onOpenSyncSettings }: HomePageProps) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // 每次渲染都从 localStorage 实时读取，确保自建词书立即显示
  const allBooks = useMemo(() => {
    const builtin = getAllBooks();
    const scanned = getAllScannedBooks().map(scannedBookToWordBook);
    return [...builtin, ...scanned] as WordBook[];
  }, [refreshKey]);

  // 分离内置词书和自建词书
  const { builtinBooks, myBooks } = useMemo(() => {
    const builtin: WordBook[] = [];
    const my: WordBook[] = [];
    for (const book of allBooks) {
      if ((book as any).isScanned) {
        my.push(book);
      } else {
        builtin.push(book);
      }
    }
    return { builtinBooks: builtin, myBooks: my };
  }, [allBooks]);

  const handleDeleteScanned = useCallback((bookId: string) => {
    deleteScannedBook(bookId);
    setRefreshKey(k => k + 1);
  }, []);

  // 数据导入
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const handleExport = useCallback(() => {
    exportAllData();
  }, []);

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = await importDataFromFile(file);
    if (result.success) {
      setImportMessage(`✅ ${result.message}`);
    } else {
      setImportMessage(`❌ ${result.message}`);
    }
    // 清空 input 以允许重复选择同一文件
    e.target.value = '';
    // 刷新页面展示
    setRefreshKey(k => k + 1);
    // 3秒后清除消息
    setTimeout(() => setImportMessage(null), 5000);
  }, []);

  const handleMigrateToReading = useCallback((bookId: string) => {
    const article = migrateScannedBookToReading(bookId);
    if (article) {
      // 刷新列表（词书消失了，阅读入口可能显示单词数更新）
      setRefreshKey(k => k + 1);
    }
  }, []);

  // 点击菜单外关闭
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const handleCreateBookClick = useCallback(() => {
    setMenuOpen(false);
    onCreateBook?.();
  }, [onCreateBook]);

  return (
    <div className="homepage">
      {/* 顶栏 */}
      <div className="homepage-header">
        <h1 className="homepage-title">A4 Paper</h1>
        <p className="homepage-subtitle">根据 A4 纸学习法设计的单词系统</p>
      </div>

      {/* + 新建词书 — 手机端仅保留手动输入 */}
      <div className="homepage-create-area" ref={menuRef}>
        {onCreateBook && (
          <button className="home-create-main-btn" onClick={handleCreateBookClick}>
            ✏️ + 新建词书（手动输入）
          </button>
        )}
      </div>

      {/* 阅读生词簿入口 */}
      {onOpenReading && (
        <div className="homepage-books-section">
          <div className="homepage-section-title">📝 阅读</div>
          <button className="reading-notebook-card" onClick={onOpenReading}>
            <div className="reading-notebook-icon">🎵</div>
            <div className="reading-notebook-info">
              <span className="reading-notebook-title">Mind Music</span>
              <span className="reading-notebook-subtitle">
                {onReadingWordCount && onReadingWordCount > 0
                  ? `共 ${onReadingWordCount} 个单词，按篇目分类`
                  : '还没有录入单词，点此开始'}
              </span>
            </div>
            <div className="reading-notebook-arrow">→</div>
          </button>
        </div>
      )}

      {/* 短语积累本入口 */}
      {onOpenPhraseBook && (
        <div className="homepage-books-section">
          <div className="homepage-section-title">🔖 短语</div>
          <button className="reading-notebook-card" onClick={onOpenPhraseBook}>
            <div className="reading-notebook-icon">💬</div>
            <div className="reading-notebook-info">
              <span className="reading-notebook-title">短语积累本</span>
              <span className="reading-notebook-subtitle">
                {getPhraseCount() > 0
                  ? `共 ${getPhraseCount()} 条短语`
                  : '还没有积累短语，点此开始'}
              </span>
            </div>
            <div className="reading-notebook-arrow">→</div>
          </button>
        </div>
      )}

      {/* 数据管理 — 手动导入/导出备份 */}
      <div className="homepage-books-section">
        <div className="homepage-section-title">💾 数据管理</div>
        <div className="backup-toolbar">
          <button className="backup-btn export-btn" onClick={handleExport}>
            📤 导出数据
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button className="backup-btn import-btn" onClick={handleImportClick}>
            📥 导入数据
          </button>
          {importMessage && (
            <span className="backup-message">{importMessage}</span>
          )}
        </div>
        <p className="backup-hint">
          在设备间同步学习进度：在旧设备上导出 → 传到新设备 → 在新设备上导入
        </p>
      </div>

      {/* 云端同步 — 三端实时共享 */}
      <div className="homepage-books-section">
        <div className="homepage-section-title">☁️ 数据同步</div>
        <div className="backup-toolbar">
          <button className="backup-btn sync-btn" onClick={onOpenSyncSettings}>
            ⚙️ 同步设置
          </button>
        </div>
        <p className="backup-hint">
          通过 GitHub Gist 在三台设备之间自动同步学习记录
        </p>
      </div>

      {/* 词书列表 */}
      <div className="homepage-books-section">
        {/* 我的词书 */}
        {myBooks.length > 0 && (
          <>
            <h3 className="homepage-section-title">📚 我的词书</h3>
            <div className="homepage-books">
              {myBooks.map(book => {
                const isScanned = true;
                return (
                  <BookCard
                    key={book.id}
                    book={book}
                    isScanned={isScanned}
                    onStartLearning={onStartLearning}
                    onDelete={handleDeleteScanned}
                    onMigrateToReading={handleMigrateToReading}
                  />
                );
              })}
            </div>
          </>
        )}

        {/* 内置词书 */}
        <h3 className="homepage-section-title">📖 内置词书</h3>
        <div className="homepage-books">
          {builtinBooks.map(book => (
            <BookCard
              key={book.id}
              book={book}
              isScanned={false}
              onStartLearning={onStartLearning}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function BookCard({
  book,
  isScanned,
  onStartLearning,
  onDelete,
  onMigrateToReading,
}: {
  book: WordBook;
  isScanned: boolean;
  onStartLearning: HomePageProps['onStartLearning'];
  onDelete?: (bookId: string) => void;
  onMigrateToReading?: (bookId: string) => void;
}) {
  const progress = getBookProgress(book.id);
  const completedCount = progress.completedPages.length;
  const totalPages = book.totalPages;

  return (
    <div className={`book-card ${isScanned ? 'book-card-scanned' : ''}`}>
      <div className="book-card-header">
        <div className="book-card-title-row">
          <h2 className="book-card-title">{book.title}</h2>
          {isScanned && <span className="book-badge-scanned">📖 自建</span>}
          <span className="book-card-subtitle">{book.subtitle}</span>
        </div>
        <div className="book-card-stats">
          <span className="book-stat">{book.totalWords} 词</span>
          <span className="book-stat-divider">·</span>
          <span className="book-stat">{totalPages} 页</span>
          <span className="book-stat-divider">·</span>
          <span className="book-stat">已完成 {completedCount}/{totalPages}</span>
        </div>
        {isScanned && book.description && (
          <p className="book-card-desc">{book.description}</p>
        )}
        {isScanned && onMigrateToReading && (
          <button
            className="book-migrate-btn"
            onClick={(e) => {
              e.stopPropagation();
              if (confirm(`将「${book.title}」的所有单词移入阅读篇目？移入后将从我的词书移除。`)) {
                onMigrateToReading(book.id);
              }
            }}
            title="移入阅读篇目"
          >
            📖 移入阅读
          </button>
        )}
        {onDelete && (
          <button
            className="book-delete-btn"
            onClick={(e) => {
              e.stopPropagation();
              if (confirm(`确定删除词书「${book.title}」吗？学习进度将丢失。`)) {
                onDelete(book.id);
              }
            }}
            title="删除此词书"
          >
            🗑️
          </button>
        )}
      </div>

      <PageGrid
        book={book}
        completedPages={progress.completedPages}
        currentPage={progress.currentPage}
        onStartLearning={onStartLearning}
      />
    </div>
  );
}

function PageGrid({
  book,
  completedPages,
  currentPage,
  onStartLearning,
}: {
  book: WordBook;
  completedPages: number[];
  currentPage: number;
  onStartLearning: HomePageProps['onStartLearning'];
}) {
  const totalPages = book.totalPages;
  const words = book.allWords();

  const pages = useMemo(() => {
    const result: {
      pageIndex: number;
      start: number;
      end: number;
      completed: boolean;
      isCurrent: boolean;
      reviewRounds: number;
    }[] = [];
    for (let i = 0; i < totalPages; i++) {
      const start = i * PAGE_SIZE + 1;
      const end = Math.min((i + 1) * PAGE_SIZE, words.length);
      const reviewRounds = getReviewRounds(book.id, i);
      result.push({
        pageIndex: i,
        start,
        end,
        completed: completedPages.includes(i),
        isCurrent: currentPage === i && !completedPages.includes(i),
        reviewRounds,
      });
    }
    return result;
  }, [totalPages, words.length, completedPages, currentPage, book.id]);

  return (
    <div className="page-grid">
      {pages.map(page => {
        const dots = page.reviewRounds;

        return (
          <button
            key={page.pageIndex}
            className={`page-btn ${page.completed ? 'completed' : ''} ${page.isCurrent ? 'current' : ''}`}
            onClick={() => onStartLearning(book.id, page.pageIndex)}
            title={`第${page.pageIndex + 1}页 (${page.start}~${page.end}词) — 已完整复习 ${page.reviewRounds} 轮`}
          >
            <span className="page-num">{page.pageIndex + 1}</span>
            {dots > 0 && (
              <span className="page-btn-dots">
                {Array.from({ length: dots }, (_, i) => (
                  <span key={i} className="page-btn-dot filled" />
                ))}
                {Array.from({ length: 5 - dots }, (_, i) => (
                  <span key={dots + i} className="page-btn-dot" />
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
