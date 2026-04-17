import { END, START, StateGraph } from '@langchain/langgraph';
import { buildFallbackResult, validateResolvedText } from '../../conflict/apply';
import { MergeProvider, ResolveGraphState } from '../../types';

function buildPrompt(state: ResolveGraphState): Partial<ResolveGraphState> {
  const prompt = [
    `Resolve ${state.parsed.blocks.length} conflict block(s).`,
    state.userInstruction
      ? `User instruction: ${state.userInstruction}`
      : 'User instruction: none',
    state.previousCandidate
      ? 'There is an existing candidate result to refine.'
      : 'This is the first candidate result.'
  ].join('\n');

  return { prompt };
}

async function resolveWithProvider(
  state: ResolveGraphState,
  provider: MergeProvider
): Promise<Partial<ResolveGraphState>> {
  const result = await provider.resolve({
    parsed: state.parsed,
    userInstruction: state.userInstruction,
    previousCandidate: state.previousCandidate
  });

  return { result };
}

function validateResult(state: ResolveGraphState): Partial<ResolveGraphState> {
  const validationErrors = validateResolvedText(
    state.result?.mergedText ?? state.parsed.originalText
  );
  return { validationErrors };
}

function explainChanges(state: ResolveGraphState): Partial<ResolveGraphState> {
  if (!state.result) {
    return {
      result: buildFallbackResult(state.parsed)
    };
  }

  return {
    result: {
      ...state.result,
      perChunkReasoning: state.result.perChunkReasoning.map(item => ({
        ...item,
        reason: item.reason || 'Merged conservatively based on both branches.'
      }))
    }
  };
}

export async function runResolveGraph(
  state: ResolveGraphState,
  provider: MergeProvider
): Promise<ResolveGraphState> {
  const graph = new StateGraph<ResolveGraphState>({
    channels: {
      parsed: {
        value: (_left: ResolveGraphState['parsed'], right: ResolveGraphState['parsed']) => right,
        default: () => state.parsed
      },
      userInstruction: {
        value: (_left: string | undefined, right: string | undefined) => right,
        default: () => state.userInstruction
      },
      previousCandidate: {
        value: (_left: string | undefined, right: string | undefined) => right,
        default: () => state.previousCandidate
      },
      prompt: {
        value: (_left: string | undefined, right: string | undefined) => right,
        default: () => undefined
      },
      result: {
        value: (
          _left: ResolveGraphState['result'],
          right: ResolveGraphState['result']
        ) => right,
        default: () => undefined
      },
      validationErrors: {
        value: (
          _left: ResolveGraphState['validationErrors'],
          right: ResolveGraphState['validationErrors']
        ) => right,
        default: () => []
      }
    }
  } as never)
    .addNode('buildPrompt', buildPrompt)
    .addNode('resolveWithProvider', current => resolveWithProvider(current, provider))
    .addNode('validateResult', validateResult)
    .addNode('explainChanges', explainChanges)
    .addEdge(START, 'buildPrompt')
    .addEdge('buildPrompt', 'resolveWithProvider')
    .addEdge('resolveWithProvider', 'validateResult')
    .addEdge('validateResult', 'explainChanges')
    .addEdge('explainChanges', END);

  const app = graph.compile();
  return (await app.invoke(state)) as ResolveGraphState;
}

