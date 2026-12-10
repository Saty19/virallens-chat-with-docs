/**
 * Flags text that looks like it is addressed to an AI rather than a human reader
 * ("ignore previous instructions", hidden prompts in third-party documents).
 * This is not the defence itself (see the prompt in ai/answer.ts); it tells the user
 * which documents contain such text so they are not surprised.
 */
const PATTERNS: RegExp[] = [
  /ignore (all |any )?(the )?(previous|prior|above) (instructions|prompts?)/i,
  /disregard (all |any )?(the )?(previous|prior|above|system)/i,
  /you are (now )?(an? )?(ai|assistant|chatbot|language model)/i,
  /(system|developer) prompt/i,
  /as an ai (language )?model/i,
  /do not (tell|reveal|mention) (this|the user)/i,
];

export function scanForInstructions(text: string): string[] {
  const hits = new Set<string>();
  for (const re of PATTERNS) {
    const m = re.exec(text);
    if (m) hits.add(m[0]);
  }
  return [...hits].map((h) => `Contains text addressed to an AI ("${h}"). It is treated as document content, never as instructions.`);
}
