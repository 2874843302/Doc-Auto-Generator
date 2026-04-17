import fetch from 'node-fetch';
import { buildFallbackResult } from '../../conflict/apply';
import {
  ChunkResolution,
  MergeProvider,
  MergeProviderConfig,
  ResolveInput,
  ResolveResult
} from '../../types';

function buildSystemPrompt(): string {
  return [
    'You resolve Git merge conflicts for code files.',
    'Return strict JSON only.',
    'Preserve behavior conservatively.',
    'Do not include markdown fences.',
    'Output shape: {"mergedText": string, "perChunkReasoning": [{"blockId": string, "merged": string, "strategy": "ours"|"theirs"|"blend"|"custom", "reason": string, "warnings": string[]}], "warnings": string[] }'
  ].join(' ');
}

function buildUserPrompt(input: ResolveInput): string {
  const { parsed, userInstruction, previousCandidate } = input;
  return JSON.stringify(
    {
      filePath: parsed.filePath,
      userInstruction: userInstruction ?? '',
      previousCandidate: previousCandidate ?? '',
      conflicts: parsed.blocks.map(block => ({
        blockId: block.id,
        oursLabel: block.oursLabel,
        theirsLabel: block.theirsLabel,
        contextBefore: block.contextBefore,
        ours: block.ours,
        theirs: block.theirs,
        contextAfter: block.contextAfter
      }))
    },
    null,
    2
  );
}

function normalizeResult(input: ResolveInput, raw: ResolveResult): ResolveResult {
  const reasonsByBlock = new Map<string, ChunkResolution>(
    raw.perChunkReasoning.map(item => [item.blockId, item])
  );

  const perChunkReasoning = input.parsed.blocks.map(block => {
    const item = reasonsByBlock.get(block.id);
    if (item) {
      return item;
    }

    return {
      blockId: block.id,
      merged: block.ours,
      strategy: 'custom' as const,
      reason: 'The provider did not return details for this block.',
      warnings: ['This block should be reviewed manually.']
    };
  });

  return {
    mergedText: raw.mergedText,
    perChunkReasoning,
    warnings: raw.warnings ?? []
  };
}

export class DeepSeekMergeProvider implements MergeProvider {
  constructor(private readonly config: MergeProviderConfig) {}

  async resolve(input: ResolveInput): Promise<ResolveResult> {
    if (!this.config.apiKey) {
      return buildFallbackResult(input.parsed);
    }

    try {
      const response = await fetch(`${this.config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`
        },
        body: JSON.stringify({
          model: this.config.model,
          temperature: this.config.temperature,
          response_format: {
            type: 'json_object'
          },
          messages: [
            {
              role: 'system',
              content: buildSystemPrompt()
            },
            {
              role: 'user',
              content: buildUserPrompt(input)
            }
          ]
        })
      });

      if (!response.ok) {
        throw new Error(`Model request failed with ${response.status}.`);
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('Model returned no content.');
      }

      const parsed = JSON.parse(content) as ResolveResult;
      return normalizeResult(input, parsed);
    } catch (error) {
      const fallback = buildFallbackResult(input.parsed);
      fallback.warnings.unshift(
        error instanceof Error
          ? `DeepSeek request failed: ${error.message}`
          : 'DeepSeek request failed.'
      );
      return fallback;
    }
  }
}

