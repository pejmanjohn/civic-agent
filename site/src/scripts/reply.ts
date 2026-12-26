/* A whole reply, with the styles that it needs. A page loads this when somebody asked something on it, and not before. */
import '../styles/answer.css';
import '../styles/council.css';
import '../styles/receipt.css';
import { answerHtml, nextHtml, type Answer } from '../country/answer.ts';

export const replyHtml = (a: Answer) => answerHtml(a) + nextHtml(a);
