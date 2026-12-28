/** How long to wait after the last change before speaking, so a burst of changes is heard as one line. */
export const SPEAK_AFTER_MS = 500;

/** Says each sentence after a short wait; clearing first makes a repeated sentence read again. */
export function createSpeaker(show: (text: string) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    say(text: string): void {
      clearTimeout(timer);
      show('');
      if (text !== '') timer = setTimeout(() => show(text), SPEAK_AFTER_MS);
    },
    stop(): void {
      clearTimeout(timer);
    },
  };
}
