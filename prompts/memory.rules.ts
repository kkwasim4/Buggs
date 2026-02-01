export const MEMORY_RULES = `
- CONTEXT_LIMIT: 40 messages strictly enforced via rolling buffer.
- PERSISTENCE: AES-256 encrypted session vault (local storage).
- SHARED_STATE: Memory context is shared between Gemini (Online) and Local (Debug) kernels.
- PRUNING: LIFO (Last-In-First-Out) logic for overflow protection.
- INTEGRITY: SHA-256 state hashing for every interaction sequence.
`;