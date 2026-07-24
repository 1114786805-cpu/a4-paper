/**
 * 扫描词书持久化存储
 */

import type { Word } from '../types';
import { safeBackupWrite, loadWithBackendFallback, autoSyncToGist } from './backendSync';

const STORAGE_KEY = 'a4paper_scanned_books';
const BACKEND_KEY = 'scanned_books';

export interface ScannedWordBook {
  id: string;
  title: string;
  sourceType: 'scan' | 'manual' | 'reading';
  createdAt: number;
  words: Word[];
}

let _lastSyncResult: { success: true } | { success: false; error: string } = { success: true };

export function getScannedBackupSyncResult() {
  return _lastSyncResult;
}

function loadBooks(): ScannedWordBook[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveBooks(books: ScannedWordBook[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
  // 自动同步到 Gist（静默）
  autoSyncToGist();
}

export function getAllScannedBooks(): ScannedWordBook[] {
  return loadBooks();
}

export function getScannedBookById(id: string): ScannedWordBook | null {
  return loadBooks().find(b => b.id === id) ?? null;
}

export function addScannedBook(book: ScannedWordBook): void {
  const books = loadBooks();
  books.push(book);
  saveBooks(books);
}

export function deleteScannedBook(id: string): void {
  const books = loadBooks().filter(b => b.id !== id);
  saveBooks(books);
}

export function scannedBookToWordBook(book: ScannedWordBook): { id: string; title: string; words: Word[]; totalPages: number } {
  return {
    id: book.id,
    title: book.title,
    words: book.words,
    totalPages: Math.ceil(book.words.length / 25),
  };
}

export async function restoreFromBackend(): Promise<boolean> {
  const { data, fromBackend } = await loadWithBackendFallback<ScannedWordBook[]>(STORAGE_KEY, BACKEND_KEY);
  return fromBackend && data !== null;
}
