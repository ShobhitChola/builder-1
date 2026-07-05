// Small speech helpers used on the client. The model already writes speech-ready
// text, so this mostly strips stray formatting and interprets yes/no safely.

export function sanitizeForSpeech(text: string): string {
  return text
    .replace(/[*_`#>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const YES = /\b(yes|yeah|yep|yup|confirm|confirmed|place(?:\s+it)?(?:\s+the\s+order)?|go\s+ahead|proceed|do\s+it|sure|correct)\b/i;
const NO = /\b(no|nope|nah|cancel|stop|don'?t|do\s+not|change|wait|not\s+now|hold\s+on)\b/i;

export type Affirmation = "yes" | "no" | "unclear";

// Safety-critical: only an unambiguous affirmative counts as "yes". Anything with
// both or neither signal is "unclear" so the caller re-prompts instead of placing.
export function interpretConfirmation(text: string): Affirmation {
  const yes = YES.test(text);
  const no = NO.test(text);
  if (yes && !no) return "yes";
  if (no && !yes) return "no";
  return "unclear";
}
