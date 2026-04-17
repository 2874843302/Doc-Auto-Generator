import * as vscode from 'vscode';
import { ActiveResolutionSession } from '../types';

export class ChatPanel {
  private panel?: vscode.WebviewPanel;
  private pendingMessages: Array<{ type: string; text: string }> = [];

  constructor(private readonly extensionUri: vscode.Uri) {}

  show() {
    if (this.panel) {
      this.panel.reveal();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'mergeConflictAIChatPanel',
      'AI Merge Assistant',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel = panel;
    panel.webview.html = this.getHtml(panel.webview);

    panel.webview.onDidReceiveMessage(
      (message: { type: string; text?: string }) => {
        if (message.type === 'resolveNow') {
          // Resolve using current active editor. No instruction = model chooses.
          void vscode.commands.executeCommand('mergeConflictAI.resolveCurrentFile');
          return;
        }

        if (message.type === 'userCommand') {
          this.postToPanel({ type: 'user', text: message.text ?? '' });
          void vscode.commands.executeCommand(
            'mergeConflictAI.resolveCurrentFile',
            message.text ?? ''
          );
        } else if (message.type === 'acceptPreview') {
          void vscode.commands.executeCommand(
            'mergeConflictAI.acceptPreview'
          );
        } else if (message.type === 'rejectPreview') {
          void vscode.commands.executeCommand(
            'mergeConflictAI.rejectPreview'
          );
        } else if (message.type === 'openPreview') {
          void vscode.commands.executeCommand(
            'mergeConflictAI.openPreview'
          );
        }
      }
    );

    for (const message of this.pendingMessages) {
      panel.webview.postMessage(message);
    }
    this.pendingMessages = [];
  }

  postInfoMessage(text: string) {
    this.postToPanel({ type: 'info', text });
  }

  pushAssistantMessage(text: string) {
    this.postToPanel({ type: 'assistant', text });
  }

  pushUserMessage(text: string) {
    this.postToPanel({ type: 'user', text });
  }

  updateSession(session: ActiveResolutionSession) {
    const lines = [
      `Active file: ${session.sourceUri.fsPath}`,
      `Conflict blocks: ${session.parsed.blocks.length}`,
      `Warnings: ${
        session.result.warnings.length > 0
          ? session.result.warnings.join('; ')
          : 'none'
      }`
    ];

    this.postToPanel({
      type: 'session',
      text: lines.join('\n')
    });
  }

  clearSession() {
    this.postToPanel({
      type: 'session',
      text: 'No active merge preview.'
    });
  }

  private postToPanel(message: { type: string; text: string }) {
    if (this.panel) {
      this.panel.webview.postMessage(message);
      return;
    }

    this.pendingMessages.push(message);
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = this.getNonce();

    return /* html */ `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AI Merge Assistant</title>
    <style>
      * { box-sizing: border-box; }
      body {
        font-family: var(--vscode-font-family);
        font-size: var(--vscode-font-size);
        color: var(--vscode-foreground);
        background: var(--vscode-sideBar-background, var(--vscode-editor-background));
        margin: 0;
        padding: 12px 14px 14px;
        display: flex;
        flex-direction: column;
        min-height: 100vh;
        gap: 10px;
        line-height: 1.45;
      }
      .app-header {
        padding-bottom: 8px;
        border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-editorWidget-border));
      }
      .app-title {
        margin: 0 0 4px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: var(--vscode-sideBarTitle-foreground, var(--vscode-foreground));
      }
      .app-subtitle {
        margin: 0;
        font-size: 11px;
        color: var(--vscode-descriptionForeground);
        opacity: 0.95;
      }
      .card {
        background: var(--vscode-editorWidget-background);
        border: 1px solid var(--vscode-widget-border, var(--vscode-editorWidget-border));
        border-radius: 8px;
        padding: 10px 12px;
        box-shadow: 0 1px 0 rgba(0, 0, 0, 0.06);
      }
      .card-grow {
        flex: 1;
        min-height: 120px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .card-label {
        font-size: 10px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--vscode-descriptionForeground);
        margin-bottom: 8px;
      }
      #session {
        white-space: pre-wrap;
        font-size: 12px;
        line-height: 1.5;
        color: var(--vscode-foreground);
        max-height: 96px;
        overflow-y: auto;
      }
      #actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .btn {
        padding: 6px 12px;
        border-radius: 6px;
        border: 1px solid transparent;
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        transition: background 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
      }
      .btn:focus-visible {
        outline: 1px solid var(--vscode-focusBorder);
        outline-offset: 1px;
      }
      .btn-primary {
        background: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
        border-color: var(--vscode-button-border, transparent);
      }
      .btn-primary:hover {
        background: var(--vscode-button-hoverBackground);
      }
      .btn-secondary {
        background: var(--vscode-button-secondaryBackground, var(--vscode-toolbar-hoverBackground));
        color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
        border-color: var(--vscode-widget-border, var(--vscode-editorWidget-border));
      }
      .btn-secondary:hover {
        opacity: 0.92;
      }
      .btn-success {
        background: var(--vscode-testing-iconPassed, #3fb950);
        color: var(--vscode-button-foreground, #fff);
      }
      .btn-success:hover {
        filter: brightness(1.08);
      }
      .btn-danger {
        background: transparent;
        color: var(--vscode-errorForeground, var(--vscode-inputValidation-errorForeground));
        border-color: var(--vscode-inputValidation-errorBorder, var(--vscode-editorError-foreground));
      }
      .btn-danger:hover {
        background: var(--vscode-inputValidation-errorBackground, rgba(255, 80, 80, 0.12));
      }
      #log {
        flex: 1;
        overflow-y: auto;
        font-size: 12px;
        padding: 4px 2px;
        scrollbar-width: thin;
      }
      .log-item {
        margin-bottom: 10px;
        padding: 8px 10px;
        border-radius: 8px;
        max-width: 100%;
        word-break: break-word;
      }
      .log-item.system {
        background: var(--vscode-textBlockQuote-background, rgba(127, 127, 127, 0.12));
        color: var(--vscode-descriptionForeground);
        border-left: 3px solid var(--vscode-textLink-foreground);
      }
      .log-item.assistant {
        background: var(--vscode-textBlockQuote-background, rgba(127, 127, 127, 0.1));
        border-left: 3px solid var(--vscode-charts-green, #3fb950);
      }
      .log-item.user {
        margin-left: 12px;
        background: var(--vscode-input-background);
        border: 1px solid var(--vscode-input-border);
        color: var(--vscode-input-foreground);
      }
      #inputRow {
        display: flex;
        gap: 8px;
        align-items: stretch;
      }
      #input {
        flex: 1;
        padding: 8px 10px;
        border-radius: 6px;
        border: 1px solid var(--vscode-input-border);
        background: var(--vscode-input-background);
        color: var(--vscode-input-foreground);
        font-family: inherit;
        font-size: 12px;
      }
      #input:focus {
        outline: none;
        border-color: var(--vscode-focusBorder);
        box-shadow: 0 0 0 1px var(--vscode-focusBorder);
      }
      .btn-send {
        min-width: 64px;
        background: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
        border-color: var(--vscode-button-border, transparent);
      }
      .btn-send:hover {
        background: var(--vscode-button-hoverBackground);
      }
    </style>
  </head>
  <body>
    <header class="app-header">
      <h1 class="app-title">AI Merge Assistant</h1>
      <p class="app-subtitle">预览合并结果后再写回文件 · Settings 中配置 mergeConflictAI.apiKey</p>
    </header>
    <section class="card">
      <div class="card-label">当前状态</div>
      <div id="session">No active merge preview.</div>
    </section>
    <section class="card">
      <div class="card-label">操作</div>
      <div id="actions">
        <button type="button" class="btn btn-primary" data-resolve-now="1">一键解决</button>
        <button type="button" class="btn btn-secondary" data-open-preview="1">打开预览</button>
        <button type="button" class="btn btn-success" data-accept-preview="1">接受</button>
        <button type="button" class="btn btn-danger" data-reject-preview="1">放弃</button>
      </div>
    </section>
    <section class="card card-grow">
      <div class="card-label">对话</div>
      <div id="log"></div>
    </section>
    <section class="card">
      <div class="card-label">补充说明（可选）</div>
      <div id="inputRow">
        <input id="input" type="text" placeholder="例如：请优先保持原有类型/接口一致性，避免丢失关键逻辑…" />
        <button type="button" id="send" class="btn btn-send">发送</button>
      </div>
    </section>

    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();

      const sessionEl = document.getElementById('session');
      const logEl = document.getElementById('log');
      const inputEl = document.getElementById('input');
      const sendBtn = document.getElementById('send');
      const actionButtons = Array.from(document.querySelectorAll('#actions button'));

      function appendLog(text, type = 'system') {
        const div = document.createElement('div');
        div.className = 'log-item ' + type;
        div.textContent = text;
        logEl.appendChild(div);
        logEl.scrollTop = logEl.scrollHeight;
      }

      window.addEventListener('message', event => {
        const message = event.data;
        if (message.type === 'info') {
          appendLog(message.text, 'system');
        } else if (message.type === 'assistant') {
          appendLog(message.text, 'assistant');
        } else if (message.type === 'user') {
          appendLog(message.text, 'user');
        } else if (message.type === 'session') {
          sessionEl.textContent = message.text;
        }
      });

      function send() {
        const text = inputEl.value.trim();
        if (!text) return;
        appendLog(text, 'user');
        vscode.postMessage({ type: 'userCommand', text });
        inputEl.value = '';
        inputEl.focus();
      }

      sendBtn.addEventListener('click', send);
      actionButtons.forEach((button) => {
        button.addEventListener('click', () => {
          if (button.hasAttribute('data-resolve-now')) {
            vscode.postMessage({ type: 'resolveNow' });
            return;
          }

          if (button.hasAttribute('data-open-preview')) {
            vscode.postMessage({ type: 'openPreview' });
            return;
          }

          if (button.hasAttribute('data-accept-preview')) {
            vscode.postMessage({ type: 'acceptPreview' });
            return;
          }

          if (button.hasAttribute('data-reject-preview')) {
            vscode.postMessage({ type: 'rejectPreview' });
          }
        });
      });
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          send();
        }
      });

      appendLog('配置说明：在 Settings 里填 mergeConflictAI.apiKey。然后打开包含冲突标记的文件，点“一键解决”。', 'system');
    </script>
  </body>
</html>`;
  }

  private getNonce(): string {
    let text = '';
    const possible =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 16; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }
}

