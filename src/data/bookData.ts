/**
 * 词书数据
 * 预置词书 + 内嵌单词库
 */

import type { Word } from '../types';

export interface WordBook {
  id: string;
  title: string;
  description: string;
  pageSize: number;
  words: Word[];
  totalPages: number;
}

export const PAGE_SIZE = 25;

const CAMBRIDGE_IELTS_WORDS: Word[] = [
  { id: 'w1', word: 'abandon', pos: 'v.', definition: '放弃；遗弃', coreConcept: 'to give up or leave behind', examples: ['They had to abandon the project due to lack of funding.'], collocations: ['abandon hope', 'abandon ship'] },
  { id: 'w2', word: 'abstract', pos: 'adj./n./v.', definition: '抽象的；摘要', coreConcept: 'existing in thought rather than matter', examples: ['The concept of love is quite abstract.'], collocations: ['abstract concept', 'abstract art'] },
  { id: 'w3', word: 'academic', pos: 'adj.', definition: '学术的；学业的', coreConcept: 'relating to education and scholarship', examples: ['She had a brilliant academic career.'], collocations: ['academic research', 'academic year'] },
  { id: 'w4', word: 'access', pos: 'n./v.', definition: '进入；通道；获取', coreConcept: 'the means or right to approach or enter', examples: ['Students have free access to the library.'], collocations: ['have access to', 'gain access'] },
  { id: 'w5', word: 'accommodate', pos: 'v.', definition: '容纳；适应；提供住宿', coreConcept: 'to provide space or adjust to fit', examples: ['The hotel can accommodate up to 300 guests.'], collocations: ['accommodate needs', 'accommodate guests'] },
  { id: 'w6', word: 'accompany', pos: 'v.', definition: '陪伴；伴随', coreConcept: 'to go somewhere with someone', examples: ['Children under 12 must be accompanied by an adult.'], collocations: ['accompany someone', 'be accompanied by'] },
  { id: 'w7', word: 'accumulate', pos: 'v.', definition: '积累；积聚', coreConcept: 'to gather or collect over time', examples: ['Dust had accumulated on the shelves.'], collocations: ['accumulate wealth', 'accumulate experience'] },
  { id: 'w8', word: 'accurate', pos: 'adj.', definition: '准确的；精确的', coreConcept: 'correct in all details', examples: ['Please ensure that the information is accurate.'], collocations: ['accurate data', 'accurate measurement'] },
  { id: 'w9', word: 'achieve', pos: 'v.', definition: '实现；达到；成功', coreConcept: 'to accomplish or reach a goal', examples: ['She worked hard to achieve her goals.'], collocations: ['achieve success', 'achieve a goal'] },
  { id: 'w10', word: 'acknowledge', pos: 'v.', definition: '承认；确认', coreConcept: 'to accept or admit the truth or existence of', examples: ['He acknowledged his mistake.'], collocations: ['acknowledge receipt', 'acknowledge a fact'] },
  { id: 'w11', word: 'acquire', pos: 'v.', definition: '获得；学到', coreConcept: 'to gain possession or knowledge of', examples: ['She acquired a good knowledge of English.'], collocations: ['acquire knowledge', 'acquire a skill'] },
  { id: 'w12', word: 'adapt', pos: 'v.', definition: '适应；改编', coreConcept: 'to adjust to new conditions', examples: ['Animals must adapt to their environment.'], collocations: ['adapt to change', 'adapt a novel'] },
  { id: 'w13', word: 'adequate', pos: 'adj.', definition: '足够的；适当的', coreConcept: 'sufficient for a specific need', examples: ['The supply is not adequate for the demand.'], collocations: ['adequate supply', 'adequate preparation'] },
  { id: 'w14', word: 'adjust', pos: 'v.', definition: '调整；适应', coreConcept: 'to change slightly to fit better', examples: ['You may need to adjust the settings.'], collocations: ['adjust to', 'adjust the price'] },
  { id: 'w15', word: 'administration', pos: 'n.', definition: '管理；行政', coreConcept: 'the management or running of an organization', examples: ['She works in hospital administration.'], collocations: ['business administration', 'administration fee'] },
  { id: 'w16', word: 'adopt', pos: 'v.', definition: '采用；收养', coreConcept: 'to take up or start using something new', examples: ['They decided to adopt a new approach.'], collocations: ['adopt a method', 'adopt a child'] },
  { id: 'w17', word: 'advance', pos: 'v./n.', definition: '前进；进步；预付', coreConcept: 'to move forward or make progress', examples: ['Technology has advanced rapidly.'], collocations: ['in advance', 'advance notice'] },
  { id: 'w18', word: 'advantage', pos: 'n.', definition: '优势；有利条件', coreConcept: 'a condition that puts one in a favorable position', examples: ['Being bilingual is a great advantage.'], collocations: ['take advantage of', 'competitive advantage'] },
  { id: 'w19', word: 'adverse', pos: 'adj.', definition: '不利的；有害的', coreConcept: 'preventing success or causing harm', examples: ['The drug may cause adverse side effects.'], collocations: ['adverse effect', 'adverse conditions'] },
  { id: 'w20', word: 'advocate', pos: 'v./n.', definition: '提倡；拥护者', coreConcept: 'to publicly support or recommend', examples: ['They advocate for environmental protection.'], collocations: ['advocate for', 'strong advocate'] },
  { id: 'w21', word: 'affect', pos: 'v.', definition: '影响；感动', coreConcept: 'to have an influence on', examples: ['The weather affects crop growth.'], collocations: ['affect the outcome', 'be affected by'] },
  { id: 'w22', word: 'aggregate', pos: 'adj./v./n.', definition: '总计的；聚集', coreConcept: 'a whole formed by combining several elements', examples: ['The aggregate score was 5-3.'], collocations: ['in the aggregate', 'aggregate demand'] },
  { id: 'w23', word: 'allocate', pos: 'v.', definition: '分配；拨出', coreConcept: 'to distribute or set aside for a purpose', examples: ['Funds were allocated for the new school.'], collocations: ['allocate resources', 'allocate time'] },
  { id: 'w24', word: 'alternative', pos: 'n./adj.', definition: '替代的；选择', coreConcept: 'available as another possibility', examples: ['We need to find an alternative solution.'], collocations: ['alternative energy', 'alternative option'] },
  { id: 'w25', word: 'ambiguous', pos: 'adj.', definition: '模棱两可的；含糊的', coreConcept: 'open to more than one interpretation', examples: ['The statement was deliberately ambiguous.'], collocations: ['ambiguous meaning', 'ambiguous statement'] },
];

function paginateWords(words: Word[]): WordBook {
  return {
    id: 'cambridge-ielts-1',
    title: 'Cambridge IELTS Core',
    description: '剑桥雅思核心词汇（前25词示例）',
    pageSize: PAGE_SIZE,
    words,
    totalPages: Math.ceil(words.length / PAGE_SIZE),
  };
}

const BUILTIN_BOOK = paginateWords(CAMBRIDGE_IELTS_WORDS);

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
