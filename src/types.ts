import * as vscode from 'vscode';

export interface ConflictBlock {
  id: string;
  index: number;
  startLine: number;
  endLine: number;
  oursLabel: string;
  theirsLabel: string;
  ours: string;
  theirs: string;
  contextBefore: string;
  contextAfter: string;
}

export interface ParsedConflictFile {
  filePath: string;
  originalText: string;
  blocks: ConflictBlock[];
}

export interface ChunkResolution {
  blockId: string;
  merged: string;
  strategy: 'ours' | 'theirs' | 'blend' | 'custom';
  reason: string;
  warnings: string[];
}

export interface ResolveResult {
  mergedText: string;
  perChunkReasoning: ChunkResolution[];
  warnings: string[];
}

export interface ResolveInput {
  parsed: ParsedConflictFile;
  userInstruction?: string;
  previousCandidate?: string;
}

export interface ResolveGraphState extends ResolveInput {
  prompt?: string;
  result?: ResolveResult;
  validationErrors?: string[];
}

export interface ActiveResolutionSession {
  sourceUri: vscode.Uri;
  previewUri: vscode.Uri;
  sourceVersion: number;
  parsed: ParsedConflictFile;
  result: ResolveResult;
  userInstructions: string[];
  lastPrompt?: string;
}

export interface MergeProviderConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature: number;
}

export interface MergeProvider {
  resolve(input: ResolveInput): Promise<ResolveResult>;
}

