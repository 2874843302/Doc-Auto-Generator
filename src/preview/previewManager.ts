import * as vscode from 'vscode';
import { ActiveResolutionSession, ResolveResult } from '../types';

function buildPreviewContent(result: ResolveResult): string {
  const reasoning = result.perChunkReasoning
    .map(item => {
      const warnings =
        item.warnings.length > 0
          ? `Warnings: ${item.warnings.join('; ')}`
          : 'Warnings: none';
      return [
        `- ${item.blockId} [${item.strategy}]`,
        `  Reason: ${item.reason}`,
        `  ${warnings}`
      ].join('\n');
    })
    .join('\n');

  const summaryWarnings =
    result.warnings.length > 0
      ? result.warnings.map(warning => `- ${warning}`).join('\n')
      : '- none';

  return [
    '/*',
    'AI Merge Preview Metadata',
    '',
    'Warnings:',
    summaryWarnings,
    '',
    'Per-block reasoning:',
    reasoning || '- none',
    '',
    'Edit the content below if you want to refine the merge result before accepting it.',
    '*/',
    '',
    result.mergedText
  ].join('\n');
}

function stripPreviewHeader(text: string): string {
  if (!text.startsWith('/*\nAI Merge Preview Metadata')) {
    return text;
  }

  const marker = '\n*/\n\n';
  const index = text.indexOf(marker);
  if (index === -1) {
    return text;
  }

  return text.slice(index + marker.length);
}

export class PreviewManager {
  async showPreview(
    sourceDocument: vscode.TextDocument,
    result: ResolveResult
  ): Promise<vscode.Uri> {
    const previewDocument = await vscode.workspace.openTextDocument({
      language: sourceDocument.languageId,
      content: buildPreviewContent(result)
    });

    await vscode.commands.executeCommand(
      'vscode.diff',
      sourceDocument.uri,
      previewDocument.uri,
      `AI Merge Preview: ${sourceDocument.fileName}`
    );

    return previewDocument.uri;
  }

  async acceptPreview(session: ActiveResolutionSession): Promise<void> {
    const previewDocument = await vscode.workspace.openTextDocument(
      session.previewUri
    );
    const finalText = stripPreviewHeader(previewDocument.getText());

    const editor = await vscode.window.showTextDocument(session.sourceUri, {
      preview: false
    });

    await editor.edit(editBuilder => {
      const endPosition = editor.document.positionAt(editor.document.getText().length);
      editBuilder.replace(new vscode.Range(new vscode.Position(0, 0), endPosition), finalText);
    });

    await editor.document.save();
  }
}

