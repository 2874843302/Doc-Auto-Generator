import { ParsedConflictFile, ResolveResult } from '../types';

export function validateResolvedText(text: string): string[] {
  const errors: string[] = [];

  if (text.includes('<<<<<<<') || text.includes('=======') || text.includes('>>>>>>>')) {
    errors.push('Resolved text still contains Git conflict markers.');
  }

  return errors;
}

export function buildFallbackResult(parsed: ParsedConflictFile): ResolveResult {
  const mergedText = parsed.blocks.reduce((nextText, block) => {
    const conflictText =
      `<<<<<<< ${block.oursLabel}\n` +
      `${block.ours}\n` +
      `=======\n` +
      `${block.theirs}\n` +
      `>>>>>>> ${block.theirsLabel}`;

    const merged = block.ours && block.theirs
      ? `${block.ours}\n${block.theirs}`
      : block.ours || block.theirs;

    return nextText.replace(conflictText, merged);
  }, parsed.originalText);

  return {
    mergedText,
    warnings: [
      'Used local fallback merge strategy because AI resolution was unavailable.'
    ],
    perChunkReasoning: parsed.blocks.map(block => ({
      blockId: block.id,
      merged: block.ours && block.theirs
        ? `${block.ours}\n${block.theirs}`
        : block.ours || block.theirs,
      strategy: 'blend',
      reason: 'Fallback mode concatenated both sides to avoid data loss.',
      warnings: [
        'Review this block manually because no model-based judgment was applied.'
      ]
    }))
  };
}

