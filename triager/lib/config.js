// All settings come from the environment so learners can swap models freely.
module.exports = {
  port: +process.env.TRIAGER_PORT || 4000,
  handle: process.env.HUNTER_HANDLE || 'hunter',
  // Any OpenAI-compatible chat endpoint (NVIDIA NIM, Ollama /v1, etc.)
  llmBaseUrl: process.env.LLM_BASE_URL || 'https://integrate.api.nvidia.com/v1',
  llmModel: process.env.LLM_MODEL || 'nvidia/llama-3.1-nemotron-ultra-253b-v1',
  llmKey: process.env.NVIDIA_API_KEY || process.env.LLM_API_KEY || '',
  llmMode: process.env.LLM_MODE || (process.env.NVIDIA_API_KEY || process.env.LLM_API_KEY ? 'live' : 'mock'),
  llmTimeoutMs: +process.env.LLM_TIMEOUT_MS || 240000,
  targetUrl: process.env.TARGET_URL || 'http://app:3000',
  targetSrc: process.env.TARGET_SRC || '/target',
  dataFile: process.env.DATA_FILE || __dirname + '/../data/store.json',
  maxReportChars: 30000,
  maxReplay: 6
};
