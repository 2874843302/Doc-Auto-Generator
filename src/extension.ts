import * as vscode from 'vscode';
import { runResolveGraph } from './ai/graph/resolveGraph';
import { DeepSeekMergeProvider } from './ai/providers/deepseek';
import { parseConflictFile } from './conflict/parser';
import { PreviewManager } from './preview/previewManager';
import { ActiveResolutionSession, MergeProviderConfig, ResolveGraphState } from './types';
import { ChatViewProvider } from './webview/chatViewProvider';
import { ChatPanel } from './webview/chatPanel';

export function activate(context: vscode.ExtensionContext) {
  const chatViewProvider = new ChatViewProvider(context.extensionUri);
  const chatPanel = new ChatPanel(context.extensionUri);
  const previewManager = new PreviewManager();
  let activeSession: ActiveResolutionSession | undefined;

  const chat = {
    postInfoMessage: (text: string) => {
      chatViewProvider.postInfoMessage(text);
      chatPanel.postInfoMessage(text);
    },
    pushAssistantMessage: (text: string) => {
      chatViewProvider.pushAssistantMessage(text);
      chatPanel.pushAssistantMessage(text);
    },
    pushUserMessage: (text: string) => {
      chatViewProvider.pushUserMessage(text);
      chatPanel.pushUserMessage(text);
    },
    updateSession: (session: ActiveResolutionSession) => {
      chatViewProvider.updateSession(session);
      chatPanel.updateSession(session);
    },
    clearSession: () => {
      chatViewProvider.clearSession();
      chatPanel.clearSession();
    }
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      'mergeConflictAIChatView',
      chatViewProvider
    )
  );

  const resolveCommand = vscode.commands.registerCommand(
    'mergeConflictAI.resolveCurrentFile',
    async (userInstruction?: string) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage('No active text editor.');
        return;
      }

      const document = editor.document;
      const text = document.getText();
      const filePath = document.uri.fsPath || document.fileName;

      if (!text.includes('<<<<<<<') || !text.includes('>>>>>>>')) {
        vscode.window.showInformationMessage(
          'Current file has no Git merge conflict markers.'
        );
        return;
      }

      const parsed = parseConflictFile(filePath, text);
      const configuration = getProviderConfig();
      const provider = new DeepSeekMergeProvider(configuration);

      chat.pushAssistantMessage(
        `Detected ${parsed.blocks.length} conflict block(s) in ${document.fileName}.`
      );

      if (userInstruction) {
        chat.pushUserMessage(userInstruction);
      }

      const previousCandidate = activeSession?.sourceUri.toString() === document.uri.toString()
        ? activeSession.result.mergedText
        : undefined;

      const graphState: ResolveGraphState = {
        parsed,
        userInstruction,
        previousCandidate
      };

      const output = await runResolveGraph(graphState, provider);
      const result = output.result;

      if (!result) {
        vscode.window.showErrorMessage('AI merge resolution returned no result.');
        return;
      }

      if (output.validationErrors && output.validationErrors.length > 0) {
        result.warnings.push(...output.validationErrors);
      }

      const previewUri = await previewManager.showPreview(document, result);
      activeSession = {
        sourceUri: document.uri,
        previewUri,
        sourceVersion: document.version,
        parsed,
        result,
        userInstructions: [
          ...(activeSession?.sourceUri.toString() === document.uri.toString()
            ? activeSession.userInstructions
            : []),
          ...(userInstruction ? [userInstruction] : [])
        ],
        lastPrompt: output.prompt
      };

      chat.updateSession(activeSession);
      chat.pushAssistantMessage(
        buildSummaryMessage(activeSession, output.validationErrors ?? [])
      );
      await vscode.commands.executeCommand('mergeConflictAI.showChatView');
    }
  );

  const showChatViewCommand = vscode.commands.registerCommand(
    'mergeConflictAI.showChatView',
    async () => {
      const candidates = [
        // View reveal (most likely)
        'workbench.view.extension.mergeConflictAIChatView',
        // Sometimes the container reveal works better across versions
        'workbench.view.extension.mergeConflictAI.activitybar',
        'workbench.view.extension.mergeConflictAIActivitybar'
      ];

      for (const cmd of candidates) {
        try {
          await vscode.commands.executeCommand(cmd);
          return;
        } catch {
          // ignore and try next
        }
      }

      // WebviewView reveal is unreliable across VS Code versions.
      // Open a WebviewPanel as a guaranteed fallback UI.
      chatPanel.show();
    }
  );

  const acceptCommand = vscode.commands.registerCommand(
    'mergeConflictAI.acceptPreview',
    async () => {
      if (!activeSession) {
        vscode.window.showInformationMessage('No active merge preview.');
        return;
      }

      await previewManager.acceptPreview(activeSession);
      chat.pushAssistantMessage(
        'Accepted the preview and wrote the merged result back to the source file.'
      );
      vscode.window.showInformationMessage('Merge preview accepted.');
      activeSession = undefined;
      chat.clearSession();
    }
  );

  const rejectCommand = vscode.commands.registerCommand(
    'mergeConflictAI.rejectPreview',
    async () => {
      activeSession = undefined;
      chat.clearSession();
      vscode.window.showInformationMessage('Discarded the active merge preview session.');
    }
  );

  const reopenCommand = vscode.commands.registerCommand(
    'mergeConflictAI.openPreview',
    async () => {
      if (!activeSession) {
        vscode.window.showInformationMessage('No active merge preview.');
        return;
      }

      const sourceDocument = await vscode.workspace.openTextDocument(
        activeSession.sourceUri
      );
      await vscode.commands.executeCommand(
        'vscode.diff',
        sourceDocument.uri,
        activeSession.previewUri,
        `AI Merge Preview: ${sourceDocument.fileName}`
      );
    }
  );

  context.subscriptions.push(
    resolveCommand,
    showChatViewCommand,
    acceptCommand,
    rejectCommand,
    reopenCommand
  );
}

export function deactivate() {
  // nothing to clean up for now
}

function getProviderConfig(): MergeProviderConfig {
  const config = vscode.workspace.getConfiguration('mergeConflictAI');

  return {
    apiKey: config.get<string>('apiKey', ''),
    baseUrl: config.get<string>('baseUrl', 'https://api.deepseek.com'),
    model: config.get<string>('model', 'deepseek-chat'),
    temperature: config.get<number>('temperature', 0.2)
  };
}

function buildSummaryMessage(
  session: ActiveResolutionSession,
  validationErrors: string[]
): string {
  const chunkLines = session.result.perChunkReasoning.map(item => {
    const warningText =
      item.warnings.length > 0 ? ` Warnings: ${item.warnings.join('; ')}` : '';
    return `• ${item.blockId}: ${item.reason}${warningText}`;
  });

  const validationText =
    validationErrors.length > 0
      ? `Validation warnings: ${validationErrors.join(' | ')}`
      : 'Validation passed with no remaining conflict markers.';

  const commandHelp =
    'You can now edit the preview buffer directly, or type a command to refine the AI result (e.g. keep behavior, preserve formatting, avoid removing logic).';

  return [validationText, ...chunkLines, commandHelp].join('\n');
}

