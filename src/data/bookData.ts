/**
 * 词书数据
 * 预置词书 + 内嵌单词库
 */

import type { Word } from '../types';
import { ieltsCoreWords } from './ieltsWords';

export interface WordBook {
  id: string;
  title: string;
  description: string;
  pageSize: number;
  words: Word[];
  totalPages: number;
}

export const PAGE_SIZE = 25;

function paginateWords(words: Word[], id: string, title: string, description: string): WordBook {
  return {
    id,
    title,
    description,
    pageSize: PAGE_SIZE,
    words,
    totalPages: Math.ceil(words.length / PAGE_SIZE),
  };
}

const BUILTIN_BOOK = paginateWords(
  ieltsCoreWords,
  'cambridge-ielts-1',
  'Cambridge IELTS Core',
  '剑桥雅思核心词汇（约3000词）'
);

export function getAllBooks(): WordBook[] {
  return [BUILTIN_BOOK];
}

export function getBookById(bookId: string): WordBook | null {
  if (bookId === 'cambridge-ielts-1') return BUILTIN_BOOK;
  return null;
}

export function getPageWords(bookId: string, pageIndex: number): Word[] {
  const book = getBookById(bookId);
  if (!book) return [];
  const start = pageIndex * PAGE_SIZE;
  return book.words.slice(start, start + PAGE_SIZE);
}
