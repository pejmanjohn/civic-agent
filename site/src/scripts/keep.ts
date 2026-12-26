/* Keeping a story's video. The link downloads it, which is right everywhere but on an iPhone, where a download ends up
   in Files. There the video goes to the share sheet, which can save it to Photos or hand it to an app. */
import { leave, still } from './screen.ts';

const phone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function keepVideo(link: HTMLAnchorElement, tell: (words: string) => void = () => {}) {
  if (!phone || !navigator.canShare) return;
  const word = link.querySelector('span')!, was = word.textContent!;
  let file: File | null = null, busy = false;
  link.addEventListener('click', async (e) => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    const now = still();
    try {
      if (!file) {
        word.textContent = 'Saving';
        const got = await fetch(link.href);
        if (!got.ok) throw new Error(String(got.status));
        file = new File([await got.blob()], link.download, { type: 'video/mp4' });
      }
      if (!navigator.canShare({ files: [file] })) { if (now()) leave(link.href); return; }
      await navigator.share({ files: [file] });
      word.textContent = was;
    } catch (error) {
      const why = (error as Error).name;
      /* The sheet opens only right after a tap. When the video took longer than that, it is ready for the next one. */
      if (why === 'NotAllowedError' && file) { word.textContent = 'Save'; tell('The video is ready. Press Save.'); }
      else { word.textContent = why === 'AbortError' ? was : 'Try again'; if (why !== 'AbortError') tell('The video did not arrive.'); }
    } finally { busy = false; }
  });
}
