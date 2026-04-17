import { ConflictBlock, ParsedConflictFile } from '../types';

const CONTEXT_LINE_COUNT = 3;

function safeContext(lines: string[], start: number, end: number): string {
  return lines.slice(start, end).join('\n');
}

export function hasConflictMarkers(text: string): boolean {
  return text.includes('<<<<<<<') && text.includes('=======') && text.includes('>>>>>>>');
}

export function parseConflictFile(
  filePath: string,
  text: string
): ParsedConflictFile {
  const lines = text.split(/\r?\n/);
  const blocks: ConflictBlock[] = [];

  let lineIndex = 0;
  let blockIndex = 0;

  while (lineIndex < lines.length) {
    const current = lines[lineIndex];
    if (!current.startsWith('<<<<<<<')) {
      lineIndex += 1;
      continue;
    }

    const oursLabel = current.replace(/^<<<<<<<\s*/, '').trim() || 'ours';
    const startLine = lineIndex;
    const oursLines: string[] = [];
    const theirsLines: string[] = [];

    lineIndex += 1;
    while (lineIndex < lines.length && lines[lineIndex] !== '=======') {
      oursLines.push(lines[lineIndex]);
      lineIndex += 1;
    }

    if (lineIndex >= lines.length) {
      throw new Error('Invalid conflict block: missing ======= separator.');
    }

    lineIndex += 1;

    while (
      lineIndex < lines.length &&
      !lines[lineIndex].startsWith('>>>>>>>')
    ) {
      theirsLines.push(lines[lineIndex]);
      lineIndex += 1;
    }

    if (lineIndex >= lines.length) {
      throw new Error('Invalid conflict block: missing >>>>>>> marker.');
    }

    const theirsLabel =
      lines[lineIndex].replace(/^>>>>>>>\s*/, '').trim() || 'theirs';
    const endLine = lineIndex;

    const contextBefore = safeContext(
      lines,
      Math.max(0, startLine - CONTEXT_LINE_COUNT),
      startLine
    );
    const contextAfter = safeContext(
      lines,
      endLine + 1,
      Math.min(lines.length, endLine + 1 + CONTEXT_LINE_COUNT)
    );

    blockIndex += 1;
    blocks.push({
      id: `block-${blockIndex}`,
      index: blockIndex,
      startLine,
      endLine,
      oursLabel,
      theirsLabel,
      ours: oursLines.join('\n'),
      theirs: theirsLines.join('\n'),
      contextBefore,
      contextAfter
    });

    lineIndex += 1;
  }

  return {
    filePath,
    originalText: text,
    blocks
  };
}

